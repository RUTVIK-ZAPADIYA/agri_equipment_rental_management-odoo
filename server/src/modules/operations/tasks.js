import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { allows } from '../../config/permissions.js';
import { notify, notifyHolders } from '../../services/notify.js';
import { create, date, form, id, label, one } from './shared.js';
const permission = 'tasks:work';
const channel = z.enum(['Phone', 'WhatsApp', 'Walk-in', 'Email', 'Other']);
/** Staff see their own tasks and those nobody has taken; assigners see all. */
export async function taskScope(req) {
  return allows(req.user, 'tasks:assign')
    ? {}
    : { assignee: { $in: [req.user._id, null] } };
}
const open = async (d, s, req) =>
  one(M.Task, { _id: d.task, status: 'Open', ...(await taskScope(req)) }, s);
async function worker(user, s) {
  const person = await one(
    M.User,
    { _id: user, active: true, deletedAt: null },
    s,
  );
  assert(
    allows(person, permission),
    422,
    'This person’s account cannot work on tasks.',
  );
  return person._id;
}
const related = { farmer: M.Farmer, booking: M.Booking, invoice: M.Invoice };
export const taskCommands = {
  task: {
    permission,
    schema: form({
      kind: z.enum([
        'Task',
        'Farmer inquiry',
        'Payment collection',
        'Follow-up',
      ]),
      title: label,
      details: label.optional(),
      channel: channel.optional(),
      farmer: id.optional(),
      booking: id.optional(),
      invoice: id.optional(),
      assignee: id.optional(),
      dueAt: date.optional(),
    }),
    async run(d, s, req) {
      const assigner = allows(req.user, 'tasks:assign');
      assert(
        !d.assignee || d.assignee === req.user.id || assigner,
        403,
        'You cannot assign tasks to other people.',
      );
      for (const [key, model] of Object.entries(related))
        if (d[key]) await one(model, { _id: d[key] }, s);
      const assignee = d.assignee
        ? await worker(d.assignee, s)
        : // An inquiry waits for whoever is free; other tasks belong to their author.
          assigner || d.kind === 'Farmer inquiry'
          ? undefined
          : req.user._id;
      const task = await create(
        M.Task,
        { ...d, assignee, createdBy: req.user._id },
        s,
      );
      const options = {
        session: s,
        except: req.user._id,
        event: 'task.assigned',
        record: task,
        path: '/tasks',
      };
      if (assignee && !assignee.equals(req.user._id))
        await notify([assignee], 'New task assigned', d.title, options);
      else if (!assignee)
        await notifyHolders(
          permission,
          `New ${d.kind.toLowerCase()}`,
          d.title,
          options,
        );
      return task;
    },
  },
  assignTask: {
    permission,
    schema: form({ task: id, assignee: id.optional() }),
    async run(d, s, req) {
      const task = await open(d, s, req);
      const assignee = d.assignee || req.user.id;
      assert(
        assignee === req.user.id || allows(req.user, 'tasks:assign'),
        403,
        'You cannot assign tasks to other people.',
      );
      task.assignee = await worker(assignee, s);
      await task.save({ session: s });
      if (assignee !== req.user.id)
        await notify([assignee], 'New task assigned', task.title, {
          session: s,
          event: 'task.assigned',
          record: task,
          path: '/tasks',
        });
      return task;
    },
  },
  taskNote: {
    permission,
    schema: form({ task: id, note: label, channel: channel.optional() }),
    async run(d, s, req) {
      const task = await open(d, s, req);
      task.notes.push({
        note: d.note,
        channel: d.channel,
        by: req.user._id,
        at: new Date(),
      });
      return task.save({ session: s });
    },
  },
  completeTask: {
    permission,
    schema: form({ task: id, outcome: label }),
    async run(d, s, req) {
      const task = await open(d, s, req);
      task.assignee ??= req.user._id;
      task.status = 'Done';
      task.outcome = d.outcome;
      task.completedAt = new Date();
      await task.save({ session: s });
      if (task.createdBy && !task.createdBy.equals(req.user._id))
        await notify(
          [task.createdBy],
          'Task completed',
          `${task.title} · ${d.outcome}`,
          { session: s },
        );
      return task;
    },
  },
};
