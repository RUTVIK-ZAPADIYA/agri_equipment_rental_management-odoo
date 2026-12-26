import { createPortal } from 'react-dom';
import { usePreferences } from '../../store/preferences';
import { date, money, number } from '../../utils/format';
import { outstanding } from '../../modules/views';
/** Rendered outside the app and shown only on paper (see styles/print.css). */
export function InvoicePrint({ invoice: i, farmer, service }) {
  const head = usePreferences((s) => s.letterhead);
  const line = (label, value) => (
    <tr>
      <td>{label}</td>
      <td className="right">{value}</td>
    </tr>
  );
  return createPortal(
    <div className="print-sheet">
      <header>
        <div>
          <h2>{head.name || 'AgriDesk'}</h2>
          <p>
            {[head.address, head.phone, head.taxId && `GSTIN ${head.taxId}`]
              .filter(Boolean)
              .join('\n')}
          </p>
        </div>
        <div className="right">
          <h1>Invoice</h1>
          <p>
            {i.number}
            {'\n'}
            {date(i.issuedAt)}
          </p>
        </div>
      </header>
      <div className="parties">
        <p>
          <strong>Billed to</strong>
          {'\n'}
          {[
            i.farmer?.name,
            farmer?.address,
            farmer?.village?.name,
            farmer?.phone,
          ]
            .filter(Boolean)
            .join('\n')}
        </p>
        <p className="right">
          <strong>Status</strong>
          {'\n'}
          {i.status}
        </p>
      </div>
      <table>
        <thead>
          <tr>
            <th>Service</th>
            <th className="right">Quantity</th>
            <th className="right">Rate</th>
            <th className="right">Amount</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>
              {[service || 'Equipment rental', i.booking?.number]
                .filter(Boolean)
                .join(' · ')}
            </td>
            <td className="right">
              {i.quantity == null
                ? '—'
                : `${number(i.quantity, 6)} ${i.unit?.toLowerCase() || ''}`}
            </td>
            <td className="right">
              {i.agreedRatePaise == null ? '—' : money(i.agreedRatePaise)}
            </td>
            <td className="right">{money(i.subtotalPaise)}</td>
          </tr>
        </tbody>
      </table>
      <table>
        <tbody>
          {line('Subtotal', money(i.subtotalPaise))}
          {i.discountPaise > 0 &&
            line('Discount', `− ${money(i.discountPaise)}`)}
          {i.chargesPaise > 0 &&
            line(
              i.chargesNote
                ? `Extra charges (${i.chargesNote})`
                : 'Extra charges',
              money(i.chargesPaise),
            )}
          {i.taxPaise > 0 && line('Tax', money(i.taxPaise))}
          {line('Invoice total', money(i.totalPaise))}
          {line('Received', money(i.paidPaise))}
          <tr className="total">
            <td>Balance due</td>
            <td className="right">{money(outstanding(i))}</td>
          </tr>
        </tbody>
      </table>
    </div>,
    document.body,
  );
}
