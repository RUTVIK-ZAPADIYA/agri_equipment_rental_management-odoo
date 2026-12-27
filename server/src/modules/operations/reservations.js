import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { indiaTime, notify } from '../../services/notify.js';
import { reference } from '../automation/auditManager.js';
import { Disruption } from '../automation/models.js';
import { dutyFacts, related } from '../automation/describe.js';
import { closedAccounts, overlaps, windowFor } from './availability.js';
import { create, one } from './shared.js';
/**
 * Reserves machines, and an operator with a field job when the work needs one.
 * People and automation both come through here. Must run in a transaction: each
 * resource document is written before its calendar is read, so two reservations
 * for the same machine or operator can never both succeed.
 */
export async function reserve(b, d, s) {
  const service = await one(M.RentalService, { _id: b.service }, s);
  const { startAt, endAt } = windowFor(b, d.travelMinutes);
  const overlap = overlaps({ startAt, endAt });
  const ids = d.machines.map(String);
  assert(
    ids.length && new Set(ids).size === ids.length,
    422,
    'Choose distinct equipment.',
  );
  const machines = new Map();
  for (const equipment of [...ids].sort()) {
    const machine = await M.Equipment.findOneAndUpdate(
      {
        _id: equipment,
        deletedAt: null,
        status: { $in: ['Available', 'Reserved', 'In Use'] },
      },
      { $inc: { scheduleVersion: 1 } },
      { session: s, returnDocument: 'after' },
    );
    assert(
      machine &&
        (!service.categories.length ||
          service.categories.some((c) => c.equals(machine.category))),
      409,
      'Equipment is unavailable or incompatible with the service.',
    );
    assert(
      !(await M.MachineAssignment.exists({ equipment, ...overlap }).session(s)),
      409,
      'Machine or travel time overlaps another allocation.',
    );
    machines.set(equipment, machine);
  }
  let operator;
  if (d.employee) {
    operator = await M.Employee.findOneAndUpdate(
      {
        _id: d.employee,
        active: true,
        deletedAt: null,
        jobTitle: 'Operator',
        user: { $nin: await closedAccounts(s) },
      },
      { $inc: { scheduleVersion: 1 } },
      { session: s },
    );
    assert(operator, 409, 'Select an active operator.');
    assert(
      !(await M.OperatorAssignment.exists({
        employee: d.employee,
        ...overlap,
      }).session(s)),
      409,
      'Operator or travel time overlaps another allocation.',
    );
  }
  if (operator)
    assert(
      !(await Disruption.exists({
        kind: 'Absence',
        status: 'Active',
        employee: operator._id,
        startAt: { $lt: endAt },
        endAt: { $gt: startAt },
      }).session(s)),
      409,
      'This operator is recorded as absent at that time.',
    );
  // Automation repeats its own rules here, now that nobody else can interfere.
  await d.check?.();
  for (const equipment of ids)
    await create(
      M.MachineAssignment,
      {
        equipment,
        booking: b._id,
        startAt,
        endAt,
        travelMinutes: d.travelMinutes,
      },
      s,
    );
  let job;
  let duty;
  if (operator) {
    job = await create(
      M.Job,
      {
        booking: b._id,
        field: b.field,
        equipment: ids[0],
        employee: operator._id,
        requiresVerification: d.requiresVerification,
        photosRequired: d.photosRequired,
        instructions: d.instructions,
        automated: Boolean(d.automated),
      },
      s,
    );
    duty = await create(
      M.OperatorAssignment,
      {
        number: reference('DT'),
        employee: operator._id,
        booking: b._id,
        job: job._id,
        startAt,
        endAt,
        automated: Boolean(d.automated),
      },
      s,
    );
    if (operator.user) {
      const about = await related(b);
      const facts = dutyFacts(
        b,
        about,
        ids.map((id) => machines.get(id)),
        d.instructions,
      );
      const start = facts.find(([label]) => label === 'Start')[1];
      await notify(
        [operator.user],
        d.title || 'New job assignment',
        [b.number, start, about.village?.name].filter(Boolean).join(' · '),
        {
          session: s,
          event: d.event || 'duty.assigned',
          facts,
          record: b,
          path: '/jobs/' + job.id,
        },
      );
    }
  }
  b.allocated = true;
  if (b.queue?.state || d.automated) {
    b.set('queue.state', d.automated ? 'Allocated' : 'Manual');
    b.set('queue.code', undefined);
    b.set('queue.reason', undefined);
    b.set('queue.suggestedStart', undefined);
    b.set('queue.suggestedEnd', undefined);
  }
  await b.save({ session: s });
  return { job, duty, machines: [...machines.values()], operator };
}
/** Takes back a reservation that has not started, and tells the operator. */
export async function withdraw(b, s, reason) {
  await releaseAssignments(b, s, 'Cancelled', reason);
  const job = await M.Job.findOneAndUpdate(
    { booking: b._id, status: 'Scheduled' },
    { $set: { status: 'Cancelled' }, $inc: { revision: 1 } },
    { session: s },
  ).populate('employee', 'user');
  if (job?.employee?.user)
    await notify(
      [job.employee.user],
      'Job cancelled',
      `${b.number} · ${indiaTime(b.startAt)} · ${reason}`,
      { session: s, event: 'duty.cancelled', record: b },
    );
  b.allocated = false;
}
/** Frees the machines and the operator, and closes the operator's duty. */
export async function releaseAssignments(b, s, duty = 'Completed', reason) {
  await M.MachineAssignment.updateMany(
    { booking: b._id, status: 'Assigned' },
    { $set: { status: 'Released' } },
    { session: s },
  );
  await M.OperatorAssignment.updateMany(
    { booking: b._id, status: 'Assigned' },
    { $set: { status: 'Released', duty, closedAt: new Date(), reason } },
    { session: s },
  );
}
