import { Badge } from '../common';
import {
  acres,
  date,
  datetime,
  duration,
  money,
  number,
} from '../../utils/format';
import { periodLabel } from '../../utils/period';
export const read = (row, path) =>
  path.split('.').reduce((value, key) => value?.[key], row);
const formats = {
  money,
  date,
  datetime,
  duration,
  acres,
  number: (v) => number(v),
  hours: (v) => `${number(v)} h`,
  litres: (v) => `${number(v)} L`,
  km: (v) => `${number(v)} km`,
  yes: (v) => (v ? 'Yes' : 'No'),
  active: (v) => <Badge>{v ? 'Active' : 'Inactive'}</Badge>,
  badge: (v) => <Badge>{v}</Badge>,
};
const right = ['money', 'number', 'hours', 'litres', 'acres', 'km', 'duration'];
/** Declares a table column. `type` sets formatting, alignment and the export value. */
export function col(key, label, type, extra = {}) {
  return {
    key,
    label,
    type,
    align: right.includes(type) ? 'right' : undefined,
    value: (row) => read(row, key),
    ...extra,
  };
}
export function show(column, row) {
  if (column.render) return column.render(row) ?? '—';
  const value = column.value(row);
  if (value === undefined || value === null || value === '') return '—';
  return column.type ? formats[column.type](value) : String(value);
}
export function exportValue(column, row) {
  const value = column.value(row);
  if (value == null) return '';
  if (column.type === 'money') return value / 100;
  if (column.type === 'date') return date(value);
  if (column.type === 'datetime')
    return new Date(value).toLocaleString('en-IN');
  if (column.type === 'active') return value ? 'Active' : 'Inactive';
  if (column.type === 'yes') return value ? 'Yes' : 'No';
  return value;
}
export const exportColumns = (columns) =>
  columns.map((c) => ({
    label:
      c.type === 'money'
        ? `${c.label} (₹)`
        : c.type === 'duration'
          ? `${c.label} (min)`
          : c.label,
    value: (row) => exportValue(c, row),
  }));
export function compare(a, b) {
  if (a == null || a === '') return b == null || b === '' ? 0 : 1;
  if (b == null || b === '') return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (typeof a === 'boolean') return Number(b) - Number(a);
  return String(a).localeCompare(String(b), 'en-IN', {
    numeric: true,
    sensitivity: 'base',
  });
}
/** Report periods stay sortable keys in exports and read as names on screen. */
export const periodColumn = col('period', 'Period', null, {
  render: (r) => periodLabel(r.period),
});
