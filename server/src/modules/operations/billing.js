import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
import { indiaTime, notifyHolders } from '../../services/notify.js';
import { bookingValues, related, units } from '../automation/describe.js';
import { emailFarmer, rupees } from '../automation/notificationEngine.js';
import { getSettings } from '../automation/settings.js';
import { amount, id, label, form, create, one, safeMoney } from './shared.js';
export async function issueInvoice(booking, details, s) {
  // Round once at the paise boundary after multiplying the measured millionths.
  const millionths = BigInt(Math.round(details.quantity * 1e6));
  const subtotalPaise = safeMoney(
    Number((millionths * BigInt(booking.agreedRatePaise) + 500000n) / 1000000n),
  );
  const discountPaise = Math.min(subtotalPaise, booking.discountPaise || 0);
  const totalPaise = safeMoney(
    subtotalPaise - discountPaise + (details.chargesPaise || 0),
  );
  const { billing } = await getSettings(s);
  const issuedAt = new Date();
  const invoice = await create(
    M.Invoice,
    {
      number: 'INV-' + randomUUID().slice(0, 12).toUpperCase(),
      booking: booking._id,
      farmer: booking.farmer,
      ...details,
      agreedRatePaise: booking.agreedRatePaise,
      unit: booking.rateUnit,
      subtotalPaise,
      discountPaise,
      totalPaise,
      taxPaise: 0,
      paidPaise: 0,
      status: totalPaise ? 'Issued' : 'Paid',
      issuedAt,
      dueAt: new Date(+issuedAt + billing.dueDays * 86400000),
    },
    s,
  );
  const about = await related(booking);
  await emailFarmer(about.farmer, 'invoice.issued', {
    session: s,
    values: { ...bookingValues(booking, about), invoice: invoice.number },
    facts: [
      ['Invoice', invoice.number],
      ['Booking', booking.number],
      ['Quantity', units(invoice.quantity, invoice.unit)],
      [
        'Rate',
        `${rupees(invoice.agreedRatePaise)} / ${invoice.unit.toLowerCase()}`,
      ],
      ...(discountPaise ? [['Discount', rupees(discountPaise)]] : []),
      ...(invoice.chargesPaise
        ? [
            [
              'Other charges',
              [rupees(invoice.chargesPaise), invoice.chargesNote]
                .filter(Boolean)
                .join(' · '),
            ],
          ]
        : []),
      ['Total', rupees(totalPaise)],
      ['Pay by', day(invoice.dueAt)],
    ],
    record: invoice,
  });
  return invoice;
}
/** Adds one payment to a bill the caller has locked and checked. */
export async function recordPayment(invoice, details, s) {
  const payment = await create(
    M.Payment,
    { ...details, invoice: invoice._id, farmer: invoice.farmer },
    s,
  );
  invoice.paidPaise += details.amountPaise;
  invoice.status =
    invoice.paidPaise === invoice.totalPaise ? 'Paid' : 'Partially Paid';
  await invoice.save({ session: s });
  const farmer = await M.Farmer.findById(invoice.farmer).session(s);
  await emailFarmer(farmer, 'payment.received', {
    session: s,
    values: { invoice: invoice.number },
    facts: [
      ['Invoice', invoice.number],
      ['Received', rupees(details.amountPaise)],
      ['Method', details.method],
      ...(details.reference ? [['Reference', details.reference]] : []),
      ['Paid', rupees(invoice.paidPaise)],
      ['Balance', rupees(invoice.totalPaise - invoice.paidPaise)],
    ],
    record: invoice,
    key: 'payment:' + payment._id,
  });
  return { payment, farmer };
}
export const day = (value) => indiaTime(value).split(',')[0];
export const billingCommands = {
  payment: {
    permission: 'billing:write',
    schema: form({
      invoice: id,
      amountPaise: amount.positive(),
      method: z.enum(['Cash', 'UPI']),
      reference: label.optional(),
      idempotencyKey: z.uuid(),
    }),
    async run(d, s, req) {
      assert(
        d.method !== 'UPI' || d.reference,
        422,
        'Enter the UPI transaction reference.',
      );
      const invoice = await M.Invoice.findOneAndUpdate(
        { _id: d.invoice },
        { $inc: { settlementVersion: 1 } },
        { session: s, returnDocument: 'after' },
      );
      assert(invoice, 404, 'Invoice not found.');
      const prior = await M.Payment.findOne({
        idempotencyKey: d.idempotencyKey,
      }).session(s);
      if (prior) {
        assert(
          prior.invoice.equals(d.invoice) &&
            prior.amountPaise === d.amountPaise &&
            prior.method === d.method &&
            (prior.reference || '') === (d.reference || ''),
          409,
          'This payment key was used with different details.',
        );
        return prior;
      }
      assert(
        ['Issued', 'Partially Paid'].includes(invoice.status) &&
          d.amountPaise <= invoice.totalPaise - invoice.paidPaise,
        409,
        'Payment exceeds the outstanding balance or the invoice is closed.',
      );
      const before = { paidPaise: invoice.paidPaise, status: invoice.status };
      const { payment, farmer } = await recordPayment(
        invoice,
        { ...d, receivedBy: req.user._id },
        s,
      );
      if (invoice.status === 'Paid')
        await notifyHolders(
          'billing:write',
          'Invoice paid',
          `${invoice.number} · ${farmer.name} · ${rupees(invoice.totalPaise)}`,
          { session: s, except: req.user._id },
        );
      req.change = {
        before,
        after: {
          paidPaise: invoice.paidPaise,
          status: invoice.status,
          amountPaise: d.amountPaise,
          method: d.method,
        },
      };
      return payment;
    },
  },
  reminder: {
    permission: 'billing:write',
    schema: form({ invoice: id }),
    async run(d, s, req) {
      const invoice = await one(
        M.Invoice,
        { _id: d.invoice, status: { $in: ['Issued', 'Partially Paid'] } },
        s,
      );
      const farmer = await one(M.Farmer, { _id: invoice.farmer }, s);
      return create(
        M.Notification,
        {
          user: req.user._id,
          title: 'Payment follow-up · ' + invoice.number,
          message:
            'Contact ' +
            farmer.name +
            ' at ' +
            farmer.phone +
            ' about ₹' +
            ((invoice.totalPaise - invoice.paidPaise) / 100).toFixed(2) +
            ' outstanding.',
        },
        s,
      );
    },
  },
};
