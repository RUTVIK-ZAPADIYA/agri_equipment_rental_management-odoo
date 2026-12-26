import { randomUUID } from 'node:crypto';
import { AutomationRun } from './models.js';
export const reference = (prefix) =>
  prefix + '-' + randomUUID().slice(0, 12).toUpperCase();
export const about = (row, label) => ({
  model: row.constructor.modelName,
  id: row._id,
  label: label || row.number || row.name || row.title || row.code || row.sku,
});
/**
 * Writes down one automated decision. Pass the session of the change it
 * explains, so neither exists without the other. With a `key` the same decision
 * is recorded once; returns null when it already was.
 */
export async function recordRun(run, session = null) {
  if (
    run.key &&
    (await AutomationRun.exists({ key: run.key }).session(session))
  )
    return null;
  const [row] = await AutomationRun.create(
    [{ number: reference('AU'), ...run }],
    { session },
  );
  return row;
}
