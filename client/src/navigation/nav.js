import {
  Banknote,
  Bell,
  Boxes,
  Briefcase,
  CalendarDays,
  ChartColumn,
  ChartPie,
  ClipboardList,
  Clock,
  FileClock,
  Fuel,
  Gauge,
  HandCoins,
  HardHat,
  Inbox,
  LayoutDashboard,
  ListTodo,
  MapPin,
  Receipt,
  Route,
  Settings,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Tags,
  Tractor,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
const item = (to, label, icon, permission) => ({ to, label, icon, permission });
// One entry per page; views of a page are tabs or filters on it.
const dispatchLabel = 'Dispatch & operators';
export const groups = [
  {
    id: 'workspace',
    label: 'Workspace',
    icon: LayoutDashboard,
    items: [
      item('/', 'Dashboard', LayoutDashboard, 'dashboard:read'),
      item('/tasks', 'Tasks & inquiries', ListTodo, 'tasks:work'),
    ],
  },
  {
    id: 'operations',
    label: 'Rentals',
    icon: CalendarDays,
    items: [
      item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
      item('/dispatch', dispatchLabel, Route, 'dispatch:write'),
    ],
  },
  {
    id: 'customers',
    label: 'Customers',
    icon: Users,
    items: [
      item('/farmers', 'Farmers', Users, 'farmers:read'),
      item('/villages', 'Villages', MapPin, 'villages:read'),
    ],
  },
  {
    id: 'fleet',
    label: 'Fleet and workshop',
    icon: Tractor,
    items: [
      item('/equipment', 'Equipment', Tractor, 'equipment:read'),
      item('/rental-services', 'Rental services', Tags, 'rental-services:read'),
      item('/maintenance', 'Maintenance', Wrench, 'maintenance:work'),
      item('/inventory', 'Inventory & fuel', Boxes, 'stock:write'),
      item('/tools', 'Tools & deposits', Briefcase, 'billing:write'),
    ],
  },
  {
    id: 'financials',
    label: 'Money',
    icon: Wallet,
    items: [
      item('/billing', 'Billing & payments', Receipt, 'billing:write'),
      item('/accounts', 'Accounts & expenses', Wallet, 'accounts:write'),
      item('/reports', 'Reports', ChartColumn, 'reports:read'),
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Settings,
    items: [
      item('/users', 'Team members', Shield, 'users:read'),
      item('/audit', 'Audit trail', FileClock, 'audit:read'),
      item('/settings', 'Settings', Settings),
    ],
  },
];
const manager = [
  {
    ...groups[0],
    items: [
      item('/dashboard', 'Dashboard', LayoutDashboard),
      groups[0].items[1],
    ],
  },
  ...groups.slice(1),
];
// Short lists for people who work through one queue at a time.
const flat = (label, items) => [
  { id: 'work', label, icon: LayoutDashboard, items },
];
const staff = flat('Workspace', [
  item('/dashboard', 'My day', LayoutDashboard),
  item('/tasks', 'Tasks', ListTodo, 'tasks:work'),
  item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
  item('/farmers', 'Farmers', Users, 'farmers:read'),
  item('/billing?status=open', 'Collect payment', HandCoins, 'billing:write'),
]);
const mechanic = flat('Workshop', [
  item('/dashboard', 'Workshop', LayoutDashboard),
  item('/maintenance', 'Repairs & history', Wrench, 'maintenance:work'),
  item('/equipment', 'Equipment', Tractor, 'equipment:read'),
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
/** One portal's navigation, plus whatever else the Owner opened up for this person. */
export function navigationFor(role, can) {
  const own = allowedGroups(can, byRole[role]);
  const known = new Set(
    (byRole[role] || []).flatMap((g) => g.items.map((i) => pathOf(i.to))),
  );
  const extra = groups
    .flatMap((g) => g.items)
    .filter(
      (i) =>
        i.permission &&
        i.to !== '/' &&
        can(i.permission) &&
        !i.to.includes('?') &&
        !known.has(i.to),
    );
  return extra.length
    ? [...own, { id: 'more', label: 'More', icon: Boxes, items: extra }]
    : own;
}
export const allowedGroups = (can, list = groups) =>
  list
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.permission || can(i.permission)),
    }))
    .filter((g) => g.items.length);
/** The navigation item for an address; the most specific match wins. */
export function currentItem({ pathname, search }, list = groups) {
  const params = new URLSearchParams(search);
  let best = null;
  let bestScore = -1;
  for (const group of list)
    for (const entry of group.items) {
      const [path, query] = entry.to.split('?');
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
        best = { ...entry, group };
        bestScore = score;
      }
    }
  return best;
}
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
    label: 'Allocate a machine',
    to: '/dispatch',
    icon: ClipboardList,
    permission: 'dispatch:write',
  },
  {
    label: 'Record a payment',
    to: '/billing?status=open',
    icon: HandCoins,
    permission: 'billing:write',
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
