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
    ...resources.map((r) => `${r}:write`),
    'rates:write',
    'dashboard:read',
    'users:read',
  ],
  Staff: [
    ...read,
    'farmers:write',
    'villages:write',
    'fields:write',
    'dashboard:read',
  ],
  Operator: [
    'farmers:read',
    'villages:read',
    'fields:read',
    'equipment:read',
    'rental-services:read',
  ],
  Mechanic: ['equipment:read', 'villages:read'],
};
export const can = (role, permission) =>
  permissions[role]?.some((p) => p === '*' || p === permission);
