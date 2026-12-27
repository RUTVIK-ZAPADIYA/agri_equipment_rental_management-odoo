import {
  Banknote,
  Boxes,
  Briefcase,
  CalendarDays,
  ChartColumn,
  Clock,
  FileClock,
  HandCoins,
  LayoutDashboard,
  ListTodo,
  MapPin,
  Receipt,
  Route,
  Shield,
  Tags,
  Tractor,
  UserPlus,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
const item = (to, label, icon, permission) => ({ to, label, icon, permission });
// Closely related lists share one entry and open as tabs of the same page.
const farmers = {
  label: 'Farmers',
  icon: Users,
  tabs: [
    item('/farmers', 'Farmers', Users, 'farmers:read'),
    item('/villages', 'Villages', MapPin, 'villages:read'),
  ],
};
const equipment = {
  label: 'Equipment',
  icon: Tractor,
  tabs: [
    item('/equipment', 'Equipment', Tractor, 'equipment:read'),
    item('/rental-services', 'Rental services', Tags, 'rental-services:read'),
  ],
};
const team = {
  label: 'Team',
  icon: Shield,
  tabs: [
    item('/users', 'Team members', Shield, 'users:read'),
    item('/enroll', 'Enroll staff', UserPlus, 'users:write'),
    item('/audit', 'Audit trail', FileClock, 'audit:read'),
  ],
};
export const groups = [
  {
    id: 'work',
    label: 'Daily work',
    items: [
      item('/', 'Dashboard', LayoutDashboard, 'dashboard:read'),
      item('/tasks', 'Tasks & inquiries', ListTodo, 'tasks:work'),
      item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
      item('/dispatch', 'Dispatch & operators', Route, 'dispatch:write'),
      farmers,
    ],
  },
  {
    id: 'fleet',
    label: 'Fleet',
    items: [
      equipment,
      item('/maintenance', 'Maintenance', Wrench, 'maintenance:work'),
      item('/inventory', 'Inventory & fuel', Boxes, 'stock:write'),
      item('/tools', 'Tools & deposits', Briefcase, 'billing:write'),
    ],
  },
  {
    id: 'office',
    label: 'Office',
    items: [
      item('/billing', 'Billing & payments', Receipt, 'billing:write'),
      item('/accounts', 'Accounts & expenses', Wallet, 'accounts:write'),
      item('/reports', 'Reports', ChartColumn, 'reports:read'),
      team,
    ],
  },
];
const manager = [
  {
    ...groups[0],
    items: [
      item('/dashboard', 'Dashboard', LayoutDashboard),
      ...groups[0].items.slice(1),
    ],
  },
  ...groups.slice(1),
];
// Short lists for people who work through one queue at a time.
const flat = (label, items) => [{ id: 'work', label, items }];
const staff = flat('Workspace', [
  item('/dashboard', 'My day', LayoutDashboard),
  item('/tasks', 'Tasks', ListTodo, 'tasks:work'),
  item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
  farmers,
  item('/billing?status=open', 'Collect payment', HandCoins, 'billing:write'),
]);
const mechanic = flat('Workshop', [
  item('/dashboard', 'Workshop', LayoutDashboard),
  item('/maintenance', 'Repairs & history', Wrench, 'maintenance:work'),
  equipment,
  item('/parts', 'Spare parts', Boxes, 'parts:read'),
  item('/engine-hours', 'Engine hours', Clock, 'maintenance:work'),
]);
const byRole = {
  Owner: groups,
  Manager: manager,
  Staff: staff,
  Mechanic: mechanic,
};
const pathOf = (to) => to.split('?')[0];
/** The pages behind an entry: its tabs, or the entry itself. */
export const pagesOf = (entry) => entry.tabs || [entry];
/** One portal's navigation, plus whatever else the Owner opened up for this person. */
export function navigationFor(role, can) {
  const own = allowedGroups(can, byRole[role]);
  const known = new Set(
    (byRole[role] || []).flatMap((g) =>
      g.items.flatMap(pagesOf).map((i) => pathOf(i.to)),
    ),
  );
  const extra = allowedGroups(can)
    .flatMap((g) => g.items)
    .filter((i) => i.to !== '/' && !known.has(i.to));
  return extra.length
    ? [...own, { id: 'more', label: 'More', items: extra }]
    : own;
}
/** Leaves out what this person may not open. An entry with tabs opens the first one left. */
export const allowedGroups = (can, list = groups) =>
  list
    .map((g) => ({
      ...g,
      items: g.items
        .map((entry) => {
          const pages = pagesOf(entry).filter(
            (i) => !i.permission || can(i.permission),
          );
          if (!pages.length) return null;
          if (!entry.tabs) return entry;
          // A single page left needs no tabs and goes by its own name.
          return pages.length > 1
            ? { ...entry, to: pages[0].to, tabs: pages }
            : pages[0];
        })
        .filter(Boolean),
    }))
    .filter((g) => g.items.length);
/** The navigation entry and page for an address; the most specific match wins. */
export function currentItem(
  { pathname, search },
  list = allowedGroups(() => true),
) {
  const params = new URLSearchParams(search);
  let best = null;
  let bestScore = -1;
  for (const group of list)
    for (const entry of group.items)
      for (const page of pagesOf(entry)) {
        const [path, query] = page.to.split('?');
        if (
          path === '/'
            ? pathname !== '/'
            : pathname !== path && !pathname.startsWith(path + '/')
        )
          continue;
        const wanted = Array.from(new URLSearchParams(query));
        if (!wanted.every(([k, v]) => params.get(k) === v)) continue;
        // A longer address first, then more matching filters.
        const score = path.length * 10 + wanted.length;
        if (score > bestScore) {
          best = { ...entry, group, page };
          bestScore = score;
        }
      }
  return best;
}
// Only things that can be created; pages are one click away in the menu.
export const quickActions = [
  {
    label: 'Add farmer',
    to: '/farmers?new=1',
    icon: Users,
    permission: 'farmers:write',
  },
  {
    label: 'New rental request',
    to: '/bookings?new=1',
    icon: CalendarDays,
    permission: 'bookings:write',
  },
  {
    label: 'Register an inquiry or task',
    to: '/tasks?action=task',
    icon: ListTodo,
    permission: 'tasks:work',
  },
  {
    label: 'Add equipment',
    to: '/equipment?new=1',
    icon: Tractor,
    permission: 'equipment:write',
  },
  {
    label: 'Record an expense',
    to: '/accounts?tab=expenses&action=expense',
    icon: Banknote,
    permission: 'accounts:write',
  },
];
