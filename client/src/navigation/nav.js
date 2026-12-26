import {
  Banknote,
  Bell,
  Boxes,
  Briefcase,
  CalendarDays,
  ChartColumn,
  ChartPie,
  ClipboardList,
  Fuel,
  Gauge,
  HandCoins,
  HardHat,
  Inbox,
  LayoutDashboard,
  MapPin,
  Receipt,
  Route,
  Settings,
  Shield,
  ShieldCheck,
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
      item('/bookings?view=requests', 'Rental requests', Inbox, 'farmers:read'),
      item('/bookings', 'Bookings', CalendarDays, 'farmers:read'),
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
      item('/reports', 'Reports', ChartColumn, 'accounts:write'),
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
      item('/notifications', 'Notifications', Bell),
      item('/settings', 'Settings', Settings),
    ],
  },
];
export const allowedGroups = (can) =>
  groups
    .map((g) => ({
      ...g,
      items: g.items.filter((i) => !i.permission || can(i.permission)),
    }))
    .filter((g) => g.items.length);
/** The navigation item for an address; the most specific match wins. */
export function currentItem({ pathname, search }) {
  const params = new URLSearchParams(search);
  let best = null;
  let bestScore = -1;
  for (const group of groups)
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
      if (wanted.length > bestScore) {
        best = { ...entry, group };
        bestScore = wanted.length;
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
    permission: 'farmers:write',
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
