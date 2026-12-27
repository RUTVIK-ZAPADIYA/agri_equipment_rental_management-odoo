import { useEffect, useState } from 'react';
import { ArrowLeft, Download, IndianRupee } from 'lucide-react';
import { api } from '../services/api';
import { save } from '../services/download';
import { Button } from '../components/ui/button';
import { Badge, Details, Loading } from '../components/common';
import { date, errorMessage, money, plural } from '../utils/format';
const checkout = 'https://checkout.razorpay.com/v1/checkout.js';
/** Loaded only when someone pays, so the bill itself opens without it. */
const loadCheckout = () =>
  window.Razorpay
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = checkout;
        script.onload = resolve;
        script.onerror = () => {
          script.remove();
          reject(new Error('blocked'));
        };
        document.head.append(script);
      });
/** Opens Razorpay's window. Resolves with its report, or null when it was closed. */
const collect = (order) =>
  new Promise((resolve) =>
    new window.Razorpay({
      key: order.key,
      order_id: order.order,
      amount: order.amountPaise,
      currency: 'INR',
      name: order.business,
      description: order.description,
      prefill: order.customer,
      theme: { color: '#174b35' },
      handler: (r) =>
        resolve({
          order: r.razorpay_order_id,
          payment: r.razorpay_payment_id,
          signature: r.razorpay_signature,
        }),
      modal: { ondismiss: () => resolve(null) },
    }).open(),
  );
/** What a farmer sees behind the private link in the bill email. */
export function BillPage() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [bill, setBill] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [paid, setPaid] = useState(false);
  useEffect(() => {
    api
      .post('/public/bills/view', { token })
      .then((r) => setBill(r.data.data))
      .catch((e) => setError(errorMessage(e)));
  }, [token]);
  async function run(name, work) {
    setBusy(name);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e.shown || errorMessage(e));
    } finally {
      setBusy('');
    }
  }
  const pay = () =>
    run('pay', async () => {
      const { data } = await api.post('/public/bills/pay', { token });
      try {
        await loadCheckout();
      } catch {
        throw Object.assign(new Error(), {
          shown:
            'The payment window could not be opened. Check your connection and try again.',
        });
      }
      const report = await collect(data.data);
      if (!report) return;
      try {
        const done = await api.post('/public/bills/paid', { token, ...report });
        setBill(done.data.data);
        setPaid(true);
      } catch {
        // The money may have left the account, so never suggest paying again.
        throw Object.assign(new Error(), {
          shown:
            'Your payment is being checked. Do not pay again. Open this page in a few minutes to see it, or call the office.',
        });
      }
    });
  const file = () =>
    run('file', async () => {
      const { data } = await api.post(
        '/public/bills/pdf',
        { token },
        { responseType: 'blob' },
      );
      save(data, bill.number + '.pdf');
    });
  const due = bill?.balancePaise > 0;
  return (
    <main className="page-content farmer-review">
      {sessionStorage.getItem('farmer-portal') && (
        <a className="bill-back" href="/farmer/bills">
          <ArrowLeft size={18} />
          Back to my bills · मेरे बिल
        </a>
      )}
      <section className="panel bill">
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        {!bill && !error && <Loading rows={4} />}
        {bill && (
          <>
            <header>
              <div>
                <h1>{bill.business.name}</h1>
                <p>
                  Invoice {bill.number} · {date(bill.issuedAt)}
                </p>
              </div>
              <Badge>{bill.status}</Badge>
            </header>
            {paid && (
              <p className="bill-paid" role="status">
                Payment received. Thank you, {bill.farmer}.
              </p>
            )}
            <div className="bill-due">
              <span>{due ? 'To pay' : 'Paid in full'}</span>
              <strong>
                {money(due ? bill.balancePaise : bill.totalPaise)}
              </strong>
              {due && bill.dueAt && <small>by {date(bill.dueAt)}</small>}
            </div>
            <div className="bill-actions">
              {due && bill.online && (
                <Button disabled={Boolean(busy)} onClick={pay}>
                  <IndianRupee size={16} />
                  {busy === 'pay' ? 'Opening…' : 'Pay online'}
                </Button>
              )}
              <Button variant="outline" disabled={Boolean(busy)} onClick={file}>
                <Download size={16} />
                {busy === 'file' ? 'Preparing…' : 'Download PDF'}
              </Button>
            </div>
            <Details
              items={[
                ['Billed to', bill.farmer],
                ['Booking', bill.booking],
                ['Service', bill.service],
                bill.quantity != null && [
                  'Work measured',
                  `${plural(bill.quantity, (bill.unit || 'hour').toLowerCase())} at ${money(bill.ratePaise)}`,
                ],
                bill.discountPaise > 0 && [
                  'Discount',
                  '− ' + money(bill.discountPaise),
                ],
                bill.chargesPaise > 0 && [
                  bill.chargesNote || 'Other charges',
                  money(bill.chargesPaise),
                ],
                ['Total', money(bill.totalPaise)],
                ['Received', money(bill.paidPaise)],
              ]}
            />
            {bill.payments.length > 0 && (
              <>
                <h2 className="sub-title">Payments received</h2>
                <ul className="bill-payments">
                  {bill.payments.map((p, i) => (
                    <li key={i}>
                      <span>
                        {date(p.paidAt)} · {p.method}
                      </span>
                      <strong>{money(p.amountPaise)}</strong>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {due && bill.business.bankDetails && (
              <>
                <h2 className="sub-title">Other ways to pay</h2>
                <p className="bill-bank">{bill.business.bankDetails}</p>
              </>
            )}
            {(bill.business.phone || bill.business.address) && (
              <footer>
                {[bill.business.address, bill.business.phone]
                  .filter(Boolean)
                  .join(' · ')}
              </footer>
            )}
          </>
        )}
      </section>
    </main>
  );
}
