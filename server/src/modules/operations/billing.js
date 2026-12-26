import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import * as M from '../../models/index.js';
import { assert } from '../../utils/errors.js';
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
  return create(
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
      issuedAt: new Date(),
    },
    s,
  );
}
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
      const payment = await create(
        M.Payment,
        { ...d, farmer: invoice.farmer, receivedBy: req.user._id },
        s,
      );
      invoice.paidPaise += d.amountPaise;
      invoice.status =
        invoice.paidPaise === invoice.totalPaise ? 'Paid' : 'Partially Paid';
      await invoice.save({ session: s });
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
