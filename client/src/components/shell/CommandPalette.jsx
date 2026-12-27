import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as D from '@radix-ui/react-dialog';
import {
  CalendarDays,
  CornerDownLeft,
  HandCoins,
  Plus,
  Receipt,
  Search,
  Sprout,
  Tags,
  Tractor,
  Users,
  MapPin,
} from 'lucide-react';
import { navigationFor, pagesOf, quickActions } from '../../navigation/nav';
import { useAsync, useCollection } from '../../hooks/useApi';
import { useDebounced } from '../../hooks/useDebounced';
import { useAuth } from '../../store/auth';
import { api } from '../../services/api';
import { date, money } from '../../utils/format';
import { ExitGhost } from '../ui/ExitGhost';
const sources = [
  {
    title: 'Farmers',
    path: '/farmers',
    permission: 'farmers:read',
    icon: Users,
    map: (r) => [r.name, [r.phone, r.village?.name], `/farmers/${r._id}`],
  },
  {
    title: 'Villages',
    path: '/villages',
    permission: 'villages:read',
    icon: MapPin,
    map: (r) => [r.name, [r.district], `/villages/${r._id}`],
  },
  {
    title: 'Fields',
    path: '/fields',
    permission: 'fields:read',
    icon: Sprout,
    map: (r) => [
      r.identifier,
      [r.farmer?.name, r.village?.name],
      `/farmers/${r.farmer?._id}?tab=fields`,
    ],
  },
  {
    title: 'Equipment',
    path: '/equipment',
    permission: 'equipment:read',
    icon: Tractor,
    map: (r) => [r.name, [r.code, r.status], `/equipment/${r._id}`],
  },
  {
    title: 'Rental services',
    path: '/rental-services',
    permission: 'rental-services:read',
    icon: Tags,
    map: (r) => [
      r.name,
      [`${money(r.currentRatePaise)} / ${r.unit}`],
      `/rental-services/${r._id}`,
    ],
  },
  {
    title: 'Invoices',
    path: '/operations/invoices',
    permission: 'billing:write',
    icon: Receipt,
    map: (r) => [
      r.number,
      [r.farmer?.name, r.status],
      `/billing?open=${r._id}&find=${encodeURIComponent(r.number)}`,
    ],
  },
];
const matches = (needle, ...values) =>
  values.some((v) =>
    String(v ?? '')
      .toLowerCase()
      .includes(needle),
  );
