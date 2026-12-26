import {
  CalendarClock,
  CircleCheck,
  CircleX,
  PackageCheck,
  Route,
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
  const editable =
    !b.allocated &&
    ['Pending', 'Confirmed'].includes(b.status) &&
    can('farmers:write');
  if (editable && b.status === 'Pending')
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
        ],
        {
          data: { booking: b._id },
          initial: { travelMinutes: 0 },
          success: 'Machine and operator allocated.',
        },
      ),
    });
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
  if (
    b.status === 'Confirmed' &&
    !b.allocated &&
    b.rateUnit === 'Day' &&
    can('billing:write')
  )
    actions.push({
      label: 'Check out tool',
      icon: PackageCheck,
      action: command(
        'checkout',
        'Check out tool',
        [
          ref('equipment', 'Tool', 'equipment'),
          cash('amountPaise', 'Deposit received (₹)'),
          select('method', 'Method', ['Cash', 'UPI']),
          ['condition', 'Condition'],
        ],
        { data: { booking: b._id } },
      ),
    });
  if (editable)
    actions.push(
      {
        label: 'Reschedule',
        icon: CalendarClock,
        action: transition(b, 'Reschedule', [
          ['startAt', 'New start', 'datetime-local'],
          ['endAt', 'New end', 'datetime-local'],
          ['reason', 'Reason for rescheduling'],
        ]),
      },
      {
        label: 'Cancel booking',
        icon: CircleX,
        tone: 'danger',
        action: transition(b, 'Cancel', [['reason', 'Cancellation reason']]),
      },
    );
  return actions;
}
export const priorities = { 1: 'High', 2: 'Normal', 3: 'Low' };
export const bookingStatuses = [
  'Pending',
  'Confirmed',
  'In Progress',
  'Completed',
  'Cancelled',
];
/** The allocation is cleared once work ends, so it only means something before that. */
export const allocationOf = (booking) => {
  if (booking.allocated) return 'Allocated';
  return ['Pending', 'Confirmed'].includes(booking.status)
    ? 'Not allocated'
    : null;
};
