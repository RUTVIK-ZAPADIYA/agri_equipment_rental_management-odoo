export const ref = (key, label, resource, optional = false) => [
  key,
  label,
  'reference',
  resource,
  optional,
];
/** Someone who can really do this work, so the choice is never refused later. */
const person = (key, label, jobTitle) => [
  ...ref(key, label, 'operations/employees'),
  { params: () => ({ active: 'true', ...(jobTitle ? { jobTitle } : {}) }) },
];
const taskWorkers = { params: () => ({ can: 'tasks:work' }) };
export const select = (key, label, choices) => [key, label, 'select', choices];
export const num = (key, label) => [key, label, 'number'];
export const cash = (key, label, optional = false) => [
  key,
  label,
  'money',
  null,
  optional,
];
export const command = (name, title, fields, extra = {}) => ({
  title,
  url: '/operations/' + name,
  fields,
  ...extra,
});
const review = (name, title, data, permission) => ({
  approve: command(name, title, [['note', 'Note', 'text', null, true]], {
    data: { ...data, decision: 'Approve' },
    permission,
  }),
  back: command(
    name,
    'Return for correction',
    [['note', 'What needs to be corrected']],
    { data: { ...data, decision: 'Return' }, permission },
  ),
});
const taskKinds = ['Farmer inquiry', 'Task', 'Payment collection', 'Follow-up'];
const channels = ['Phone', 'WhatsApp', 'Walk-in', 'Email', 'Other'];
export const taskForm = command('task', 'New task or inquiry', [
  select('kind', 'Type', taskKinds),
  ['title', 'What is it about'],
  ref('farmer', 'Farmer', 'farmers', true),
  [
    ...ref('invoice', 'Invoice', 'operations/invoices', true),
    {
      when: (v, can) => v.kind === 'Payment collection' && can('billing:write'),
    },
  ],
  ['channel', 'Contacted by', 'select', channels, true],
  [
    ...ref('assignee', 'Assign to', 'users', true),
    {
      ...taskWorkers,
      when: (v, can) => can('tasks:assign') && can('users:read'),
    },
  ],
  ['dueAt', 'Due', 'datetime-local', null, true],
  ['details', 'Details', 'textarea', null, true],
]);
/** Absence and rain change which machines and people can be planned. */
export const absenceForm = command(
  'absence',
  'Record operator absence',
  [
    person('employee', 'Operator', 'Operator'),
    ['startAt', 'From', 'datetime-local'],
    ['endAt', 'Until', 'datetime-local'],
    ['reason', 'Reason'],
  ],
  {
    description:
      'The operator gets no new duties for this time. Planned duties are given to someone else or proposed for a new time.',
    success: 'Absence recorded.',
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
      'No field work is planned in this time. Affected bookings get a proposed new time.',
    success: 'Rain recorded.',
  },
);
export const breakdownForm = (fields, data) =>
  command(
    'reportBreakdown',
    'Report a breakdown',
    [
      ...fields,
      ['description', 'What is wrong'],
      ['machineDown', 'The machine cannot be used', 'checkbox', null, true],
    ],
    {
      data,
      permission: 'maintenance:report',
      success: 'Breakdown reported to the workshop and the office.',
    },
  );
const emailInvoice = (row) =>
  command('emailInvoice', 'Email invoice', [], {
    data: { invoice: row._id },
    description: `Send ${row.number} as a PDF, with a link to view or pay it, to the email on the farmer profile.`,
    success: 'Invoice emailed.',
  });
