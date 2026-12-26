import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env.js';
import { ApiError, assert } from '../../utils/errors.js';
export const keyId = () => env.RAZORPAY_KEY_ID;
export const online = () =>
  Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
/** One call to Razorpay. The secret key never leaves the server. */
async function call(method, path, body) {
  assert(
    online(),
    503,
    'Online payment is not set up. Add the Razorpay keys to server/.env.',
  );
  let response;
  let data;
  try {
    response = await fetch('https://api.razorpay.com/v1' + path, {
      method,
      headers: {
        authorization:
          'Basic ' +
          Buffer.from(
            `${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`,
          ).toString('base64'),
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    data = await response.json();
  } catch {
    throw new ApiError(
      503,
      'The payment service did not answer. Please try again.',
    );
  }
  if (response.status === 401)
    throw new ApiError(
      503,
      'Razorpay did not accept the keys. Check them in server/.env.',
    );
  if (!response.ok)
    throw new ApiError(
      502,
      data?.error?.description || 'Razorpay refused the request.',
    );
  return data;
}
export const createOrder = (order) => call('POST', '/orders', order);
export const fetchPayment = (id) =>
  call('GET', '/payments/' + encodeURIComponent(id));
export const orderPayments = async (orderId) =>
  (await call('GET', `/orders/${encodeURIComponent(orderId)}/payments`)).items;
/** Approved money is collected here if the Razorpay account does not do it itself. */
export async function collected(payment) {
  if (payment.status !== 'authorized') return payment;
  try {
    return await call(
      'POST',
      `/payments/${encodeURIComponent(payment.id)}/capture`,
      { amount: payment.amount, currency: payment.currency },
    );
  } catch (error) {
    // Another request may have collected it a moment earlier.
    const now = await fetchPayment(payment.id);
    if (now.status === 'captured') return now;
    throw error;
  }
}
function matches(content, signature, secret) {
  if (!secret || !/^[a-f0-9]{64}$/.test(signature || '')) return false;
  const expected = createHmac('sha256', secret).update(content).digest();
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}
export const signedPayment = ({ order, payment, signature }) =>
  matches(`${order}|${payment}`, signature, env.RAZORPAY_KEY_SECRET);
export const signedWebhook = (raw, signature) =>
  matches(raw, signature, env.RAZORPAY_WEBHOOK_SECRET);
