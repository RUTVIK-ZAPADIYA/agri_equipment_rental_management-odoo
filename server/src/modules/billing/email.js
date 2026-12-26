import * as M from '../../models/index.js';
import { env } from '../../config/env.js';
import { audit } from '../../services/audit.js';
import { canReceive, emailTransport } from '../../services/email.js';
import { ApiError, assert } from '../../utils/errors.js';
import { getSettings } from '../automation/settings.js';
import { fill, messages } from '../automation/messages.js';
import { render } from '../automation/templates.js';
import { rupees } from '../automation/notificationEngine.js';
import { day } from '../operations/billing.js';
import { form, id } from '../operations/shared.js';
import { balanceOf, billPath, loadBill } from './bill.js';
import { invoicePdf } from './pdf.js';
/** Sends one bill now, with the PDF attached and a private link to view or pay it. */
async function send(invoiceId, event) {
  const { invoice, business } = await loadBill(invoiceId);
  const { farmer } = invoice;
  assert(farmer?.email, 422, 'Add an email to this farmer profile.');
  assert(
    canReceive(farmer.email),
    422,
    'This is a sample email address. Enter the farmer’s real address first.',
  );
  const settings = await getSettings();
  const language = farmer.language || 'English';
  const words =
    settings.templates[event]?.[language] || messages[event][language];
  const values = {
    farmer: farmer.name,
    invoice: invoice.number,
    booking: invoice.booking?.number,
    service: invoice.booking?.service?.name,
  };
  const mail = render(
    {
      event,
      subject: fill(words.subject, values),
      payload: {
        body: fill(words.body, values),
        language,
        path: billPath(invoice),
        facts: [
          ['Invoice', invoice.number],
          ['Total', rupees(invoice.totalPaise)],
          ['Paid', rupees(invoice.paidPaise)],
          ['Balance', rupees(balanceOf(invoice))],
          ...(balanceOf(invoice) && invoice.dueAt
            ? [['Pay by', day(invoice.dueAt)]]
            : []),
        ],
      },
    },
    {
      name: business.name || settings.contact.name,
      phone: business.phone || settings.contact.phone,
    },
  );
  const result = await emailTransport().sendMail({
    from: { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL },
    to: { name: farmer.name, address: farmer.email },
    ...mail,
    attachments: [...mail.attachments, await invoicePdf(invoiceId)],
  });
  assert(result.accepted?.length, 503, 'Email was rejected.');
  return { sent: true, to: farmer.email };
}
const failed = (error, message) => {
  throw error instanceof ApiError ? error : new ApiError(503, message);
};
/** The bill itself, whenever someone asks for it again. */
export async function emailInvoice(req) {
  const { invoice } = form({ invoice: id }).parse(req.body);
  const bill = await M.Invoice.findOne({
    _id: invoice,
    status: { $nin: ['Draft', 'Void'] },
  });
  assert(bill, 409, 'Choose an issued invoice.');
  const result = await send(invoice, 'invoice.issued').catch((e) =>
    failed(e, 'Unable to send the invoice. Check the email settings.'),
  );
  await audit(req, 'email invoice', 'invoices', bill);
  return result;
}
export async function emailReminder(req) {
  const { invoice } = form({ invoice: id }).parse(req.body);
  emailTransport();
  const sentAt = new Date();
  // Claimed first, so two people cannot send the same reminder.
  const bill = await M.Invoice.findOneAndUpdate(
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
  let result;
  try {
    result = await send(invoice, 'payment.reminder');
  } catch (error) {
    await M.Invoice.updateOne(
      { _id: invoice, lastReminderAt: sentAt },
      { $unset: { lastReminderAt: 1 } },
    );
    failed(error, 'Unable to send reminder.');
  }
  await audit(req, 'email reminder', 'invoices', bill);
  return result;
}
