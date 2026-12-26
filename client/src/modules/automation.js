import { col } from '../components/table/columns';
import { command, ref } from './operations';
const statuses = (options) => ({
  key: 'status',
  label: 'Statuses',
  quick: true,
  options,
  toParams: (status) => ({ status }),
});
export const queueStates = {
  Queued: 'In line',
  Waiting: 'Waiting for resources',
  Attention: 'Needs a decision',
  Allocated: 'Allocated automatically',
  Manual: 'Handled by the office',
};
export const absenceForm = command(
  'absence',
  'Record operator absence',
  [
    ref('employee', 'Operator', 'operations/employees'),
    ['startAt', 'From', 'datetime-local'],
    ['endAt', 'Until', 'datetime-local'],
    ['reason', 'Reason'],
  ],
  {
    description:
      'The operator gets no new duties for this time. Planned duties are given to someone else or proposed for a new time.',
    success: 'Absence recorded. Affected duties are being checked.',
  },
);
export const rainForm = command(
  'rain',
  'Stop field work for rain',
  [
    [
      ...ref('village', 'Village', 'villages', true),
      { hint: 'Leave empty for the whole service area.' },
    ],
    ['startAt', 'From', 'datetime-local'],
    ['endAt', 'Until', 'datetime-local'],
    ['reason', 'What is expected'],
  ],
  {
    description:
      'No field work is allocated in this time. Affected bookings get a proposed new time.',
    success: 'Rain recorded. Affected bookings are being checked.',
  },
);
const retry = (kind, row, title, description) => ({
  title,
  description,
  url: `/automation/${kind}/${row._id}/retry`,
  fields: [],
  success: 'Queued again.',
});
/** The lists of the automation page. Each one is a permission of its own. */
export const automationTabs = {
  proposals: {
    label: 'Proposed changes',
    permission: 'dispatch:write',
    columns: [
      col('booking.number', 'Booking'),
      col('reason', 'Why'),
      col('currentStart', 'Agreed time', 'datetime'),
      col('startAt', 'Proposed time', 'datetime'),
      col('machines', 'Machine', null, {
        value: (p) => p.machines.map((m) => m.name).join(', '),
      }),
      col('employee.name', 'Operator'),
      col('status', 'Status', 'badge'),
      col('decidedBy.name', 'Decided by', null, { optional: true }),
    ],
    filters: [statuses(['Open', 'Accepted', 'Rejected', 'Expired'])],
    initial: { status: 'Open' },
    empty: {
      title: 'No changes to approve',
      description:
        'When a breakdown, absence, delay or rain affects a booking, the suggested change waits here.',
    },
    rowActions: (p) =>
      p.status === 'Open'
        ? [
            command('decideProposal', 'Accept change', [], {
              data: { proposal: p._id, decision: 'Accept' },
              description:
                'The farmer and the operator are told about the new plan.',
              success: 'The booking was changed.',
            }),
            command(
              'decideProposal',
              'Keep as agreed',
              [['note', 'Note', 'text', null, true]],
              {
                data: { proposal: p._id, decision: 'Reject' },
                description:
                  'The booking stays as it is. Plan the resources yourself.',
              },
            ),
          ]
        : [],
  },
  disruptions: {
    label: 'Absence and rain',
    permission: 'dispatch:write',
    columns: [
      col('kind', 'Type', 'badge'),
      col('about', 'Affects', null, {
        value: (d) => d.employee?.name || d.village?.name || 'Whole area',
      }),
      col('startAt', 'From', 'datetime'),
      col('endAt', 'Until', 'datetime'),
      col('reason', 'Reason'),
      col('status', 'Status', 'badge'),
      col('recordedBy.name', 'Recorded by', null, { optional: true }),
    ],
    filters: [statuses(['Active', 'Ended'])],
    empty: {
      title: 'Nothing recorded',
      description: 'Record an absence or rain and the schedule adapts.',
    },
    rowActions: (d) =>
      d.status === 'Active' && new Date(d.endAt) > new Date()
        ? [
            command('endDisruption', 'End now', [], {
              data: { disruption: d._id },
              description: 'New work can be planned for this time again.',
            }),
          ]
        : [],
  },
  activity: {
    label: 'Decisions',
    permission: 'automation:read',
    endpoint: 'automationRuns',
    search: 'Search booking, machine or decision…',
    columns: [
      col('decision', 'Decision'),
      col('entity.label', 'About'),
      col('reason', 'Why'),
      col('status', 'Result', 'badge'),
      col('createdAt', 'When', 'datetime'),
      col('workflow', 'Workflow', null, { optional: true }),
      col('trigger', 'Trigger', null, { optional: true }),
      col('actor.name', 'By', null, {
        value: (r) => r.actor?.name || 'System',
      }),
      col('number', 'Reference', null, { optional: true }),
    ],
    filters: [
      statuses(['Succeeded', 'Waiting', 'Proposed', 'Escalated', 'Failed']),
    ],
    empty: {
      title: 'No decisions yet',
      description: 'Every automatic decision is written here with its reason.',
    },
  },
  deliveries: {
    label: 'Messages',
    permission: 'automation:read',
    search: 'Search subject, person or booking…',
    columns: [
      col('subject', 'Message'),
      col('recipient.name', 'To'),
      col('recipient.role', 'Role'),
      col('status', 'Status', 'badge'),
      col('attempts', 'Attempts', 'number'),
      col('sentAt', 'Sent', 'datetime'),
      col('createdAt', 'Created', 'datetime'),
      col('error', 'Last problem', null, { optional: true }),
      col('recipient.address', 'Address', null, { optional: true }),
      col('nextAt', 'Next attempt', 'datetime', { optional: true }),
      col('number', 'Reference', null, { optional: true }),
    ],
    filters: [statuses(['Queued', 'Sending', 'Sent', 'Failed', 'Expired'])],
    empty: {
      title: 'No messages yet',
      description: 'Emails to farmers and the team are listed here.',
    },
    rowActions: (d, can) =>
      can('automation:retry') && ['Failed', 'Expired'].includes(d.status)
        ? [
            retry(
              'deliveries',
              d,
              'Send again',
              `“${d.subject}” goes back into the queue for ${d.recipient.name}.`,
            ),
          ]
        : [],
  },
  events: {
    label: 'Steps',
    permission: 'automation:read',
    endpoint: 'automationEvents',
    search: 'Search step or record…',
    columns: [
      col('type', 'Step'),
      col('entity.label', 'About'),
      col('status', 'Status', 'badge'),
      col('attempts', 'Attempts', 'number'),
      col('createdAt', 'Created', 'datetime'),
      col('result', 'Result'),
      col('error', 'Last problem', null, { optional: true }),
      col('completedAt', 'Completed', 'datetime', { optional: true }),
    ],
    filters: [statuses(['Queued', 'Processing', 'Done', 'Failed'])],
    empty: {
      title: 'No steps yet',
      description: 'Internal events and their handling are listed here.',
    },
    rowActions: (e, can) =>
      can('automation:retry') && e.status === 'Failed'
        ? [
            retry(
              'events',
              e,
              'Run again',
              'The step looks at the current state, so nothing happens twice.',
            ),
          ]
        : [],
  },
};
