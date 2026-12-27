import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { allows } from '../../config/permissions.js';
import {
  id,
  form,
  reading,
  one,
  create,
  label,
  date,
  amount,
  transaction,
} from './shared.js';
import { releaseAssignments } from './reservations.js';
import { emit } from '../automation/eventDispatcher.js';
import {
  bookingValues,
  farmerFacts,
  related,
  units,
} from '../automation/describe.js';
import { emailFarmer } from '../automation/notificationEngine.js';
import { getSettings } from '../automation/settings.js';
import { issueInvoice } from './billing.js';
import { audit } from '../../services/audit.js';
import { notify, notifyHolders } from '../../services/notify.js';
export const ownEmployee = (req) =>
  M.Employee.findOne({ user: req.user._id, active: true, deletedAt: null });
/** Everyone except dispatchers and verifiers works only on jobs assigned to them. */
export async function jobScope(req) {
  if (allows(req.user, 'dispatch:write') || allows(req.user, 'jobs:verify'))
    return {};
  const employee = await ownEmployee(req);
  return employee ? { employee: employee._id } : { _id: null };
}
const digest = (token) => createHash('sha256').update(token).digest('hex');
const minute = 60000;
// Sent by field devices: when it happened, and which version of the job they saw.
const field = {
  occurredAt: date.optional(),
  revision: z.number().int().min(0).optional(),
};
/**
 * The moment work really happened. A phone may report it hours later and its
 * clock may be wrong, so only the time elapsed on that device is trusted.
 */
function moment(d, req, earliest) {
  const now = Date.now();
  if (!d.occurredAt) return { at: new Date(now), late: false };
  const sent = Date.parse(req.get?.('X-Device-Time') || '') || now;
  const age = sent - Date.parse(d.occurredAt);
  assert(
    age > -5 * minute && age < 7 * 1440 * minute,
    422,
    'The recorded time must be within the past seven days.',
  );
  const at = new Date(now - Math.max(0, age));
  assert(
    !earliest || at >= new Date(earliest - 5 * minute),
    422,
    'The recorded time is before the previous step of this job.',
  );
  return {
    at: earliest && at < earliest ? new Date(earliest) : at,
    late: age > 15 * minute,
  };
}
/** Loads a job the person may work on, and explains why it cannot take this step. */
async function openJob(d, s, req, ...statuses) {
  const job = await M.Job.findOne({
    _id: d.job,
    ...(await jobScope(req)),
  }).session(s);
  assert(job, 404, 'This job is not assigned to you.');
  assert(
    statuses.includes(job.status),
    409,
    `This job is now “${job.status}”, so this entry was not applied.`,
  );
  assert(
    d.revision === undefined || d.revision === (job.revision || 0),
    409,
    'The office changed this job after you last received it. Review it before sending.',
  );
  return job;
}
/** Work reported long after the fact always gets a second look before it is billed. */
function markLate(job, late) {
  if (!late) return;
  job.recordedOffline = true;
  job.requiresVerification = true;
}
function billable(booking, job, areaAcres, finished) {
  const quantity =
    booking.rateUnit === 'Hour'
      ? job.workingHours
      : booking.rateUnit === 'Acre'
        ? (areaAcres ?? 0)
        : Math.max(1, Math.ceil((finished - job.startedAt) / 86400000));
  assert(quantity > 0, 422, 'Billable measurement must be positive.');
  return quantity;
}
const recorded = (j) => ({
  status: j.status,
  startReading: j.startReading,
  endReading: j.endReading,
  areaAcres: j.areaAcres,
  fuelLitres: j.fuelLitres,
  workingHours: j.workingHours,
});
const hoursBetween = (from, to) => {
  assert(to >= from, 422, 'End reading must reach the start reading.');
  return Number((to - from).toFixed(6));
};
/** The operator's answer to a duty. Repeating it, or answering late, changes nothing. */
async function answerDuty(job, from, change, s) {
  await M.OperatorAssignment.updateOne(
    { booking: job.booking, status: 'Assigned', duty: { $in: from } },
    { $set: change },
    { session: s },
  );
  return job;
}
const position = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMetres: z.number().min(0).max(1e6).optional(),
  })
  .strict();
