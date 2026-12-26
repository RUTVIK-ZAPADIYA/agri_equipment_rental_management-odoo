/** Each role works under its own address. The API, not this list, decides what is allowed. */
export const portals = {
  Owner: { base: '/owner', title: 'Rental Management' },
  Manager: { base: '/manager', title: 'Manager Portal' },
  Staff: { base: '/staff', title: 'Staff Portal' },
  Operator: { base: '/operator', title: 'Operator Portal' },
  Mechanic: { base: '/mechanic', title: 'Mechanic Portal' },
};
const within = (path, base) => path === base || path.startsWith(base + '/');
/**
 * Decides what an address means for a signed-in role: open it, refuse another
 * role's portal, or move an address from before portals existed into this one.
 */
export function resolve(role, { pathname, search = '', hash = '' }) {
  const { base } = portals[role];
  if (within(pathname, base)) return { open: true };
  if (Object.values(portals).some((p) => within(pathname, p.base)))
    return { forbidden: true };
  const rest = ['/', '/login'].includes(pathname) ? '/' : pathname;
  return { open: true, redirect: base + rest + search + hash };
}