/** What can be done with the field work of booking `b`. */
export function jobActions(j, b) {
  const instruct = command(
    'instruct',
    'Send instruction',
    [['message', 'Instruction for the operator']],
    { data: { job: j._id }, permission: 'dispatch:write' },
  );
  const measure = [
    num('endReading', 'Ending engine hours'),
    // Work agreed per acre before hourly charging still needs its area.
    ...(b.rateUnit === 'Acre'
      ? [num('areaAcres', 'Area covered (acres)')]
      : []),
    ['fuelLitres', 'Fuel consumed (litres)', 'number', null, true],
    ['notes', 'Notes', 'text', null, true],
  ];
  if (j.status === 'Awaiting verification') {
    const { approve, back } = review(
      'verifyJob',
      'Verify and issue invoice',
      { job: j._id },
      'jobs:verify',
    );
    approve.fields = [
      [
        ...cash('chargesPaise', 'Extra charge (₹)', true),
        { when: (_v, can) => can('rates:write') },
      ],
      [
        'chargesNote',
        'What the charge is for',
        'text',
        null,
        false,
        { when: (v) => Number(v.chargesPaise) > 0 },
      ],
      ...approve.fields,
    ];
    return [approve, back];
  }
  if (j.status === 'Returned')
    return [
      command('resubmit', 'Correct measurements', measure, {
        data: { job: j._id },
      }),
    ];
  return j.status === 'Scheduled'
    ? [
        command(
          'start',
          'Start job',
          [num('startReading', 'Starting engine hours')],
          { data: { job: j._id } },
        ),
        instruct,
      ]
    : j.status === 'In Progress'
      ? [
          command('finish', 'Complete fieldwork', measure, {
            data: { job: j._id },
          }),
          instruct,
        ]
      : [];
}
const wageRate = (row) =>
  command(
    'wageRate',
    'Set pay rate',
    [cash('hourlyRatePaise', 'Hourly pay (₹)')],
    { data: { employee: row._id }, permission: 'accounts:write' },
  );
