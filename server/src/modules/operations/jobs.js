import { randomBytes, createHash } from 'node:crypto';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import {
  id,
  form,
  reading,
  one,
  create,
  label,
  transaction,
} from './shared.js';
import { releaseAssignments } from './scheduling.js';
import { issueInvoice } from './billing.js';
import { audit } from '../../services/audit.js';
export async function jobScope(req) {
  if (req.user.role !== 'Operator') return {};
  const employee = await M.Employee.findOne({
    user: req.user._id,
    active: true,
    deletedAt: null,
  });
  return employee ? { employee: employee._id } : { _id: null };
}
const digest = (token) => createHash('sha256').update(token).digest('hex');
export const jobCommands = {
  start: {
    permission: 'jobs:work',
    schema: form({ job: id, startReading: reading }),
    async run(d, s, req) {
      const j = await one(
        M.Job,
        { _id: d.job, status: 'Scheduled', ...(await jobScope(req)) },
        s,
      );
      const b = await one(
        M.Booking,
        { _id: j.booking, status: 'Confirmed', allocated: true },
        s,
      );
      assert(
        b.startAt <= new Date() && b.endAt > new Date(),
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
        assert(equipment, 409, 'A machine is unavailable.');
        if (equipment._id.equals(j.equipment))
          assert(
            d.startReading >= equipment.engineHours,
            422,
            'Start reading is below the last engine reading.',
          );
      }
      b.status = 'In Progress';
      await b.save({ session: s });
      j.startedAt = new Date();
      j.startReading = d.startReading;
      j.status = 'In Progress';
      return j.save({ session: s });
    },
  },
  finish: {
    permission: 'jobs:work',
    schema: form({
      job: id,
      endReading: reading,
      areaAcres: reading,
      fuelLitres: reading,
      notes: label.optional(),
    }),
    async run(d, s, req) {
      const j = await one(
        M.Job,
        { _id: d.job, status: 'In Progress', ...(await jobScope(req)) },
        s,
      );
      const b = await one(
        M.Booking,
        { _id: j.booking, status: 'In Progress' },
        s,
      );
      assert(
        d.endReading >= j.startReading,
        422,
        'End reading must reach the start reading.',
      );
      const finished = new Date(),
        hours = Number((d.endReading - j.startReading).toFixed(6));
      const quantity =
        b.rateUnit === 'Hour'
          ? hours
          : b.rateUnit === 'Acre'
            ? d.areaAcres
            : Math.max(1, Math.ceil((finished - j.startedAt) / 86400000));
      assert(quantity > 0, 422, 'Billable measurement must be positive.');
      await create(
        M.JobMeasurement,
        { job: j._id, quantity, unit: b.rateUnit, recordedBy: req.user._id },
        s,
      );
      const slots = await M.MachineAssignment.find({
        booking: b._id,
        status: 'Assigned',
      }).session(s);
      for (const slot of slots)
        await M.Equipment.updateOne(
          { _id: slot.equipment },
          {
            $set: { status: 'Available' },
            ...(slot.equipment.equals(j.equipment)
              ? { $max: { engineHours: d.endReading } }
              : {}),
          },
          { session: s },
        );
      await releaseAssignments(b, s);
      b.allocated = false;
      await b.save({ session: s });
      Object.assign(j, {
        status: 'Awaiting confirmation',
        completedAt: finished,
        endReading: d.endReading,
        areaAcres: d.areaAcres,
        fuelLitres: d.fuelLitres,
        notes: d.notes,
        workingHours: hours,
      });
      return j.save({ session: s });
    },
  },
};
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
    confirmationHash: digest(token),
    confirmationUntil: { $gt: new Date() },
    status: 'Awaiting confirmation',
  }).session(s);
  assert(job, 410, 'This confirmation link is expired or already used.');
  const measurement = await M.JobMeasurement.findOne({ job: job._id })
    .sort({ createdAt: -1 })
    .session(s);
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
    const { job, measurement, booking } = await review(token, s);
    measurement.confirmedAt = new Date();
    measurement.confirmedByName = name;
    await measurement.save({ session: s });
    job.status = 'Completed';
    job.set('confirmationHash', undefined);
    job.markModified('confirmationHash');
    job.confirmationUntil = undefined;
    await job.save({ session: s });
    await issueInvoice(
      booking,
      {
        job: job._id,
        equipment: job.equipment,
        measurement: measurement._id,
        quantity: measurement.quantity,
      },
      s,
    );
    booking.status = 'Completed';
    await booking.save({ session: s });
    await audit(req, 'farmer confirmed', 'jobs', job, s);
    return { confirmed: true };
  });
}
