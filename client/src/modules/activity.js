// The audit log stores short codes; turn them into sentences people read.
const events = {
  payment: 'Payment received',
  expense: 'Expense recorded',
  attendance: 'Attendance recorded',
  salary: 'Wages paid',
  wageRate: 'Pay rate updated',
  fuel: 'Diesel fill recorded',
  part: 'Spare part added',
  stock: 'Stock movement recorded',
  maintenance: 'Maintenance scheduled',
  beginRepair: 'Service started',
  finishRepair: 'Service completed',
  allocate: 'Machine and operator allocated',
  release: 'Allocation released',
  start: 'Field job started',
  finish: 'Field job completed',
  'farmer confirmed': 'Farmer confirmed the work',
  checkout: 'Tool checked out',
  returnTool: 'Tool returned',
  reminder: 'Payment follow-up created',
  'email reminder': 'Payment reminder emailed',
  confirm: 'Booking confirmed',
  cancel: 'Booking cancelled',
  reschedule: 'Booking rescheduled',
  logout: 'Signed out',
  login: 'Signed in',
  task: 'Task or inquiry created',
  assignTask: 'Task assigned',
  taskNote: 'Contact with farmer logged',
  completeTask: 'Task completed',
  progress: 'Job progress recorded',
  resubmit: 'Job measurements corrected',
  instruct: 'Instruction sent to operator',
  verifyJob: 'Job reviewed',
  reportBreakdown: 'Breakdown reported',
  assignRepair: 'Repair assigned',
  acceptRepair: 'Repair accepted',
  dismissReport: 'Breakdown report closed',
  inspectRepair: 'Inspection recorded',
  logRepair: 'Repair work recorded',
  approveRepair: 'Repair reviewed',
  requestPart: 'Spare part requested',
  issuePart: 'Spare part issued',
  rejectPart: 'Spare part request rejected',
  'change permissions': 'Permissions changed',
  'password reset': 'Password reset',
  'link account': 'Account linked to employee',
  registration: 'Account registered',
  'add photograph': 'Photograph added',
  'upload image': 'Equipment photo updated',
};
const verbs = { create: 'added', update: 'updated', deactivate: 'archived' };
const nouns = {
  farmers: 'Farmer',
  villages: 'Village',
  fields: 'Field',
  equipment: 'Equipment',
  'rental-services': 'Rental service',
  users: 'Team member',
  bookings: 'Booking',
};
export function describeActivity({ action, resource, summary = '' }) {
  if (events[action]) return events[action];
  const name = summary.split(': ').slice(1).join(': ');
  if (verbs[action] && nouns[resource])
    return `${nouns[resource]} ${verbs[action]}${name && name !== resource ? ` · ${name}` : ''}`;
  return summary || action;
}
