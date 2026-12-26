import { Invoice, Farmer } from '../../models/index.js';
import { emailTransport } from '../../services/email.js';
import { env } from '../../config/env.js';
import { audit } from '../../services/audit.js';
import { assert, ApiError } from '../../utils/errors.js';
import { form, id } from './shared.js';
export async function emailReminder(req) {
  const { invoice } = form({ invoice: id }).parse(req.body);
  const mail = emailTransport();
  const sentAt = new Date();
  const bill = await Invoice.findOneAndUpdate(
    {
      _id: invoice,
      status: { $in: ['Issued', 'Partially Paid'] },
      $or: [
        { lastReminderAt: null },
        { lastReminderAt: { $lt: new Date(Date.now() - 3600000) } },
      ],
    },
    { $set: { lastReminderAt: sentAt } },
  );
  assert(
    bill,
    409,
    'Choose an outstanding invoice with no reminder in the past hour.',
  );
  try {
    const customer = await Farmer.findById(bill.farmer);
    assert(customer?.email, 422, 'Add an email to this farmer profile.');
    const sent = await mail.sendMail({
      from: { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL },
      to: { address: customer.email },
      subject: 'Payment reminder for ' + bill.number,
      text:
        'Your outstanding rental balance for ' +
        bill.number +
        ' is INR ' +
        ((bill.totalPaise - bill.paidPaise) / 100).toFixed(2) +
        '. Please contact the rental office for payment details. If you have already paid, please disregard this reminder.',
    });
    assert(sent.accepted?.length, 503, 'Email was rejected.');
  } catch (error) {
    await Invoice.updateOne(
      { _id: invoice, lastReminderAt: sentAt },
      { $unset: { lastReminderAt: 1 } },
    );
    if (error instanceof ApiError) throw error;
    throw new ApiError(503, 'Unable to send reminder.');
  }
  await audit(req, 'email reminder', 'invoices', bill);
  return { sent: true };
}
