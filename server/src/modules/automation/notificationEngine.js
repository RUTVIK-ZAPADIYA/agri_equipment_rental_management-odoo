import * as M from '../../models/index.js';
import { env } from '../../config/env.js';
import { canReceive, emailTransport } from '../../services/email.js';
import { Delivery } from './models.js';
import { fill, messages } from './messages.js';
import { about, reference } from './auditManager.js';
import { claim, fail } from './retryManager.js';
import { available, getSettings } from './settings.js';
import { render } from './templates.js';
import { billPath } from '../billing/bill.js';
import { invoicePdf } from '../billing/pdf.js';
const hour = 3600000;
export const rupees = (paise) =>
  '₹' +
  (paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  });
const sends = (settings, event) =>
  available() &&
  settings.email.enabled &&
  !messages[event].inAppOnly &&
  !settings.muted.email.includes(event);
/** Stores one email per recipient; nothing is sent here. */
async function enqueue(rows, session, key) {
  for (const row of rows) {
    const address = row.recipient.address;
    if (!canReceive(address)) continue;
    const values = {
      number: reference('NT'),
      status: 'Queued',
      nextAt: new Date(),
      expiresAt: new Date(Date.now() + 3 * 24 * hour),
      ...row,
    };
    if (!key) {
      await Delivery.create([values], { session });
      continue;
    }
    await Delivery.updateOne(
      { key: `${key}:${address.toLowerCase()}` },
      { $setOnInsert: values },
      { upsert: true, session },
    );
  }
}
/** Email copies of an in-app message, queued in the caller's transaction. */
export async function emailTeam(users, message, { session, settings } = {}) {
  const { event, title, text, facts, path, record, key } = message;
  settings ||= await getSettings(session);
  if (!sends(settings, event)) return;
  const people = await M.User.find({
    _id: { $in: users },
    active: true,
    deletedAt: null,
  })
    .select('name email role')
    .session(session);
  await enqueue(
    people.map((person) => ({
      event,
      recipient: {
        user: person._id,
        name: person.name,
        role: person.role,
        address: person.email,
      },
      ...(record ? { entity: about(record) } : {}),
      subject: title,
      payload: {
        body: text,
        hindi: ['Operator', 'Mechanic', 'Staff'].includes(person.role)
          ? messages[event].hindi
          : undefined,
        facts,
        path,
      },
    })),
    session,
    key,
  );
}
/**
 * Queues a farmer's email in their language. Returns false when the farmer has
 * no address or the message is switched off, so a caller can arrange a call.
 */
export async function emailFarmer(
  farmer,
  event,
  { session, values = {}, facts, record, key, secret, expiresAt },
) {
  const settings = await getSettings(session);
  if (!canReceive(farmer?.email) || !sends(settings, event)) return false;
  const language = farmer.language || 'English';
  const words =
    settings.templates[event]?.[language] || messages[event][language];
  const all = { farmer: farmer.name, ...values };
  await enqueue(
    [
      {
        event,
        recipient: {
          farmer: farmer._id,
          name: farmer.name,
          role: 'Farmer',
          address: farmer.email,
        },
        ...(record ? { entity: about(record) } : {}),
        subject: fill(words.subject, all),
        payload: { body: fill(words.body, all), facts, language },
        ...(secret ? { secret } : {}),
        ...(expiresAt ? { expiresAt } : {}),
      },
    ],
    session,
    key,
  );
  return true;
}
// The address or the message itself is refused; sending it again cannot help.
const permanent = (error) =>
  error.code === 'EENVELOPE' ||
  (error.responseCode >= 550 && error.responseCode <= 554);
async function send(row, settings) {
  const { secret } = await Delivery.findById(row._id).select('+secret').lean();
  const message = { ...row.toObject(), secret };
  const bill =
    row.entity?.model === 'Invoice' &&
    row.recipient.farmer &&
    (await M.Invoice.findById(row.entity.id));
  // The bill travels with its message, as it stands when the message leaves.
  if (bill) message.payload = { ...message.payload, path: billPath(bill) };
  const mail = render(message, settings.contact);
  if (bill) mail.attachments.push(await invoicePdf(bill._id));
  const result = await emailTransport().sendMail({
    from: { name: env.SMTP_FROM_NAME, address: env.SMTP_FROM_EMAIL },
    to: { name: row.recipient.name || '', address: row.recipient.address },
    // The same ID on every attempt, so a mail server can recognise a repeat.
    messageId: `<${row.number.toLowerCase()}@agridesk>`,
    ...mail,
  });
  if (!result.accepted?.length)
    throw Object.assign(new Error('The recipient was refused.'), {
      code: 'EENVELOPE',
    });
}
/** Sends what is due. Runs outside every business transaction. */
export async function deliver({ limit = 25, onFailed } = {}) {
  const settings = await getSettings();
  if (!settings.email.enabled) return 0;
  await Delivery.updateMany(
    { status: 'Queued', expiresAt: { $lt: new Date() } },
    { $set: { status: 'Expired' }, $unset: { secret: 1 } },
  );
  let handled = 0;
  while (handled < limit) {
    const row = await claim(Delivery, 'Sending');
    if (!row) break;
    handled += 1;
    try {
      await send(row, settings);
      await Delivery.updateOne(
        { _id: row._id, status: 'Sending', attempts: row.attempts },
        {
          $set: { status: 'Sent', sentAt: new Date() },
          $unset: { error: 1, leaseUntil: 1, secret: 1 },
        },
      );
    } catch (error) {
      const unconfigured = error.status === 503;
      const stopped = await fail(row, error, {
        // Waiting for SMTP settings is not the message's fault; it expires instead.
        maxAttempts: unconfigured ? Infinity : settings.email.maxAttempts,
        permanent: permanent(error),
        ...(unconfigured ? { delay: hour / 4 } : {}),
      });
      if (stopped) await onFailed?.(row);
      // The mail server is down or not set up: do not try every other row now.
      if (
        unconfigured ||
        ['ECONNECTION', 'ESOCKET', 'ETIMEDOUT', 'EAUTH', 'EDNS'].includes(
          error.code,
        )
      )
        break;
    }
  }
  return handled;
}
