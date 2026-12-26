import { col } from '../components/table/columns';
// One definition per operational table: columns, filters and wording.
const outstanding = (row) => Math.max(0, row.totalPaise - row.paidPaise);
const oneOf = (key, label, options, extra) => ({
  key,
  label,
  options,
  value: (row) => row[key],
  ...extra,
});
const range = (key, label) => ({
  key,
  label,
  type: 'range',
  value: (row) => row[key],
});
const linked = (key, label, resource) => ({
  key,
  label,
  type: 'reference',
  resource,
  value: (row) => row[key]?._id,
});
const equipment = linked('equipment', 'Equipment', 'equipment');
const open = ['Issued', 'Partially Paid'];
const jobStatuses = [
  'Scheduled',
  'In Progress',
  'Awaiting confirmation',
  'Awaiting verification',
  'Returned',
  'Completed',
  'Cancelled',
];
const repairStatuses = [
  'Reported',
  'Planned',
  'In Progress',
  'Awaiting approval',
  'Completed',
  'Dismissed',
];
const byServer = (options) => ({
  key: 'status',
  label: 'Statuses',
  quick: true,
  options,
  toParams: (status) => ({ status }),
});
export const views = {
  tasks: {
    label: 'Tasks',
    title: 'Tasks & inquiries',
    description: 'Farmer inquiries, follow-ups, collections and assigned work.',
    server: true,
    search: 'Search tasks…',
    columns: [
      col('title', 'Task'),
      col('kind', 'Type', 'badge'),
      col('farmer.name', 'Farmer'),
      col('farmer.phone', 'Phone'),
      col('assignee.name', 'Assigned to', null, {
        render: (r) => r.assignee?.name || 'Not assigned',
      }),
      col('dueAt', 'Due', 'datetime'),
      col('status', 'Status', 'badge'),
      col('createdBy.name', 'Created by', null, { optional: true }),
      col('completedAt', 'Completed', 'datetime', { optional: true }),
    ],
    filters: [
      byServer(['Open', 'Done']),
      oneOf(
        'kind',
        'Types',
        ['Farmer inquiry', 'Task', 'Payment collection', 'Follow-up'],
        { quick: true },
      ),
      range('dueAt', 'Due'),
    ],
    empty: {
      title: 'Nothing on the list',
      description: 'Register an inquiry or a task to keep track of it here.',
    },
  },
  auditLog: {
    label: 'Audit trail',
    title: 'Audit trail',
    description:
      'Who changed what, and when. Entries cannot be edited or removed.',
    server: true,
    search: 'Search action or record…',
    columns: [
      col('summary', 'Event'),
      col('actor.name', 'Person', null, {
        render: (r) => r.actor?.name || 'Farmer or system',
      }),
      col('role', 'Role'),
      col('resource', 'Record type'),
      col('createdAt', 'When', 'datetime'),
      col('resourceId', 'Record ID', null, { optional: true }),
    ],
    filters: [
      oneOf('role', 'Roles', [
        'Owner',
        'Manager',
        'Staff',
        'Operator',
        'Mechanic',
      ]),
      range('createdAt', 'Date'),
    ],
    empty: {
      title: 'No events yet',
      description: 'Changes made by the team are recorded here.',
    },
  },
  partsAvailable: {
    label: 'Availability',
    title: 'Spare parts',
    description: 'What is on the shelf. Request a part from an open repair.',
    server: true,
    search: 'Search SKU or part name…',
    columns: [
      col('name', 'Part'),
      col('sku', 'SKU'),
      col('stock', 'In stock', 'number'),
      col('level', 'Stock level', 'badge', {
        value: (r) =>
          r.stock === 0
            ? 'Out of stock'
            : r.stock <= r.reorderLevel
              ? 'Low stock'
              : 'In stock',
      }),
    ],
    empty: {
      title: 'No spare parts yet',
      description: 'Parts appear here once the office adds them.',
    },
  },
  partRequests: {
    label: 'Requests',
    title: 'Spare part requests',
    description: 'Parts mechanics need for open repairs.',
    search: 'Search part or machine…',
    columns: [
      col('part.name', 'Part'),
      col('quantity', 'Quantity', 'number'),
      col('part.stock', 'In stock', 'number'),
      col('equipment.name', 'For machine'),
      col('maintenance.description', 'Repair'),
      col('requestedBy.name', 'Requested by'),
      col('createdAt', 'Requested', 'datetime'),
      col('status', 'Status', 'badge'),
      col('note', 'Note', null, { optional: true }),
      col('decisionNote', 'Reason', null, { optional: true }),
    ],
    filters: [byServer(['Requested', 'Issued', 'Rejected'])],
    empty: {
      title: 'No requests',
      description: 'Requests are made from a repair that is in progress.',
    },
  },
  invoices: {
    label: 'Invoices',
    title: 'Billing & invoices',
    description: 'What farmers have been billed, and what is still due.',
    server: true,
    search: 'Search by invoice number…',
    columns: [
      col('number', 'Invoice'),
      col('farmer.name', 'Farmer'),
      col('booking.number', 'Booking'),
      col('issuedAt', 'Issued', 'date'),
      col('quantity', 'Quantity', 'number', { optional: true }),
      col('unit', 'Unit', null, { optional: true }),
      col('agreedRatePaise', 'Agreed rate', 'money', { optional: true }),
      col('chargesPaise', 'Extra charges', 'money', { optional: true }),
      col('discountPaise', 'Discount', 'money', { optional: true }),
      col('totalPaise', 'Invoice amount', 'money'),
      col('paidPaise', 'Received', 'money'),
      col('outstandingPaise', 'Outstanding', 'money', { value: outstanding }),
      col('status', 'Status', 'badge'),
    ],
    filters: [
      {
        key: 'status',
        label: 'Statuses',
        quick: true,
        options: [
          ['open', 'Awaiting payment'],
          'Issued',
          'Partially Paid',
          'Paid',
          'Void',
        ],
        type: 'status',
        value: (row) => row.status,
      },
      linked('farmer', 'Farmer', 'farmers'),
      range('issuedAt', 'Issued date'),
    ],
    empty: {
      title: 'No invoices yet',
      description:
        'An invoice is created when a farmer confirms completed work, or when a tool is returned.',
    },
  },
  payments: {
    label: 'Payments received',
    title: 'Payments & collections',
    description: 'Money received against invoices, by cash, UPI or deposit.',
    search: 'Search invoice, farmer or reference…',
    columns: [
      col('invoice.number', 'Invoice'),
      col('farmer.name', 'Farmer'),
      col('paidAt', 'Received on', 'datetime'),
      col('method', 'Method', 'badge'),
      col('reference', 'Reference'),
      col('amountPaise', 'Amount received', 'money'),
    ],
    filters: [
      oneOf(
        'method',
        'Methods',
        ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Deposit'],
        { quick: true },
      ),
      linked('farmer', 'Farmer', 'farmers'),
      range('paidAt', 'Received date'),
    ],
    empty: {
      title: 'No payments yet',
      description:
        'Collect a payment from an open invoice and it will appear here.',
    },
  },
  attendanceLog: {
    label: 'Attendance & wages',
    title: 'Accounts & payroll',
    description: 'Hours worked, wages earned and what has been paid.',
    search: 'Search employee…',
    columns: [
      col('employee.name', 'Employee'),
      col('day', 'Work date', 'date'),
      col('minutes', 'Time worked', 'duration'),
      col('wagesPaise', 'Wages', 'money'),
      col('state', 'Payment', 'badge', {
        value: (r) =>
          r.paidAt ? 'Paid' : r.wagesPaise > 0 ? 'Unpaid' : 'Nothing due',
      }),
      col('paidAt', 'Paid on', 'datetime'),
    ],
    filters: [
      {
        key: 'state',
        label: 'Payments',
        quick: true,
        options: ['Unpaid', 'Paid'],
        value: (r) => (r.paidAt ? 'Paid' : 'Unpaid'),
      },
      linked('employee', 'Employee', 'operations/employees'),
      range('day', 'Work date'),
    ],
    empty: {
      title: 'No attendance recorded',
      description:
        'Record attendance to calculate wages from each employee’s hourly rate.',
    },
  },
  employees: {
    label: 'Employees',
    title: 'Operator management',
    description: 'Operators, mechanics and staff available for work.',
    server: true,
    search: 'Search name or phone…',
    columns: [
      col('name', 'Name'),
      col('phone', 'Phone'),
      col('jobTitle', 'Position', 'badge'),
      col('user.name', 'Team account'),
      col('hourlyRatePaise', 'Hourly pay', 'money'),
      col('active', 'Status', 'active'),
    ],
    filters: [
      oneOf(
        'jobTitle',
        'Positions',
        ['Operator', 'Mechanic', 'Staff', 'Manager'],
        { quick: true },
      ),
      oneOf('active', 'Statuses', [
        ['true', 'Active'],
        ['false', 'Inactive'],
      ]),
    ],
    empty: {
      title: 'No employees yet',
      description:
        'Add operators and mechanics so work can be assigned to them.',
    },
  },
  expenses: {
    label: 'Expenses & subsidies',
    title: 'Expenses',
    description: 'Machine costs, instalments, wages and subsidies.',
    search: 'Search description, employee or equipment…',
    columns: [
      col('description', 'Description'),
      col('category', 'Category', 'badge'),
      col('date', 'Date', 'date'),
      col('equipment.name', 'Equipment'),
      col('employee.name', 'Employee'),
      col('method', 'Method'),
      col('amountPaise', 'Amount', 'money'),
    ],
    filters: [
      oneOf(
        'category',
        'Categories',
        ['Tractor EMI', 'Machine expense', 'Wages', 'Fuel', 'Subsidy', 'Other'],
        { quick: true },
      ),
      equipment,
      range('date', 'Date'),
    ],
    empty: {
      title: 'No entries yet',
      description:
        'Record instalments, machine expenses and subsidies to see your true costs.',
    },
  },
  repairs: {
    label: 'Service history',
    title: 'Maintenance',
    description: 'Planned services, breakdowns and completed repairs.',
    search: 'Search equipment, mechanic or work…',
    columns: [
      col('equipment.name', 'Equipment'),
      col('description', 'Work'),
      col('kind', 'Type', 'badge'),
      col('status', 'Status', 'badge'),
      col('mechanic.name', 'Mechanic'),
      col('dueAt', 'Due date', 'date'),
      col('dueHours', 'Due at', 'hours'),
      col('startedAt', 'Started', 'datetime', { optional: true }),
      col('completedAt', 'Completed', 'datetime', { optional: true }),
      col('downtimeMinutes', 'Downtime', 'duration', { optional: true }),
      col('costPaise', 'Repair cost', 'money'),
      col('reportedBy.name', 'Reported by', null, { optional: true }),
      col('work', 'Work performed', null, { optional: true }),
    ],
    filters: [
      byServer(repairStatuses),
      oneOf('kind', 'Type', ['Preventive', 'Breakdown']),
      equipment,
      range('dueAt', 'Due date'),
    ],
    empty: {
      title: 'No maintenance recorded',
      description:
        'Schedule a service or report a breakdown to start a machine’s history.',
    },
  },
  serviceDue: {
    label: 'Service due',
    title: 'Service due',
    description:
      'Planned services whose date or engine hours have been reached.',
    search: 'Search equipment…',
    columns: [
      col('equipment.name', 'Equipment'),
      col('description', 'Work'),
      col('mechanic.name', 'Mechanic'),
      col('dueAt', 'Due date', 'date'),
      col('dueHours', 'Due at', 'hours'),
      col('equipment.engineHours', 'Engine hours now', 'hours'),
    ],
    empty: {
      title: 'Nothing is due',
      description:
        'Services appear here once their date or engine hours are reached.',
    },
  },
  parts: {
    label: 'Spare parts',
    title: 'Inventory',
    description: 'Stock on hand, reorder levels and average purchase price.',
    server: true,
    search: 'Search SKU or part name…',
    columns: [
      col('name', 'Part'),
      col('sku', 'SKU'),
      col('stock', 'In stock', 'number'),
      col('reorderLevel', 'Reorder level', 'number'),
      col('level', 'Stock level', 'badge', {
        value: (r) =>
          r.stock === 0
            ? 'Out of stock'
            : r.stock <= r.reorderLevel
              ? 'Low stock'
              : 'In stock',
      }),
      col('unitCostPaise', 'Average unit price', 'money'),
      col('worthPaise', 'Stock value', 'money', {
        value: (r) => r.stock * r.unitCostPaise,
      }),
    ],
    empty: {
      title: 'No spare parts yet',
      description:
        'Add a part, then receive stock to track quantities and cost.',
    },
  },
  lowStock: {
    label: 'Low stock',
    title: 'Low stock',
    description: 'Parts at or below their reorder level.',
    search: 'Search part…',
    columns: [
      col('name', 'Part'),
      col('sku', 'SKU'),
      col('stock', 'In stock', 'number'),
      col('reorderLevel', 'Reorder level', 'number'),
    ],
    empty: {
      title: 'Stock levels are healthy',
      description: 'Parts appear here when they reach their reorder level.',
    },
  },
  movements: {
    label: 'Stock movements',
    title: 'Stock movements',
    description: 'Every receipt and use of spare parts.',
    search: 'Search part or equipment…',
    columns: [
      col('part.name', 'Part'),
      col('type', 'Movement', 'badge'),
      col('createdAt', 'Recorded', 'datetime'),
      col('quantity', 'Quantity', 'number'),
      col('unitCostPaise', 'Unit price', 'money'),
      col('equipment.name', 'Used on'),
    ],
    filters: [
      oneOf('type', 'Movements', ['Purchase', 'Consumption', 'Adjustment'], {
        quick: true,
      }),
      equipment,
      range('createdAt', 'Date'),
    ],
    empty: {
      title: 'No stock movements',
      description: 'Receiving or using a part creates an entry here.',
    },
  },
  fuelLog: {
    label: 'Diesel log',
    title: 'Fuel management',
    description: 'Diesel filled by machine, operator and meter reading.',
    search: 'Search equipment or operator…',
    columns: [
      col('equipment.name', 'Equipment'),
      col('date', 'Date', 'datetime'),
      col('employee.name', 'Operator'),
      col('job.startedAt', 'Job started', 'datetime', { optional: true }),
      col('litres', 'Litres', 'litres'),
      col('engineHours', 'Meter', 'hours'),
      col('rate', 'Price / litre', 'money', {
        value: (r) => (r.litres ? Math.round(r.costPaise / r.litres) : null),
      }),
      col('costPaise', 'Cost', 'money'),
    ],
    filters: [
      { ...equipment, quick: true },
      linked('employee', 'Operator', 'operations/employees'),
      range('date', 'Date'),
    ],
    empty: {
      title: 'No diesel recorded',
      description: 'Record each fill to see consumption by machine.',
    },
  },
  deposits: {
    label: 'Tool register',
    title: 'Tools & deposits',
    description: 'Tools out with farmers, deposits held, returns and charges.',
    search: 'Search tool, farmer or booking…',
    columns: [
      col('equipment.name', 'Tool'),
      col('farmer.name', 'Farmer'),
      col('booking.number', 'Booking'),
      col('checkedOutAt', 'Checked out', 'datetime'),
      col('dueAt', 'Due back', 'datetime'),
      col('status', 'Deposit', 'badge', {
        value: (r) =>
          r.status === 'Held' && r.dueAt && new Date(r.dueAt) < new Date()
            ? 'Overdue'
            : r.status,
      }),
      col('amountPaise', 'Deposit held', 'money'),
      col('condition', 'Condition out', null, { optional: true }),
      col('returnedAt', 'Returned', 'datetime', { optional: true }),
      col('returnCondition', 'Condition in', null, { optional: true }),
      col('damagePaise', 'Damage charge', 'money', { optional: true }),
      col('latePaise', 'Late charge', 'money', { optional: true }),
      col('refundedPaise', 'Refunded', 'money'),
    ],
    filters: [
      oneOf(
        'status',
        'Deposits',
        [
          ['Held', 'With farmer'],
          'Refunded',
          ['Adjusted', 'Adjusted for charges'],
        ],
        { quick: true },
      ),
      linked('farmer', 'Farmer', 'farmers'),
      range('dueAt', 'Due back'),
    ],
    empty: {
      title: 'No tools checked out',
      description:
        'Check out a tool from a confirmed daily booking to start a deposit record.',
    },
  },
  jobs: {
    label: 'Work orders',
    title: 'Field jobs',
    description: 'Assigned work, meter readings and completion.',
    server: true,
    search: 'Search by booking number…',
    columns: [
      col('booking.number', 'Booking'),
      col('equipment.name', 'Machine'),
      col('employee.name', 'Operator'),
      col('booking.startAt', 'Planned start', 'datetime'),
      col('status', 'Status', 'badge'),
      col('booking.endAt', 'Planned end', 'datetime', { optional: true }),
      col('startedAt', 'Started', 'datetime', { optional: true }),
      col('completedAt', 'Completed', 'datetime', { optional: true }),
      col('startReading', 'Start reading', 'hours', { optional: true }),
      col('endReading', 'End reading', 'hours', { optional: true }),
      col('workingHours', 'Hours worked', 'hours'),
      col('areaAcres', 'Area covered', 'acres'),
      col('fuelLitres', 'Fuel', 'litres'),
    ],
    filters: [
      byServer(jobStatuses),
      equipment,
      range('completedAt', 'Completed'),
    ],
    empty: {
      title: 'No field jobs',
      description:
        'A job is created when a confirmed booking is given a machine and operator.',
    },
  },
  measurements: {
    label: 'Measurements',
    title: 'Measurement history',
    description: 'Quantities recorded in the field and confirmed by farmers.',
    permission: 'dispatch:write',
    search: 'Search by person…',
    columns: [
      col('recordedAt', 'Recorded', 'datetime'),
      col('job.startedAt', 'Job started', 'datetime'),
      col('quantity', 'Quantity', 'number'),
      col('unit', 'Unit'),
      col('recordedBy.name', 'Recorded by'),
      col('confirmedByName', 'Confirmed by'),
      col('confirmedAt', 'Confirmed', 'datetime'),
    ],
    empty: {
      title: 'No measurements yet',
      description: 'Completing a job records its billable quantity here.',
    },
  },
  board: {
    label: 'Schedule board',
    title: 'Dispatch & scheduling',
    description: 'Give confirmed bookings a machine and an operator.',
  },
  allocations: {
    label: 'Machine allocations',
    title: 'Machine allocations',
    description: 'Every machine booking, including travel time.',
    search: 'Search machine or booking…',
    columns: [
      col('equipment.name', 'Machine'),
      col('equipment.code', 'Code'),
      col('booking.number', 'Booking'),
      col('startAt', 'From', 'datetime'),
      col('endAt', 'Until', 'datetime'),
      col('travelMinutes', 'Travel', 'duration'),
      col('status', 'Status', 'badge'),
    ],
    filters: [
      oneOf('status', 'Statuses', ['Assigned', 'Released'], { quick: true }),
      equipment,
      range('startAt', 'Start date'),
    ],
    empty: {
      title: 'No allocations',
      description: 'Allocate a confirmed booking to reserve a machine.',
    },
  },
  operators: {
    label: 'Operator allocations',
    title: 'Operator allocations',
    description: 'Who is working on which booking, and when.',
    search: 'Search operator or booking…',
    columns: [
      col('employee.name', 'Operator'),
      col('booking.number', 'Booking'),
      col('startAt', 'From', 'datetime'),
      col('endAt', 'Until', 'datetime'),
      col('status', 'Status', 'badge'),
    ],
    filters: [
      oneOf('status', 'Statuses', ['Assigned', 'Released'], { quick: true }),
      linked('employee', 'Operator', 'operations/employees'),
      range('startAt', 'Start date'),
    ],
    empty: {
      title: 'No operator allocations',
      description: 'Operators are reserved together with the machine.',
    },
  },
};
export const isOpenInvoice = (row) => open.includes(row.status);
export { outstanding };
