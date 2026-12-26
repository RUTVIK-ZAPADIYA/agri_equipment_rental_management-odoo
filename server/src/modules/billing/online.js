import * as M from '../../models/index.js';
import { audit } from '../../services/audit.js';
import { notifyHolders } from '../../services/notify.js';
import { assert } from '../../utils/errors.js';
import { rupees } from '../automation/notificationEngine.js';
import { recordPayment } from '../operations/billing.js';
import { transaction } from '../operations/shared.js';
import { balanceOf, loadBill } from './bill.js';
import * as razorpay from './razorpay.js';
/**
 * Books money that Razorpay has collected. It may be told several times, by the
 * browser and by the webhook, and still counts once.
 */
async function settle(payment, req = {}) {
  return transaction(async (s) => {
    // Writing first makes two reports of the same payment wait for each other.
    const order = await M.PaymentOrder.findOneAndUpdate(
      { orderId: payment.order_id },
      { $inc: { checks: 1 } },
      { session: s, returnDocument: 'after' },
    );
    if (!order) return null;
    if (order.status !== 'Created') return order;
    assert(
      payment.status === 'captured' &&
        payment.currency === 'INR' &&
        payment.amount === order.amountPaise,
      409,
      'The payment does not match this bill.',
    );
    const invoice = await M.Invoice.findOneAndUpdate(
      { _id: order.invoice },
      { $inc: { settlementVersion: 1 } },
      { session: s, returnDocument: 'after' },
    );
    order.paymentId = payment.id;
    if (balanceOf(invoice) >= order.amountPaise) {
      await recordPayment(
        invoice,
        {
          amountPaise: order.amountPaise,
          method: 'Online',
          reference: payment.id,
          idempotencyKey: 'razorpay:' + payment.id,
        },
        s,
      );
      order.status = 'Paid';
      await notifyHolders(
        'billing:write',
        'Online payment received',
        `${invoice.number} · ${rupees(order.amountPaise)}`,
        { session: s, path: `/billing?find=${invoice.number}` },
      );
    } else {
      // The bill was settled another way meanwhile. The money is real, so say so.
      order.status = 'Review';
      await notifyHolders(
        'billing:write',
        'Refund an extra online payment',
        `${invoice.number} was already settled. Refund ${rupees(order.amountPaise)} in Razorpay, payment ${payment.id}.`,
        { session: s, path: `/billing?find=${invoice.number}` },
      );
    }
    await order.save({ session: s });
    await audit(req, 'online payment', 'invoices', invoice, s, {
      before: null,
      after: {
        amountPaise: order.amountPaise,
        reference: payment.id,
        result: order.status,
      },
    });
    return order;
  });
}
/** Finds money paid earlier when neither browser nor webhook could report it. */
async function reconcile(invoice) {
  const open = await M.PaymentOrder.find({ invoice, status: 'Created' })
    .sort({ createdAt: -1 })
    .limit(5);
  for (const order of open)
    for (const payment of await razorpay.orderPayments(order.orderId))
      if (['captured', 'authorized'].includes(payment.status))
        await settle(await razorpay.collected(payment));
}
export async function viewBill(id) {
  if (razorpay.online())
    // The bill itself must open even while Razorpay is unreachable.
    await reconcile(id).catch((error) =>
      console.error('Payment check failed: ' + error.message),
    );
  const { invoice: i, payments, business } = await loadBill(id);
  return {
    number: i.number,
    status: i.status,
    issuedAt: i.issuedAt,
    dueAt: i.dueAt,
    farmer: i.farmer?.name,
    language: i.farmer?.language,
    booking: i.booking?.number,
    service: i.booking?.service?.name,
    unit: i.unit,
    quantity: i.quantity,
    ratePaise: i.agreedRatePaise,
    subtotalPaise: i.subtotalPaise,
    discountPaise: i.discountPaise,
    chargesPaise: i.chargesPaise,
    chargesNote: i.chargesNote,
    totalPaise: i.totalPaise,
    paidPaise: i.paidPaise,
    balancePaise: balanceOf(i),
    payments: payments.map(({ amountPaise, method, paidAt }) => ({
      amountPaise,
      method,
      paidAt,
    })),
    business: {
      name: business.name,
      phone: business.phone,
      address: business.address,
      bankDetails: business.bankDetails,
    },
    online: razorpay.online(),
  };
}
export async function startPayment(id) {
  assert(
    razorpay.online(),
    503,
    'Online payment is not set up yet. Please pay at the office.',
  );
  // An earlier attempt may have gone through; never ask for the money twice.
  await reconcile(id);
  const { invoice, business } = await loadBill(id);
  const amountPaise = balanceOf(invoice);
  assert(amountPaise > 0, 409, 'This bill is already paid.');
  assert(amountPaise >= 100, 409, 'Online payments start at ₹1.');
  let order = await M.PaymentOrder.findOne({
    invoice: id,
    status: 'Created',
    amountPaise,
  }).sort({ createdAt: -1 });
  if (!order) {
    const made = await razorpay.createOrder({
      amount: amountPaise,
      currency: 'INR',
      receipt: invoice.number.slice(0, 40),
      notes: { invoice: invoice.number },
    });
    order = await M.PaymentOrder.create({
      orderId: made.id,
      invoice: id,
      amountPaise,
    });
  }
  return {
    key: razorpay.keyId(),
    order: order.orderId,
    amountPaise,
    business: business.name || 'AgriDesk',
    description: 'Invoice ' + invoice.number,
    customer: {
      name: invoice.farmer?.name,
      contact: invoice.farmer?.phone,
      email: invoice.farmer?.email,
    },
  };
}
/** The browser’s report is only a hint: the signature and Razorpay itself decide. */
export async function finishPayment(id, report, req) {
  assert(
    razorpay.signedPayment(report),
    422,
    'The payment could not be verified. If money was taken, contact the office.',
  );
  assert(
    await M.PaymentOrder.exists({ orderId: report.order, invoice: id }),
    404,
    'This payment belongs to another bill.',
  );
  const payment = await razorpay.collected(
    await razorpay.fetchPayment(report.payment),
  );
  assert(
    payment.order_id === report.order,
    409,
    'The payment does not match this bill.',
  );
  await settle(payment, req);
  return viewBill(id);
}
/** Razorpay’s own report, for a payment whose browser window was closed. */
export async function paymentWebhook(req, res) {
  assert(
    Buffer.isBuffer(req.body) &&
      razorpay.signedWebhook(req.body, req.get('x-razorpay-signature')),
    400,
    'Invalid signature.',
  );
  const event = JSON.parse(req.body.toString('utf8'));
  const payment = event.payload?.payment?.entity;
  if (
    ['payment.captured', 'payment.authorized', 'order.paid'].includes(
      event.event,
    ) &&
    payment?.order_id &&
    // Other shops may share the same Razorpay account.
    (await M.PaymentOrder.exists({ orderId: payment.order_id }))
  )
    await settle(await razorpay.collected(payment), req);
  res.json({ success: true });
}
