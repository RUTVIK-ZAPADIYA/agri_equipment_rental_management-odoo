import {
  Banknote,
  Bell,
  Bot,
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
  Sprout,
  Tags,
  Tractor,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
const item = (to, label, icon, permission) => ({ to, label, icon, permission });
// Views of one module share its route and differ only by query, so no page is duplicated.
export const groups = [
  {
    id: 'workspace',
    label: 'Workspace',
    icon: LayoutDashboard,
    items: [
      item('/', 'Overview', LayoutDashboard, 'dashboard:read'),
      item('/operations', 'Operations dashboard', Gauge),
      item('/tasks', 'Tasks & inquiries', ListTodo, 'tasks:work'),
    ],
  },
  {
    id: 'master',
    label: 'Master data',
    icon: Users,
    items: [
      item('/farmers', 'Farmers', Users, 'farmers:read'),
      item('/villages', 'Villages', MapPin, 'villages:read'),
      item('/fields', 'Fields', Sprout, 'fields:read'),
      item('/equipment', 'Equipment', Tractor, 'equipment:read'),
      item('/rental-services', 'Rental services', Tags, 'rental-services:read'),
    ],
  },
  {
    id: 'operations',
    label: 'Operations',
    icon: CalendarDays,
    items: [
      item(
        '/bookings?view=requests',
        'Rental requests',
        Inbox,
        'bookings:read',
      ),
      item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
      item('/automation', 'Automation', Bot, 'bookings:read'),
      item('/dispatch', 'Dispatch & scheduling', Route, 'dispatch:write'),
      item('/jobs', 'Field jobs', ClipboardList, 'jobs:work'),
      item(
        '/dispatch?tab=employees',
        'Operator management',
        HardHat,
        'dispatch:write',
      ),
    ],
  },
  {
    id: 'financials',
    label: 'Financials',
    icon: Wallet,
    items: [
      item('/billing', 'Billing & invoices', Receipt, 'billing:write'),
      item(
        '/billing?tab=payments',
        'Payments & collections',
        HandCoins,
        'billing:write',
      ),
      item('/accounts', 'Accounts & payroll', Wallet, 'accounts:write'),
      item('/accounts?tab=expenses', 'Expenses', Banknote, 'accounts:write'),
    ],
  },
  {
    id: 'assets',
    label: 'Asset management',
    icon: Wrench,
    items: [
      item('/maintenance', 'Maintenance', Wrench, 'maintenance:work'),
      item('/inventory?tab=fuelLog', 'Fuel management', Fuel, 'stock:write'),
      item('/inventory', 'Inventory', Boxes, 'stock:write'),
      item('/tools', 'Tools & deposits', Briefcase, 'billing:write'),
    ],
  },
  {
    id: 'analytics',
    label: 'Analytics',
    icon: ChartColumn,
    items: [
      item('/reports', 'Reports', ChartColumn, 'reports:read'),
      item('/analytics', 'Business analytics', ChartPie, 'accounts:write'),
    ],
  },
  {
    id: 'administration',
    label: 'Administration',
    icon: Settings,
    items: [
      item('/users', 'Team members', Shield, 'users:read'),
      item('/roles', 'Roles & permissions', ShieldCheck, 'users:read'),
      item(
        '/automation/settings',
        'Automation rules',
        SlidersHorizontal,
        'automation:manage',
      ),
      item('/audit', 'Audit trail', FileClock, 'audit:read'),
      item('/notifications', 'Notifications', Bell),
      item('/settings', 'Settings', Settings),
    ],
  },
];
const manager = [
  {
    id: 'overview',
    label: 'Overview',
    icon: LayoutDashboard,
    items: [
      item('/dashboard', 'Dashboard', LayoutDashboard),
      item('/tasks', 'Tasks & inquiries', ListTodo, 'tasks:work'),
    ],
  },
  {
    id: 'rentals',
    label: 'Rentals',
    icon: CalendarDays,
    items: [
      item(
        '/bookings?view=requests',
        'Rental requests',
        Inbox,
        'bookings:read',
      ),
      item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
      item('/automation', 'Automation', Bot, 'bookings:read'),
      item('/dispatch', 'Dispatch & scheduling', Route, 'dispatch:write'),
      item('/dispatch?tab=employees', 'Operators', HardHat, 'dispatch:write'),
      item('/jobs', 'Job monitoring', ClipboardList, 'jobs:work'),
    ],
  },
  {
    id: 'customers',
    label: 'Customers and land',
    icon: Users,
    items: [
      item('/farmers', 'Farmers', Users, 'farmers:read'),
      item('/villages', 'Villages', MapPin, 'villages:read'),
      item('/fields', 'Fields', Sprout, 'fields:read'),
    ],
  },
  {
    id: 'fleet',
    label: 'Fleet and workshop',
    icon: Tractor,
    items: [
      item('/equipment', 'Equipment', Tractor, 'equipment:read'),
      item('/maintenance', 'Maintenance', Wrench, 'maintenance:work'),
      item('/inventory', 'Fuel & inventory', Boxes, 'stock:write'),
      item('/rental-services', 'Rental services', Tags, 'rental-services:read'),
    ],
  },
  {
    id: 'collections',
    label: 'Collections and reports',
    icon: Receipt,
    items: [
      item('/billing', 'Billing & payments', Receipt, 'billing:write'),
      item('/tools', 'Tools & deposits', Briefcase, 'billing:write'),
      item('/reports', 'Operational reports', ChartColumn, 'reports:read'),
    ],
  },
  {
    id: 'team',
    label: 'Team',
    icon: Shield,
    items: [
      item('/users', 'Team members', Shield, 'users:read'),
      item('/notifications', 'Notifications', Bell),
      item('/settings', 'Settings', Settings),
    ],
  },
];
// Short lists for people who work through one queue at a time.
const flat = (label, items) => [
  { id: 'work', label, icon: LayoutDashboard, items },
];
const staff = flat('Workspace', [
  item('/dashboard', 'My day', LayoutDashboard),
  item('/tasks', 'Tasks', ListTodo, 'tasks:work'),
  item('/bookings?view=requests', 'Requests', Inbox, 'bookings:read'),
  item('/automation', 'Waiting queue', Bot, 'bookings:read'),
  item('/bookings', 'Bookings', CalendarDays, 'bookings:read'),
  item('/farmers', 'Farmers', Users, 'farmers:read'),
  item('/fields', 'Fields', Sprout, 'fields:read'),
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
    label: 'Allocate a field job',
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
