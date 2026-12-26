import { createHmac, timingSafeEqual } from 'node:crypto';
import * as M from '../../models/index.js';
import { env } from '../../config/env.js';
import { assert } from '../../utils/errors.js';
const sign = (id) =>
  createHmac('sha256', env.JWT_SECRET)
    .update('agri-bill-link:' + id)
    .digest('base64url');
/** A private link to one bill. It names the bill and cannot be guessed. */
export const billToken = (invoice) => `${invoice._id}.${sign(invoice._id)}`;
export const billPath = (invoice) => '/bill#' + billToken(invoice);
export function billFromToken(token) {
  const [, id, given] = /^([a-f0-9]{24})\.([\w-]{43})$/.exec(token) || [];
  const valid =
    id && timingSafeEqual(Buffer.from(given), Buffer.from(sign(id)));
  assert(valid, 410, 'This bill link is not valid.');
  return id;
}
export const business = async () =>
  (await M.Business.findOne({ key: 'business' }).lean()) || {
    name: 'AgriDesk',
  };
export const balanceOf = (invoice) =>
  ['Issued', 'Partially Paid'].includes(invoice.status)
    ? invoice.totalPaise - invoice.paidPaise
    : 0;
/** Everything one bill shows, on paper and on the farmer’s page. */
export async function loadBill(id) {
  const invoice = await M.Invoice.findOne({
    _id: id,
    status: { $ne: 'Draft' },
  })
    .populate({
      path: 'farmer',
      select: 'name phone email address village language',
      populate: { path: 'village', select: 'name district state' },
    })
    .populate({
      path: 'booking',
      select: 'number startAt service',
      populate: { path: 'service', select: 'name' },
    })
    .populate('equipment', 'name')
    .lean();
  assert(invoice, 404, 'Invoice not found.');
  const [payments, seller] = await Promise.all([
    M.Payment.find({ invoice: id })
      .select('amountPaise method reference paidAt')
      .sort({ paidAt: 1 })
      .lean(),
    business(),
  ]);
  return { invoice, payments, business: seller };
}
