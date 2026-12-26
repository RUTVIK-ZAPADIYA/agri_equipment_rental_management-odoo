import { acres, date, money, number } from '../utils/format';
import { Badge } from '../components/common';
const skipped = ['password', 'rateReason', 'areaBigha'];
export const titleOf = (record) =>
  record.name || record.identifier || record.code;
/** Label and value pairs for a master-data record, in the order of its form. */
export function recordDetails(config, record) {
  return config.fields
    .filter((f) => !skipped.includes(f.key))
    .map((f) => {
      const value = record[f.key];
      let shown = value;
      if (f.reference)
        shown = Array.isArray(value)
          ? value.map((v) => v.name).join(', ')
          : value?.name || value?.identifier;
      else if (f.type === 'money') shown = value == null ? null : money(value);
      else if (f.type === 'date') shown = date(value);
      else if (f.type === 'checkbox')
        shown =
          f.key === 'active' ? (
            <Badge>{value ? 'Active' : 'Inactive'}</Badge>
          ) : value ? (
            'Yes'
          ) : (
            'No'
          );
      else if (f.key === 'status') shown = <Badge>{value}</Badge>;
      else if (f.key === 'areaAcres') shown = acres(value);
      else if (f.type === 'number' && value != null) shown = number(value, 6);
      return [f.label.replace(' (₹)', ''), shown, f.type === 'textarea'];
    });
}
