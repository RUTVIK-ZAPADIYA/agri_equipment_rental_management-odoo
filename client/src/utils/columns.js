import { datetime, money } from './format';
export function heading(key) {
  return key
    .replace(/\.name$|\.number$/, '')
    .replace(/Paise$/, ' (₹)')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (c) => c.toUpperCase());
}
export function display(v, k) {
  if (v == null) return '—';
  if (k.endsWith('Paise')) return money(v);
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return datetime(v);
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  return String(v);
}