export const jobCommands = {
  acknowledge: {
    permission: 'jobs:work',
    schema: form({ job: id, ...field }),
    async run(d, s, req) {
      const j = await openJob(d, s, req, 'Scheduled');
      const { at } = moment(d, req);
      return answerDuty(
        j,
        ['Assigned'],
        { duty: 'Acknowledged', acknowledgedAt: at },
        s,
      );
    },
  },
  enRoute: {
    permission: 'jobs:work',
    schema: form({ job: id, ...field }),
    async run(d, s, req) {
      const j = await openJob(d, s, req, 'Scheduled');
      const { at } = moment(d, req);
      return answerDuty(
        j,
        ['Assigned', 'Acknowledged'],
        { duty: 'En Route', enRouteAt: at },
        s,
      );
    },
  },
  start: {
    permission: 'jobs:work',
    schema: form({
      job: id,
      startReading: reading,
      location: position.optional(),
      ...field,
    }),
    async run(d, s, req) {
      const j = await openJob(d, s, req, 'Scheduled');
      const b = await one(
        M.Booking,
        { _id: j.booking, status: 'Confirmed', allocated: true },
        s,
      );
      const { at, late } = moment(d, req);
      assert(
        b.startAt <= at && b.endAt > at,
        409,
        'Start during the booking window. Reschedule expired work.',
      );
      const operator = await one(
        M.Employee,
        { _id: j.employee, active: true, deletedAt: null },
        s,
      );
      operator.scheduleVersion += 1;
      await operator.save({ session: s });
      assert(
        !(await M.Job.exists({
          employee: j.employee,
          status: 'In Progress',
        }).session(s)),
        409,
        'The operator still has an open job.',
      );
      const slots = await M.MachineAssignment.find({
        booking: b._id,
        status: 'Assigned',
      }).session(s);
      for (const slot of slots) {
        const equipment = await M.Equipment.findOneAndUpdate(
          {
            _id: slot.equipment,
            status: { $in: ['Available', 'Reserved'] },
            deletedAt: null,
          },
          { $set: { status: 'In Use' } },
          { session: s },
        );
        if (!equipment) {
          const other = await M.Equipment.findById(slot.equipment).session(s);
          assert(
            false,
            409,
            other?.status === 'In Use'
              ? `${other.name} is still in use on another job. Complete that job first.`
              : `${other?.name || 'A machine'} cannot be used now (${other?.status || 'removed'}). Change the machine first.`,
          );
        }
        if (equipment._id.equals(j.equipment))
          assert(
            d.startReading >= equipment.engineHours,
            422,
            `Start reading is below the last engine reading of ${equipment.engineHours} h.`,
          );
      }
      b.status = 'In Progress';
      await b.save({ session: s });
      j.startedAt = at;
      j.startReading = d.startReading;
      if (d.location) j.startLocation = d.location;
      j.status = 'In Progress';
      await answerDuty(
        j,
        ['Assigned', 'Acknowledged', 'En Route'],
        { duty: 'In Progress' },
        s,
      );
      markLate(j, late);
      req.change = {
        before: { status: 'Scheduled' },
        after: {
          status: j.status,
          startReading: d.startReading,
          startedAt: at,
        },
      };
      return j.save({ session: s });
    },
  },
  progress: {
    permission: 'jobs:work',
    schema: form({
      job: id,
      areaAcres: reading.optional(),
      engineHours: reading.optional(),
      fuelLitres: reading.optional(),
      notes: label.optional(),
      ...field,
    }),
    async run({ job, occurredAt, revision, ...entry }, s, req) {
      assert(
        Object.values(entry).some((v) => v !== undefined),
        422,
        'Enter a measurement or a note.',
      );
      const j = await openJob({ job, revision }, s, req, 'In Progress');
      assert(
        entry.engineHours === undefined || entry.engineHours >= j.startReading,
        422,
        'Engine hours cannot be below the start reading.',
      );
      assert(j.progress.length < 100, 409, 'This job has its maximum entries.');
      const { at } = moment({ occurredAt }, req, j.startedAt);
      // Entries are only ever added, so two devices cannot overwrite each other.
      j.progress.push({ ...entry, at, recordedBy: req.user._id });
      req.change = { before: null, after: { ...entry, at } };
      return j.save({ session: s });
    },
  },
  finish: {
    permission: 'jobs:work',
    schema: form({
      job: id,
      endReading: reading,
      // Only work agreed by area before hourly billing still needs it.
      areaAcres: reading.optional(),
      fuelLitres: reading.optional(),
      notes: label.optional(),
      ...field,
    }),
    async run(d, s, req) {
      const j = await openJob(d, s, req, 'In Progress');
      const b = await one(
        M.Booking,
        { _id: j.booking, status: 'In Progress' },
        s,
      );
      assert(
        !j.photosRequired || j.photos.length,
        422,
        'Add at least one photograph before completing this job.',
      );
      const before = recorded(j);
      const { at: finished, late } = moment(d, req, j.startedAt);
      j.workingHours = hoursBetween(j.startReading, d.endReading);
      const quantity = billable(b, j, d.areaAcres, finished);
      await create(
        M.JobMeasurement,
        { job: j._id, quantity, unit: b.rateUnit, recordedBy: req.user._id },
        s,
      );
      const slots = await M.MachineAssignment.find({
        booking: b._id,
        status: 'Assigned',
      }).session(s);
      for (const slot of slots) {
        // A machine reported as broken must not return to the available fleet.
        const broken = await M.MaintenanceRecord.exists({
          equipment: slot.equipment,
          machineDown: true,
          status: { $in: ['Reported', 'Planned'] },
        }).session(s);
        await M.Equipment.updateOne(
          { _id: slot.equipment },
          {
            $set: { status: broken ? 'Out of Service' : 'Available' },
            ...(slot.equipment.equals(j.equipment)
              ? { $max: { engineHours: d.endReading } }
              : {}),
          },
          { session: s },
        );
      }
      await releaseAssignments(b, s);
      b.allocated = false;
      await b.save({ session: s });
      await emit('resources.freed', b, { session: s, actor: req.user._id });
      Object.assign(j, {
        status: 'Awaiting confirmation',
        completedAt: finished,
        endReading: d.endReading,
        ...(d.areaAcres === undefined ? {} : { areaAcres: d.areaAcres }),
        fuelLitres: d.fuelLitres ?? 0,
        notes: d.notes,
      });
      markLate(j, late);
      req.change = { before, after: { ...recorded(j), quantity } };
      return askFarmer(j, b, quantity, s);
    },
  },
  resubmit: {
    permission: 'jobs:work',
    schema: form({
      job: id,
      endReading: reading,
      areaAcres: reading.optional(),
      fuelLitres: reading.optional(),
      notes: label.optional(),
      ...field,
    }),
    async run(d, s, req) {
      const j = await openJob(d, s, req, 'Returned');
      const b = await one(
        M.Booking,
        { _id: j.booking, status: 'In Progress' },
        s,
      );
      const before = recorded(j);
      j.workingHours = hoursBetween(j.startReading, d.endReading);
      const area = d.areaAcres ?? j.areaAcres;
      const quantity = billable(b, j, area, j.completedAt);
      // The earlier measurement stays on record; the newest one is billed.
      await create(
        M.JobMeasurement,
        { job: j._id, quantity, unit: b.rateUnit, recordedBy: req.user._id },
        s,
      );
      // Correct the meter only while no later work has moved it on.
      await M.Equipment.updateOne(
        { _id: j.equipment, engineHours: j.endReading },
        { $set: { engineHours: d.endReading } },
        { session: s },
      );
      Object.assign(j, {
        status: 'Awaiting confirmation',
        endReading: d.endReading,
        areaAcres: area,
        fuelLitres: d.fuelLitres ?? j.fuelLitres,
        notes: d.notes ?? j.notes,
      });
      req.change = { before, after: { ...recorded(j), quantity } };
      return askFarmer(j, b, quantity, s);
    },
  },
  instruct: {
    permission: 'dispatch:write',
    schema: form({ job: id, message: label }),
    async run(d, s) {
      const j = await one(
        M.Job,
        { _id: d.job, status: { $in: ['Scheduled', 'In Progress'] } },
        s,
      );
      j.instructions = d.message;
      await j.save({ session: s });
      await tellOperator(
        j,
        'Job instruction from the office',
        d.message,
        s,
        'duty.instructions',
      );
      return j;
    },
  },
  verifyJob: {
    permission: 'jobs:verify',
    schema: form({
      job: id,
      decision: z.enum(['Approve', 'Return']),
      note: label.optional(),
      chargesPaise: amount.positive().optional(),
      chargesNote: label.optional(),
    }),
    async run(d, s, req) {
      assert(
        !d.chargesPaise || allows(req.user, 'rates:write'),
        403,
        'Extra charges need pricing permission.',
      );
      assert(
        !d.chargesPaise || (d.chargesNote && d.decision === 'Approve'),
        422,
        'Explain the extra charge when approving the work.',
      );
      const j = await one(
        M.Job,
        { _id: d.job, status: 'Awaiting verification' },
        s,
      );
      const own = await ownEmployee(req).session(s);
      assert(
        !own?._id.equals(j.employee),
        403,
        'Someone other than the operator must verify this job.',
      );
      const before = recorded(j);
      j.reviewNote = d.note;
      if (d.decision === 'Return') {
        assert(d.note, 422, 'Explain what needs to be corrected.');
        j.status = 'Returned';
        j.revision += 1;
        await j.save({ session: s });
        await tellOperator(
          j,
          'Job returned for correction',
          d.note,
          s,
          'duty.updated',
        );
      } else {
        j.verifiedBy = req.user._id;
        j.verifiedAt = new Date();
        const booking = await one(M.Booking, { _id: j.booking }, s);
        await complete(j, await latestMeasurement(j, s), booking, s, {
          chargesPaise: d.chargesPaise,
          chargesNote: d.chargesNote,
        });
      }
      req.change = {
        before,
        after: {
          ...recorded(j),
          note: d.note,
          ...(d.chargesPaise
            ? { chargesPaise: d.chargesPaise, chargesNote: d.chargesNote }
            : {}),
        },
      };
      return j;
    },
  },
};
async function tellOperator(job, title, message, s, event) {
  const employee = await M.Employee.findById(job.employee).session(s);
  const booking = await M.Booking.findById(job.booking).session(s);
  await notify([employee?.user], title, `${booking.number} · ${message}`, {
    session: s,
    event,
    record: booking,
    path: '/jobs/' + job._id,
  });
}
/** Saves the recorded work and emails the farmer a private link to confirm it. */
async function askFarmer(job, booking, quantity, s) {
  const token = randomBytes(32).toString('base64url');
  const until = new Date(Date.now() + 7 * 86400000);
  const about = await related(booking);
  const queued = await emailFarmer(about.farmer, 'job.confirm', {
    session: s,
    values: bookingValues(booking, about),
    facts: [
      ['Booking', booking.number],
      ['Service', about.service?.name],
      ['Measured', units(quantity, booking.rateUnit)],
    ],
    record: booking,
    secret: '/field-confirmation#' + token,
    expiresAt: until,
  });
  if (queued) {
    job.set('emailedHash', digest(token));
    job.emailedUntil = until;
  }
  return job.save({ session: s });
}
const latestMeasurement = (job, s) =>
  M.JobMeasurement.findOne({ job: job._id })
    .sort({ createdAt: -1, _id: -1 })
    .session(s);
