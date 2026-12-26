import mongoose from 'mongoose';
import { z } from 'zod';
import { assert } from '../../utils/errors.js';
export { id } from '../../validators/resources.js';
export const label = z.string().trim().min(1).max(300);
export const amount = z.number().int().nonnegative().max(1e12);
export const positive = z.number().positive().max(1e8);
export const reading = z
  .number()
  .min(0)
  .max(1e8)
  .refine((v) => Number(v.toFixed(6)) === v, 'Use at most six decimal places.');
export const date = z.iso.datetime({ offset: true });
export const form = (shape) => z.object(shape).strict();
export async function one(model, filter, session) {
  const row = await model.findOne(filter).session(session);
  assert(
    row,
    409,
    'No eligible ' + model.modelName + ' matches this operation.',
  );
  return row;
}
export async function create(model, data, session) {
  return (await model.create([data], { session }))[0];
}
export function transaction(work) {
  assert(
    mongoose.connection.supportsTransactions,
    503,
    'This operation requires a MongoDB replica set. See the deployment guide.',
  );
  return mongoose.connection.transaction(work);
}
export function safeMoney(n) {
  assert(
    Number.isSafeInteger(n) && n >= 0,
    422,
    'Amount exceeds the supported financial range.',
  );
  return n;
}
