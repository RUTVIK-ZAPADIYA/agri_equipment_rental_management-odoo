import {
  Bell,
  Boxes,
  CalendarDays,
  ClipboardList,
  HandCoins,
  Wrench,
} from 'lucide-react';
// Notifications carry no category, so it is read from the titles the server writes.
const kinds = [
  {
    id: 'jobs',
    label: 'Jobs',
    match: /job/i,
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
    match: /service|repair|breakdown/i,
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
const other = { id: 'general', label: 'General', icon: Bell, to: null };
export const noticeKinds = [...kinds, other];
export const kindOf = (notice) =>
  kinds.find((k) => k.match.test(notice.title)) || other;
