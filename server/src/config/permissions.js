export const roles = [
  'Owner',
  'Manager',
  'Staff',
  'Operator',
  'Mechanic',
  'Farmer',
];
/** Every permission the API checks, grouped and named for people. The Owner holds all of them. */
export const catalog = [
  [
    'Workspace',
    [
      ['dashboard:read', 'See the business overview with revenue and expenses'],
      ['tasks:work', 'Handle assigned tasks and farmer inquiries'],
      ['tasks:assign', 'Assign tasks to other people'],
    ],
  ],
  [
    'Master data',
    [
      ['farmers:read', 'View farmers'],
      ['farmers:write', 'Register and edit farmers'],
      ['villages:read', 'View villages'],
      ['villages:write', 'Add and edit villages'],
      ['fields:read', 'View fields'],
      ['fields:write', 'Add and edit fields'],
      ['equipment:read', 'View equipment'],
      ['equipment:write', 'Add and edit equipment'],
      ['rental-services:read', 'View rental services and rates'],
      ['rental-services:write', 'Edit rental services'],
      ['rates:write', 'Change prices, discounts and negotiated rates'],
      ['records:delete', 'Deactivate master records'],
    ],
  ],
  [
    'Bookings',
    [
      ['bookings:read', 'View rental requests and bookings'],
      ['bookings:write', 'Create and reschedule bookings'],
      ['bookings:approve', 'Confirm rental requests'],
      ['bookings:cancel', 'Cancel bookings'],
    ],
  ],
  [
    'Field operations',
    [
      ['dispatch:write', 'Allocate machines and operators, manage employees'],
      ['jobs:work', 'Start and complete field jobs'],
      ['jobs:verify', 'Verify completed jobs'],
    ],
  ],
  [
    'Maintenance and stock',
    [
      ['maintenance:report', 'Report a breakdown'],
      ['maintenance:work', 'Carry out maintenance'],
      ['maintenance:expense', 'Record repair expenses'],
      ['maintenance:verify', 'Approve completed repairs'],
      ['parts:read', 'View spare parts availability'],
      ['parts:request', 'Request spare parts'],
      ['stock:write', 'Issue spare parts, record stock and diesel'],
    ],
  ],
  [
    'Money and reports',
    [
      ['billing:write', 'Collect payments, handle tools and deposits'],
      ['reports:read', 'View operational reports without financial figures'],
      ['accounts:write', 'Payroll, expenses and financial reports'],
    ],
  ],
  [
    'Administration',
    [
      ['users:read', 'View team members'],
      ['users:write', 'Create, edit and deactivate employee accounts'],
      ['users:permissions', 'Change the permissions of employee accounts'],
      ['audit:read', 'View the audit trail'],
    ],
  ],
  [
    'Automation',
    [
      ['automation:read', 'See automatic decisions and message delivery'],
      ['automation:retry', 'Retry failed automation steps and messages'],
      ['automation:manage', 'Change the automation rules'],
    ],
  ],
];
export const allPermissions = catalog.flatMap(([, list]) =>
  list.map(([permission]) => permission),
);
/** Delegating administration stays with the Owner, whoever else manages accounts. */
export const ownerGrantOnly = [
  'users:write',
  'users:permissions',
  'audit:read',
  'automation:manage',
];
/** A permission is only usable together with the one it builds on. */
export const requires = {
  'tasks:assign': 'tasks:work',
  'farmers:write': 'farmers:read',
  'villages:write': 'villages:read',
  'fields:write': 'fields:read',
  'equipment:write': 'equipment:read',
  'rental-services:write': 'rental-services:read',
  'bookings:write': 'bookings:read',
  'bookings:approve': 'bookings:read',
  'bookings:cancel': 'bookings:read',
  'dispatch:write': 'bookings:read',
  'jobs:verify': 'jobs:work',
  'maintenance:expense': 'maintenance:work',
  'maintenance:verify': 'maintenance:work',
  'parts:request': 'parts:read',
  'stock:write': 'parts:request',
  'accounts:write': 'reports:read',
  'users:write': 'users:read',
  'users:permissions': 'users:write',
  'automation:retry': 'automation:read',
  'automation:manage': 'automation:retry',
};
const resources = [
  'farmers',
  'villages',
  'fields',
  'equipment',
  'rental-services',
];
const read = resources.map((r) => `${r}:read`);
const bookings = [
  'bookings:read',
  'bookings:write',
  'bookings:approve',
  'bookings:cancel',
];
/** What each role starts with. Per-person changes are stored on the user account. */
export const permissions = {
  Owner: ['*'],
  Manager: [
    ...read,
    ...resources.map((r) => `${r}:write`),
    ...bookings,
    'records:delete',
    'rates:write',
    'dispatch:write',
    'jobs:work',
    'jobs:verify',
    'maintenance:report',
    'maintenance:work',
    'maintenance:expense',
    'maintenance:verify',
    'parts:read',
    'parts:request',
    'stock:write',
    'billing:write',
    'reports:read',
    'users:read',
    'tasks:work',
    'tasks:assign',
    'automation:read',
    'automation:retry',
  ],
  Staff: [
    ...read,
    ...bookings,
    'farmers:write',
    'villages:write',
    'fields:write',
    'billing:write',
    'maintenance:report',
    'tasks:work',
  ],
  Operator: ['jobs:work', 'maintenance:report'],
  Mechanic: [
    'equipment:read',
    'maintenance:report',
    'maintenance:work',
    'maintenance:expense',
    'parts:read',
    'parts:request',
  ],
  // A customer. The farmer portal has its own session and its own rules.
  Farmer: [],
};
const holds = (list, permission) =>
  list.some((p) => p === '*' || p === permission);
/** Role defaults only. Use `allows` for a real account. */
export const can = (role, permission) =>
  holds(permissions[role] || [], permission);
/** Role defaults, plus what was granted to this person, less what was withdrawn. */
export function effective(user) {
  if (user.role === 'Owner') return ['*'];
  if (user.role === 'Farmer') return [];
  const set = new Set([
    ...(permissions[user.role] || []),
    ...(user.permissionGrants || []),
  ]);
  for (const p of [...set])
    for (let r = requires[p]; r; r = requires[r]) set.add(r);
  for (const p of user.permissionRevokes || []) set.delete(p);
  let removed;
  do {
    removed = [...set].filter((p) => requires[p] && !set.has(requires[p]));
    for (const p of removed) set.delete(p);
  } while (removed.length);
  return [...set];
}
export const allows = (user, permission) => holds(effective(user), permission);
