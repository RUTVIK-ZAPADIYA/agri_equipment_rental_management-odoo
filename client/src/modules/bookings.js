import {
  CalendarClock,
  ChevronsUp,
  CircleCheck,
  CircleX,
  PackageCheck,
  Repeat,
  Route,
  Search,
  Undo2,
} from 'lucide-react';
import { command, ref, num, cash, select } from './operations';
const transition = (b, type, fields = []) => ({
  title: `${type} ${b.number}`,
  url: `/bookings/${b._id}/transition`,
  data: { action: type.toLowerCase() },
  fields,
});
/** Actions the booking's state and the user's permissions allow right now. */
export function bookingActions(b, can) {
  const actions = [];
  const open = !b.allocated && ['Pending', 'Confirmed'].includes(b.status);
  if (open && b.status === 'Pending' && can('bookings:approve'))
    actions.push({
      label: 'Confirm',
      icon: CircleCheck,
      primary: true,
      action: {
        ...transition(b, 'Confirm'),
        description:
          'Accept this rental request. It can then be given a machine and operator.',
        success: 'Request converted to a confirmed booking.',
      },
    });
  if (b.status === 'Confirmed' && !b.allocated && can('dispatch:write'))
    actions.push({
      label: 'Allocate',
      icon: Route,
      primary: true,
      action: command(
        'allocate',
        'Allocate ' + b.number,
        [
          [
            ...num('travelMinutes', 'Travel time before booking (minutes)'),
            null,
            false,
            { hint: 'Machines and operators below are free for this time.' },
          ],
          ref('equipment', 'Machine', 'equipment'),
          ref('implement', 'Additional implement', 'equipment', true),
          ref('employee', 'Operator', 'operations/employees'),
          ['instructions', 'Instructions for the operator', 'text', null, true],
          [
            'requiresVerification',
            'Manager must verify the work before it is billed',
            'checkbox',
            null,
            true,
          ],
          [
            'photosRequired',
            'Photographs are required',
            'checkbox',
            null,
            true,
          ],
        ],
        {
          data: { booking: b._id },
          initial: { travelMinutes: 0 },
          success: 'Machine and operator allocated.',
        },
      ),
    });
  if (open && can('dispatch:write')) {
    if (!['Queued', 'Waiting'].includes(b.queue?.state))
      actions.push({
        label: 'Find a free machine',
        icon: Search,
        action: command('requeueBooking', 'Find a free machine', [], {
          data: { booking: b._id },
          description:
            'The best free machine and operator are reserved within a minute. If none are free, the booking keeps its place and waits.',
          success: 'Looking for a free machine.',
        }),
      });
    else
      actions.push({
        label: 'Serve before others',
        icon: ChevronsUp,
        action: command(
          'prioritizeBooking',
          'Serve before others',
          [['reason', 'Reason']],
          {
            data: { booking: b._id },
            description:
              'Earlier requests are served after this one. Your reason is kept on record.',
          },
        ),
      });
  }
  if (b.status === 'Confirmed' && b.allocated && can('dispatch:write'))
    actions.push(
      {
        label: 'Move to a new time',
        icon: CalendarClock,
        action: command(
          'moveBooking',
          'Move ' + b.number,
          [
            ['startAt', 'New start', 'datetime-local'],
            ['endAt', 'New end', 'datetime-local'],
            ['reason', 'Reason'],
          ],
          {
            data: { booking: b._id },
            description:
              'A free machine and operator are reserved for the new time. If none are free, nothing changes.',
            success: 'Booking moved. The farmer and the operator are told.',
          },
        ),
      },
      !b.toolHire && {
        label: 'Change machine or operator',
        icon: Repeat,
        action: command(
          'reassign',
          'Reassign ' + b.number,
          [
            ref('equipment', 'Machine', 'equipment'),
            ref('implement', 'Additional implement', 'equipment', true),
            ref('employee', 'Operator', 'operations/employees'),
            ['reason', 'Reason'],
          ],
          {
            data: { booking: b._id },
            description:
              'Both operators are told. The earlier duty stays on record as reassigned.',
            success: 'Duty reassigned.',
          },
        ),
      },
    );
  if (b.status === 'Confirmed' && b.allocated && can('dispatch:write'))
    actions.push({
      label: 'Release allocation',
      icon: Undo2,
      action: command('release', 'Release allocation', [['reason', 'Reason']], {
        data: { booking: b._id },
        description:
          'Frees the machine and operator, and cancels the scheduled job.',
      }),
    });
  if (b.status === 'Confirmed' && b.toolHire && can('billing:write'))
    actions.push({
      label: 'Check out tool',
      icon: PackageCheck,
      action: command(
        'checkout',
        'Check out tool',
        [
          [
            ...ref('equipment', 'Tool', 'equipment'),
            { params: () => ({ status: 'Available' }) },
          ],
          cash('amountPaise', 'Deposit received (₹)'),
          select('method', 'Method', ['Cash', 'UPI']),
          ['condition', 'Condition'],
        ],
        { data: { booking: b._id } },
      ),
    });
  if (open && can('bookings:write'))
    actions.push({
      label: 'Reschedule',
      icon: CalendarClock,
      action: transition(b, 'Reschedule', [
        ['startAt', 'New start', 'datetime-local'],
        ['endAt', 'New end', 'datetime-local'],
        ['reason', 'Reason for rescheduling'],
      ]),
    });
  if (['Pending', 'Confirmed'].includes(b.status) && can('bookings:cancel'))
    actions.push({
      label: 'Cancel booking',
      icon: CircleX,
      tone: 'danger',
      action: {
        ...transition(b, 'Cancel', [['reason', 'Cancellation reason']]),
        description: b.allocated
          ? 'The machine and operator become free, and the operator and the farmer are told.'
          : undefined,
      },
    });
  return actions.filter(Boolean);
}
export const priorities = { 1: 'High', 2: 'Normal', 3: 'Low' };
export const bookingStatuses = [
  'Pending',
  'Confirmed',
  'In Progress',
  'Completed',
  'Cancelled',
];
/** Bookings in progress say how far the field work is. */
export const progressOf = (booking) =>
  booking.status === 'In Progress' && booking.work
    ? booking.work
    : booking.status;
/** The allocation is cleared once work ends, so it only means something before that. */
export const allocationOf = (booking) => {
  if (booking.allocated) return 'Allocated';
  return ['Pending', 'Confirmed'].includes(booking.status)
    ? 'Not allocated'
    : null;
};
