import { useState } from 'react';
import { useApi } from '../hooks/useApi';
export function ReferenceSelect({
  resource,
  value,
  onChange,
  initial,
  required,
  multiple = false,
  label,
}) {
  const [search, setSearch] = useState('');
  const { data, error, loading } = useApi(
    `/${resource}`,
    resource === 'equipment-categories' ? {} : { search, limit: 30 },
  );
  const items = Array.isArray(data) ? data : data?.items || [];
  const extras = (
    Array.isArray(initial) ? initial : initial ? [initial] : []
  ).filter(
    (i) => typeof i === 'object' && !items.some((item) => item._id === i._id),
  );
  return (
    <div className="reference-select">
      {resource !== 'equipment-categories' && (
        <input
          aria-label={`Search ${label}`}
          placeholder={`Search ${label.toLowerCase()}…`}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      )}
      <select
        aria-label={label}
        value={value || (multiple ? [] : '')}
        onChange={(e) =>
          onChange(
            multiple
              ? Array.from(e.target.selectedOptions, (o) => o.value)
              : e.target.value,
          )
        }
        required={required}
        multiple={multiple}
        size={multiple ? 4 : undefined}
      >
        {!multiple && (
          <option value="">
            {loading && !data ? 'Loading…' : `Select ${label.toLowerCase()}`}
          </option>
        )}
        {[...extras, ...items].map((item) => (
          <option key={item._id} value={item._id}>
            {item.name || item.identifier}
          </option>
        ))}
      </select>
      {error && <small className="field-error">{error}</small>}
      {multiple && <small>Hold Ctrl / ⌘ to select multiple categories.</small>}
    </div>
  );
}