/** The single place where field work becomes a bill. */
async function complete(job, measurement, booking, s, charges = {}) {
  job.status = 'Completed';
  await job.save({ session: s });
  await issueInvoice(
    booking,
    {
      job: job._id,
      equipment: job.equipment,
      measurement: measurement._id,
      quantity: measurement.quantity,
      ...(charges.chargesPaise ? charges : {}),
    },
    s,
  );
  booking.status = 'Completed';
  await booking.save({ session: s });
  const about = await related(booking);
  await notifyHolders(
    'dispatch:write',
    'Job completed',
    `${booking.number} · ${measurement.quantity} ${measurement.unit.toLowerCase()} confirmed`,
    {
      session: s,
      event: 'manager.completed',
      record: booking,
      facts: farmerFacts(booking, about),
      path: `/bookings?find=${booking.number}`,
    },
  );
}
/**
 * Automatically allocated work is billed without a manager only when the
 * confirmed measurement is close to what was booked.
 */
function needsCheck(job, measurement, booking, { billing }) {
  if (!billing.autoInvoice) return 'Every job is checked before billing.';
  const change =
    (Math.abs(measurement.quantity - booking.quantity) / booking.quantity) *
    100;
  if (job.automated && change > billing.tolerancePercent)
    return `Measured ${measurement.quantity}, booked ${booking.quantity} ${measurement.unit.toLowerCase()}.`;
}
export async function issueConfirmation(req) {
  const token = randomBytes(32).toString('base64url');
  const j = await M.Job.findOneAndUpdate(
    {
      _id: id.parse(req.params.id),
      status: 'Awaiting confirmation',
      ...(await jobScope(req)),
    },
    {
      $set: {
        confirmationHash: digest(token),
        confirmationUntil: new Date(Date.now() + 86400000),
      },
    },
  );
  assert(j, 409, 'This job is unavailable for confirmation.');
  return { token };
}
async function review(token, s) {
  assert(/^[\w-]{43}$/.test(token), 410, 'Invalid confirmation link.');
  const job = await M.Job.findOne({
    status: 'Awaiting confirmation',
    $or: [
      {
        confirmationHash: digest(token),
        confirmationUntil: { $gt: new Date() },
      },
      { emailedHash: digest(token), emailedUntil: { $gt: new Date() } },
    ],
  }).session(s);
  assert(job, 410, 'This confirmation link is expired or already used.');
  const measurement = await latestMeasurement(job, s);
  const booking = await one(M.Booking, { _id: job.booking }, s);
  return { job, measurement, booking };
}
export async function preview(token) {
  const { job, measurement, booking } = await review(token, null);
  return {
    booking: booking.number,
    quantity: measurement.quantity,
    unit: measurement.unit,
    startReading: job.startReading,
    endReading: job.endReading,
    areaAcres: job.areaAcres,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
  };
}
export async function confirmMeasurement(req) {
  const { token, name } = form({
    token: z.string().length(43),
    name: label,
    accepted: z.literal(true),
  }).parse(req.body);
  return transaction(async (s) => {
    await accept(req, await review(token, s), name, s);
    return { confirmed: true };
  });
}
/** The signed-in farmer accepts exactly the measurement that was on the screen. */
export async function confirmOwnWork(req, { booking: bookingId, measurement }) {
  return transaction(async (s) => {
    const booking = await M.Booking.findOne({
      _id: bookingId,
      farmer: req.farmer._id,
    }).session(s);
    assert(booking, 404, 'Booking not found.');
    const job = await M.Job.findOne({
      booking: booking._id,
      status: 'Awaiting confirmation',
    }).session(s);
    assert(job, 409, 'This work is already confirmed.');
    const latest = await latestMeasurement(job, s);
    assert(
      latest?._id.equals(measurement),
      409,
      'The office corrected this measurement. Please check it again.',
    );
    await accept(
      req,
      { job, measurement: latest, booking },
      req.farmer.name,
      s,
    );
  });
}
async function accept(req, { job, measurement, booking }, name, s) {
  measurement.confirmedAt = new Date();
  measurement.confirmedByName = name;
  await measurement.save({ session: s });
  job.set('confirmationHash', undefined);
  job.markModified('confirmationHash');
  job.confirmationUntil = undefined;
  // Every other link to the same measurement ends here too.
  job.set('emailedHash', undefined);
  job.markModified('emailedHash');
  job.emailedUntil = undefined;
  const check = needsCheck(job, measurement, booking, await getSettings(s));
  if (check) job.requiresVerification = true;
  if (job.requiresVerification) {
    // Nothing is billed until a manager has checked the recorded work.
    job.status = 'Awaiting verification';
    await job.save({ session: s });
    await notifyHolders(
      'jobs:verify',
      'Job pending verification',
      `${booking.number} · ${measurement.quantity} ${measurement.unit.toLowerCase()} confirmed by ${name}${check ? '. ' + check : ''}`,
      {
        session: s,
        event: 'manager.verify',
        record: booking,
        path: `/bookings?find=${booking.number}`,
      },
    );
  } else await complete(job, measurement, booking, s);
  await audit(req, 'farmer confirmed', 'jobs', job, s, {
    before: { status: 'Awaiting confirmation' },
    after: { status: job.status, confirmedByName: name },
  });
}