export function CommandPalette({ onClose }) {
  const navigate = useNavigate();
  const can = useAuth((s) => s.can);
  const role = useAuth((s) => s.user.role);
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const query = useDebounced(typed.trim(), 220);
  const searching = query.length >= 2;
  const mine = sources.filter((s) => can(s.permission));
  const found = useAsync(
    searching ? 'search:' + query : null,
    (signal) =>
      Promise.all(
        mine.map((s) =>
          api
            .get(s.path, { params: { search: query, limit: 5 }, signal })
            .then(({ data }) => ({
              title: s.title,
              icon: s.icon,
              items: data.data.items.map((r) => {
                const [label, detail, to] = s.map(r);
                return {
                  id: r._id,
                  label,
                  detail: detail.filter(Boolean).join(' · '),
                  to,
                };
              }),
            })),
        ),
      ),
    { keep: true },
  );
  // Bookings and payments have no search on the API, so recent records are matched here.
  const bookings = useCollection(
    searching && can('bookings:read') ? '/bookings' : null,
    {},
    { max: 500 },
  );
  const payments = useCollection(
    searching && can('billing:write') ? '/operations/payments' : null,
    {},
    { max: 500 },
  );
  const results = useMemo(() => {
    const needle = typed.trim().toLowerCase();
    const pages = navigationFor(role, can)
      .flatMap((g) =>
        g.items.flatMap(pagesOf).map((i) => ({
          id: i.to,
          label: i.label,
          detail: g.label,
          to: i.to,
          icon: i.icon,
        })),
      )
      .filter((i) => !needle || matches(needle, i.label));
    const actions = quickActions
      .filter((a) => can(a.permission) && (!needle || matches(needle, a.label)))
      .map((a) => ({ id: a.to, label: a.label, to: a.to, icon: Plus }));
    const lists = [
      { title: 'Create', items: actions },
      { title: 'Go to', items: needle ? pages.slice(0, 6) : pages.slice(0, 8) },
    ];
    if (searching) {
      lists.unshift(
        ...(found.data || []),
        {
          title: 'Bookings',
          icon: CalendarDays,
          items: (bookings.data?.items || [])
            .filter((b) =>
              matches(
                needle,
                b.number,
                b.farmer?.name,
                b.service?.name,
                b.groupReference,
              ),
            )
            .slice(0, 5)
            .map((b) => ({
              id: b._id,
              label: b.number,
              detail: [b.farmer?.name, b.service?.name, b.status]
                .filter(Boolean)
                .join(' · '),
              to: `/bookings?find=${encodeURIComponent(b.number)}&open=${b._id}`,
            })),
        },
        {
          title: 'Payments',
          icon: HandCoins,
          items: (payments.data?.items || [])
            .filter((p) =>
              matches(needle, p.reference, p.farmer?.name, p.invoice?.number),
            )
            .slice(0, 5)
            .map((p) => ({
              id: p._id,
              label: `${money(p.amountPaise)} · ${p.farmer?.name || 'Unknown farmer'}`,
              detail: [p.invoice?.number, p.method, date(p.paidAt)]
                .filter(Boolean)
                .join(' · '),
              to: `/billing?tab=payments&open=${p._id}&find=${encodeURIComponent(p.invoice?.number || p.reference || '')}`,
            })),
        },
      );
    }
    let position = 0;
    return lists
      .filter((l) => l.items.length)
      .map((l) => ({
        ...l,
        items: l.items.map((i) => ({
          ...i,
          icon: i.icon || l.icon,
          position: position++,
        })),
      }));
  }, [typed, can, role, searching, found.data, bookings.data, payments.data]);
  const flat = results.flatMap((r) => r.items);
  const go = (item) => {
    onClose();
    navigate(item.to);
  };
  function key(event) {
    if (event.key === 'Enter' && flat[active]) go(flat[active]);
    const by = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!by || !flat.length) return;
    event.preventDefault();
    const next = (active + by + flat.length) % flat.length;
    setActive(next);
    document
      .getElementById('cmd-' + next)
      ?.scrollIntoView({ block: 'nearest' });
  }
  const busy = searching && (found.loading || typed.trim() !== query);
  return (
    <D.Root open onOpenChange={(open) => !open && onClose()}>
      <D.Portal>
        <D.Overlay className="overlay sheet-overlay">
          <ExitGhost />
        </D.Overlay>
        <D.Content className="command" aria-describedby={undefined}>
          <ExitGhost to="shrink" />
          <D.Title className="sr-only">Search AgriDesk</D.Title>
          <div className="command-input">
            <Search size={18} />
            <input
              autoFocus
              role="combobox"
              aria-expanded="true"
              aria-controls="cmd-list"
              aria-activedescendant={flat[active] ? 'cmd-' + active : undefined}
              aria-label="Search records and pages"
              placeholder="Search farmers, equipment, bookings, invoices…"
              value={typed}
              onKeyDown={key}
              onChange={(e) => {
                setTyped(e.target.value);
                setActive(0);
              }}
            />
            <kbd>Esc</kbd>
          </div>
          <div
            className="command-list"
            id="cmd-list"
            role="listbox"
            aria-label="Results"
            aria-busy={busy}
          >
            {results.map((group) => (
              <div key={group.title} role="group" aria-label={group.title}>
                <h3>{group.title}</h3>
                {group.items.map((item) => (
                  <div
                    key={item.id}
                    id={'cmd-' + item.position}
                    role="option"
                    aria-selected={item.position === active}
                    onPointerMove={() => setActive(item.position)}
                    onClick={() => go(item)}
                  >
                    <item.icon size={16} />
                    <span>{item.label}</span>
                    {item.detail && <small>{item.detail}</small>}
                    <CornerDownLeft size={14} />
                  </div>
                ))}
              </div>
            ))}
            {!flat.length && !busy && (
              <p className="command-note">Nothing matches “{typed}”.</p>
            )}
            {busy && <p className="command-note">Searching…</p>}
            {found.error && (
              <p className="command-note" role="alert">
                {found.error}
              </p>
            )}
          </div>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