export const areas = {
  tasks: {
    title: 'Tasks & inquiries',
    permission: 'tasks:work',
    tabs: ['tasks'],
    actions: [taskForm],
    rowActions: (tab, t) =>
      t.status === 'Open'
        ? [
            command('completeTask', 'Complete', [['outcome', 'Outcome']], {
              data: { task: t._id },
            }),
            command(
              'taskNote',
              'Log contact',
              [
                ['note', 'What was discussed'],
                ['channel', 'Contacted by', 'select', channels, true],
              ],
              { data: { task: t._id } },
            ),
            ...(t.assignee
              ? []
              : [
                  command('assignTask', 'Take this', [], {
                    data: { task: t._id },
                    description: 'This item moves to your own list.',
                  }),
                ]),
            command(
              'assignTask',
              'Assign',
              [[...ref('assignee', 'Assign to', 'users'), taskWorkers]],
              { data: { task: t._id }, permission: 'tasks:assign' },
            ),
          ]
        : [],
  },
  audit: {
    title: 'Audit trail',
    permission: 'audit:read',
    tabs: ['auditLog'],
  },
  parts: {
    title: 'Spare parts',
    permission: 'parts:read',
    tabs: ['partsAvailable', 'partRequests'],
  },
  accounts: {
    title: 'Accounts & expenses',
    permission: 'accounts:write',
    tabs: ['attendanceLog', 'expenses', 'employees'],
    // One staff list: whoever plans the work finds it, with pay rates, under dispatch.
    elsewhere: { employees: 'dispatch:write' },
    actions: [
      command(
        'expense',
        'Record entry',
        [
          select('category', 'Category', [
            'Tractor EMI',
            'Other',
            'Machine expense',
            'Subsidy',
          ]),
          ['description', 'Description'],
          [
            ...ref('equipment', 'Equipment', 'equipment', true),
            {
              required: (v) =>
                ['Tractor EMI', 'Machine expense'].includes(v.category),
            },
          ],
          cash('amountPaise', 'Amount (₹)'),
          select('method', 'Payment method', ['Cash', 'UPI', 'Bank Transfer']),
        ],
        { idempotent: true },
      ),
      command('attendance', 'Record attendance', [
        person('employee', 'Employee'),
        ['day', 'Work date', 'date'],
        num('minutes', 'Minutes worked'),
      ]),
    ],
    rowActions: (tab, row) =>
      tab === 'employees'
        ? [wageRate(row)]
        : tab === 'attendanceLog' && !row.paidAt && row.wagesPaise > 0
          ? [
              command(
                'salary',
                'Record wage payment',
                [select('method', 'Method', ['Cash', 'UPI', 'Bank Transfer'])],
                { data: { attendance: row._id } },
              ),
            ]
          : [],
  },

  maintenance: {
    title: 'Maintenance',
    permission: 'maintenance:work',
    tabs: ['repairs', 'serviceDue'],
    actions: [
      command(
        'maintenance',
        'Schedule service',
        [
          ref('equipment', 'Equipment', 'equipment'),
          person('mechanic', 'Mechanic', 'Mechanic'),
          select('kind', 'Work type', ['Preventive', 'Breakdown']),
          ['description', 'Description'],
          [
            'dueAt',
            'Service date',
            'datetime-local',
            null,
            true,
            { hint: 'Preventive work needs a date or engine hours.' },
          ],
          ['dueHours', 'Due engine hours', 'number', null, true],
          [
            'requiresApproval',
            'A manager must approve the finished work',
            'checkbox',
            null,
            true,
          ],
        ],
        { permission: 'dispatch:write' },
      ),
      breakdownForm([ref('equipment', 'Equipment', 'equipment')]),
    ],
    rowActions: (tab, row) => {
      const data = { record: row._id };
      const accept = command('acceptRepair', 'Accept', [], {
        data,
        only: 'Mechanic',
        description: 'You take responsibility for this repair.',
      });
      const assign = command(
        'assignRepair',
        'Assign mechanic',
        [person('mechanic', 'Mechanic', 'Mechanic')],
        { data, permission: 'dispatch:write' },
      );
      if (row.status === 'Reported')
        return [
          accept,
          assign,
          command(
            'dismissReport',
            'Close report',
            [['reason', 'Why no repair is needed']],
            { data, permission: 'maintenance:verify' },
          ),
        ];
      if (row.status === 'Awaiting approval') {
        const { approve, back } = review(
          'approveRepair',
          'Approve repair',
          data,
          'maintenance:verify',
        );
        return [approve, back];
      }
      return row.status === 'Planned'
        ? [
            ...(row.acceptedAt ? [] : [accept]),
            command('beginRepair', 'Begin service', [], {
              data: { record: row._id },
              description:
                'The machine is taken out of the fleet until the work is finished.',
            }),
            assign,
          ]
        : row.status === 'In Progress'
          ? [
              command(
                'logRepair',
                'Record repair work',
                [['note', 'What was done']],
                { data },
              ),
              command(
                'inspectRepair',
                'Record inspection',
                [
                  ['note', 'Findings'],
                  ['engineHours', 'Engine hours now', 'number', null, true],
                ],
                { data },
              ),
              command(
                'requestPart',
                'Request spare part',
                [
                  ref('part', 'Spare part', 'operations/partsAvailable'),
                  num('quantity', 'Quantity'),
                  ['note', 'Note', 'text', null, true],
                ],
                { data, permission: 'parts:request' },
              ),
              command(
                'finishRepair',
                'Complete service',
                [
                  ['work', 'Work performed'],
                  [
                    ...cash(
                      'costPaise',
                      'Repair expense excluding stock (₹)',
                      true,
                    ),
                    { when: (_v, can) => can('maintenance:expense') },
                  ],
                ],
                { data: { record: row._id } },
              ),
            ]
          : [];
    },
  },

  inventory: {
    title: 'Inventory & fuel',
    permission: 'stock:write',
    tabs: ['parts', 'partRequests', 'movements', 'fuelLog'],
    actions: [
      command('fuel', 'Record diesel', [
        ref('equipment', 'Equipment', 'equipment'),
        person('employee', 'Operator', 'Operator'),
        ref('job', 'Job', 'operations/jobs', true),
        num('engineHours', 'Meter reading'),
        num('litres', 'Litres'),
        cash('costPaise', 'Total cost (₹)'),
      ]),
      command('part', 'Add spare part', [
        ['sku', 'SKU'],
        ['name', 'Part name'],
        num('reorderLevel', 'Reorder level'),
        cash('unitCostPaise', 'Initial unit price (₹)'),
      ]),
    ],
    rowActions: (tab, row) =>
      tab === 'partRequests' && row.status === 'Requested'
        ? [
            command('issuePart', 'Issue part', [], {
              data: { request: row._id },
              description:
                'Stock is reduced and the part is charged to this repair.',
            }),
            command('rejectPart', 'Reject', [['reason', 'Reason']], {
              data: { request: row._id },
            }),
          ]
        : tab === 'parts'
          ? [
              command(
                'stock',
                'Receive',
                [
                  num('quantity', 'Units received'),
                  cash('unitCostPaise', 'Purchase price per unit (₹)'),
                ],
                { data: { part: row._id, type: 'Purchase' } },
              ),
              command(
                'stock',
                'Use',
                [
                  num('quantity', 'Units consumed'),
                  ref('equipment', 'Equipment', 'equipment'),
                ],
                { data: { part: row._id, type: 'Consumption' } },
              ),
            ]
          : [],
  },

  tools: {
    title: 'Tools & deposits',
    permission: 'billing:write',
    tabs: ['deposits'],
    rowActions: (tab, row) =>
      row.status === 'Held'
        ? [
            command(
              'returnTool',
              'Record return and refund',
              [
                ['returnCondition', 'Return condition'],
                cash('damagePaise', 'Damage charge (₹)'),
                cash('latePaise', 'Late charge (₹)'),
              ],
              {
                data: { deposit: row._id },
                short: 'Return',
                description:
                  'Confirm after refunding the deposit less charges. Damaged equipment goes out of service.',
              },
            ),
          ]
        : [],
  },

  billing: {
    title: 'Billing & payments',
    permission: 'billing:write',
    tabs: ['invoices', 'payments'],
    rowActions: (tab, row) =>
      tab === 'invoices' && ['Issued', 'Partially Paid'].includes(row.status)
        ? [
            command(
              'payment',
              'Collect payment',
              [
                cash('amountPaise', 'Amount received (₹)'),
                select('method', 'Payment method', ['Cash', 'UPI']),
                [
                  'reference',
                  'UPI reference',
                  'text',
                  null,
                  false,
                  { when: (v) => v.method === 'UPI' },
                ],
              ],
              {
                data: { invoice: row._id },
                idempotent: true,
                short: 'Collect',
              },
            ),
            emailInvoice(row),
            command('emailReminder', 'Email reminder', [], {
              data: { invoice: row._id },
              description:
                'Send the outstanding balance for ' +
                row.number +
                ' to the email on the farmer profile.',
            }),
            command('reminder', 'Create follow-up', [], {
              data: { invoice: row._id },
            }),
          ]
        : tab === 'invoices' && row.status === 'Paid'
          ? [emailInvoice(row)]
          : [],
  },
  dispatch: {
    title: 'Dispatch & operators',
    permission: 'dispatch:write',
    tabs: ['board', 'employees'],
    rowActions: (tab, row) =>
      tab === 'employees'
        ? [
            command(
              'updateEmployee',
              'Edit employee',
              [
                ['name', 'Name'],
                ['phone', 'Phone'],
                select('state', 'Status', ['Active', 'Inactive']),
                [
                  ...ref('user', 'New team account', 'users', true),
                  { params: () => ({ active: 'true', role: row.jobTitle }) },
                ],
              ],
              {
                data: { employee: row._id },
                initial: {
                  name: row.name,
                  phone: row.phone,
                  state: row.active ? 'Active' : 'Inactive',
                },
              },
            ),
            wageRate(row),
          ]
        : [],
    actions: [
      rainForm,
      absenceForm,
      command('employee', 'Add employee', [
        ['name', 'Full name'],
        ['phone', 'Phone'],
        select('jobTitle', 'Position', ['Operator', 'Mechanic', 'Staff']),
        [
          ...ref('user', 'Linked team account', 'users', true),
          {
            params: (v) => ({
              active: 'true',
              ...(v.jobTitle ? { role: v.jobTitle } : {}),
            }),
          },
        ],
        [
          ...cash('hourlyRatePaise', 'Hourly pay (₹)', true),
          { when: (_v, can) => can('accounts:write') },
        ],
      ]),
    ],
  },
};
