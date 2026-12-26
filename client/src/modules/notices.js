import {
  Bell,
  Boxes,
  CalendarDays,
  ClipboardList,
  HandCoins,
  ListTodo,
  PackageOpen,
  Wrench,
} from 'lucide-react';
// Notifications carry no category, so it is read from the titles the server writes.
const kinds = [
  {
    id: 'tasks',
    label: 'Tasks',
    match: /task|inquiry|collection|follow-up$/i,
    icon: ListTodo,
    to: '/tasks',
  },
  {
    id: 'partRequests',
    label: 'Spare parts',
    match: /spare part/i,
    icon: PackageOpen,
    to: '/parts?tab=partRequests',
  },
  {
    id: 'jobs',
    label: 'Jobs',
    match: /job|operator/i,
    icon: ClipboardList,
    to: '/jobs',
  },
  {
    id: 'payments',
    label: 'Payments',
    match: /payment|invoice/i,
    icon: HandCoins,
    to: '/billing?status=open',
  },
  {
    id: 'inventory',
    label: 'Inventory',
    match: /reorder|stock/i,
    icon: Boxes,
    to: '/inventory?tab=lowStock',
  },
  {
    id: 'maintenance',
    label: 'Maintenance',
    match: /service|repair|breakdown|mechanic/i,
    icon: Wrench,
    to: '/maintenance',
  },
  {
    id: 'bookings',
    label: 'Bookings',
    match: /booking|request/i,
    icon: CalendarDays,
    to: '/bookings',
  },
];
// Messages from automation say what they are.
const byEvent = [
  [/^(request|booking)\./, 'bookings'],
  [/^(duty|manager\.(delayed|completed|verify|operator))/, 'jobs'],
  [/^(repair|service)\.|^manager\.breakdown/, 'maintenance'],
  [/^parts\./, 'inventory'],
  [/^task\./, 'tasks'],
  [/payment/, 'payments'],
];
const other = { id: 'general', label: 'General', icon: Bell, to: null };
export const noticeKinds = [...kinds, other];
export const kindOf = (notice) => {
  const id = byEvent.find(([match]) => match.test(notice.event))?.[1];
  return (
    kinds.find((k) => (id ? k.id === id : k.match.test(notice.title))) || other
  );
};
