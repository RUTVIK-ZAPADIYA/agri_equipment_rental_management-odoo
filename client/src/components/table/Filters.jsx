import { X } from 'lucide-react';
import { ReferenceSelect } from '../ReferenceSelect';
import { isSet } from './useRecords';
import { date } from '../../utils/format';
export function FilterControl({ filter, value, onChange }) {
  if (filter.type === 'reference')
    return (
      <ReferenceSelect
        resource={filter.resource}
        label={filter.label}
        value={value || ''}
        onChange={onChange}
      />
    );
  if (filter.type === 'range')
    return (
      <div className="range">
        <input
          type="date"
          aria-label={`${filter.label} from`}
          value={value?.from || ''}
          max={value?.to || undefined}
          onChange={(e) => onChange({ ...value, from: e.target.value })}
        />
        <span>to</span>
        <input
          type="date"
          aria-label={`${filter.label} to`}
          value={value?.to || ''}
          min={value?.from || undefined}
          onChange={(e) => onChange({ ...value, to: e.target.value })}
        />
      </div>
    );
  if (filter.type === 'text')
    return (
      <input
        aria-label={filter.label}
        value={value || ''}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  return (
    <select
      aria-label={filter.label}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{filter.all || 'All'}</option>
      {filter.options.map((o) => {
        const [key, label] = Array.isArray(o) ? o : [o, o];
        return (
          <option key={key} value={key}>
            {label}
          </option>
        );
      })}
    </select>
  );
}
function describe(filter, value) {
  if (filter.type === 'range')
    return [
      value.from && `from ${date(value.from)}`,
      value.to && `to ${date(value.to)}`,
    ]
      .filter(Boolean)
      .join(' ');
  if (filter.type === 'reference') return 'selected';
  const option = filter.options?.find(
    (o) => String(Array.isArray(o) ? o[0] : o) === String(value),
  );
  return Array.isArray(option) ? option[1] : value;
}
export function FilterChips({ filters, values, onChange, onClear }) {
  const active = filters.filter((f) => isSet(values[f.key]));
  if (!active.length) return null;
  return (
    <div className="chips">
      {active.map((f) => (
        <button
          key={f.key}
          type="button"
          aria-label={`Remove ${f.label} filter`}
          onClick={() => onChange(f.key, undefined)}
        >
          {f.label}: <strong>{describe(f, values[f.key])}</strong>
          <X size={13} />
        </button>
      ))}
      <button type="button" className="chips-clear" onClick={onClear}>
        Clear all
      </button>
    </div>
  );
}
