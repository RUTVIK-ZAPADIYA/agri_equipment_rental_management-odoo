import { useApi } from '../../hooks/useApi';
import { useAuth } from '../../store/auth';
import { ErrorState } from '../../components/common';
import { money, plural } from '../../utils/format';
const Strip = ({ items }) => (
  <dl className="figure-strip">
    {items.filter(Boolean).map(([label, value, note]) => (
      <div key={label}>
        <dt>{label}</dt>
        <dd>{value ?? '…'}</dd>
        {note && <small>{note}</small>}
      </div>
    ))}
  </dl>
);
const amount = (value) => (value === undefined ? undefined : money(value));
/** All-time totals for a module, from the figures the API already calculates. */
export function Summary({ area, revision }) {
  const can = useAuth((s) => s.can);
  const accounts = can('accounts:write');
  const uses = ['accounts', 'billing', 'tools', 'inventory'].includes(area);
  const summary = useApi(
    uses && accounts ? '/operations/summary' : null,
    {},
    { revision },
  );
  const dashboard = useApi(
    area === 'billing' && can('dashboard:read') ? '/dashboard' : null,
    {},
    { revision },
  );
  const s = summary.data || {};
  const stats = dashboard.data?.stats || {};
  if (summary.error)
    return <ErrorState message={summary.error} retry={summary.reload} />;
  if (area === 'accounts')
    return (
      <Strip
        items={[
          [
            'Payments received',
            amount(s.receiptsPaise),
            s.cashPaise !== undefined &&
              [
                `Cash ${money(s.cashPaise)}`,
                `UPI ${money(s.upiPaise)}`,
                s.onlinePaise > 0 && `Online ${money(s.onlinePaise)}`,
              ]
                .filter(Boolean)
                .join(' · '),
          ],
          ['Total expenses', amount(s.expensesPaise), 'All time'],
          ['Diesel', amount(s.fuelPaise)],
          ['Repairs', amount(s.repairPaise)],
          ['Stock purchases', amount(s.stockPurchasesPaise)],
          ['Wages, EMI and other', amount(s.otherExpensesPaise)],
          ['Subsidies', amount(s.subsidyPaise)],
        ]}
      />
    );
  if (area === 'billing')
    return (
      <Strip
        items={[
          accounts && [
            'Invoiced',
            amount(s.invoicedPaise),
            'All issued invoices',
          ],
          ['Payments received', amount(stats.revenuePaise), 'All time'],
          [
            'Outstanding',
            amount(stats.pendingPaymentsPaise),
            stats.pendingInvoiceCount !== undefined &&
              plural(stats.pendingInvoiceCount, 'open invoice'),
          ],
          accounts && ['Received in cash', amount(s.cashPaise)],
          accounts && ['Received by UPI', amount(s.upiPaise)],
          accounts && ['Received online', amount(s.onlinePaise)],
        ]}
      />
    );
  if (area === 'tools' && accounts)
    return (
      <Strip
        items={[
          ['Deposits held', amount(s.heldPaise)],
          ['Tools out', s.toolsOut],
          ['Overdue', s.toolsLate],
        ]}
      />
    );
  if (area === 'inventory' && accounts)
    return (
      <Strip
        items={[
          ['Diesel expense', amount(s.fuelPaise), 'All time'],
          ['Parts purchased', amount(s.stockPurchasesPaise), 'All time'],
        ]}
      />
    );
  return null;
}
