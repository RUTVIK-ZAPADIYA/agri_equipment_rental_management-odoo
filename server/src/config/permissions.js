export const roles = ['Owner', 'Manager', 'Staff', 'Operator', 'Mechanic'];
const resources = [
  'farmers',
  'villages',
  'fields',
  'equipment',
  'rental-services',
];
const read = resources.map((r) => `${r}:read`);
export const permissions = {
  Owner: ['*'],
  Manager: [
    ...read,
    'accounts:write',
    'dispatch:write',
    'maintenance:work',
    'stock:write',
    'jobs:work',
    'billing:write',
    ...resources.map((r) => `${r}:write`),
    'rates:write',
    'dashboard:read',
    'users:read',
  ],
  Staff: [
    'billing:write',
    ...read,
    'farmers:write',
    'villages:write',
    'fields:write',
    'dashboard:read',
  ],
  Operator: [
    'jobs:work',
    'farmers:read',
    'villages:read',
    'fields:read',
    'equipment:read',
    'rental-services:read',
  ],
  Mechanic: ['maintenance:work', 'equipment:read', 'villages:read'],
};
export const can = (role, permission) =>
  permissions[role]?.some((p) => p === '*' || p === permission);
