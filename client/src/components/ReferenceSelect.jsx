import { useId, useRef, useState } from 'react';
import { ChevronsUpDown, X } from 'lucide-react';
import { useApi } from '../hooks/useApi';
import { useDebounced } from '../hooks/useDebounced';
const nameOf = (item) =>
  item.name ||
  item.identifier ||
  item.booking?.number ||
  item.number ||
  item._id;
const detailOf = (item) =>
  [
    item.code,
    item.phone,
    item.village?.name,
    item.farmer?.name,
    item.equipment?.name,
    item.jobTitle,
    item.role,
    item.currentLocation,
    item.district,
    item.state,
  ]
    .filter((v) => typeof v === 'string' && v)
    .slice(0, 2)
    .join(' · ');
function CategoryPicker({ value, onChange, items, label }) {
  const chosen = Array.isArray(value) ? value : [];
  return (
    <div className="pill-picker" role="group" aria-label={label}>
      {items.map((item) => (
        <label key={item._id}>
          <input
            type="checkbox"
            checked={chosen.includes(item._id)}
            onChange={() =>
              onChange(
                chosen.includes(item._id)
                  ? chosen.filter((id) => id !== item._id)
                  : [...chosen, item._id],
              )
            }
          />
          {item.name}
        </label>
      ))}
    </div>
  );
}
/** Searchable selector backed by any list endpoint. */
export function ReferenceSelect({
  resource,
  params = {},
  value,
  onChange,
  initial,
  multiple = false,
  invalid,
  label,
}) {
  const id = useId();
  const input = useRef(null);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [active, setActive] = useState(0);
  const [picked, setPicked] = useState(
    !multiple && initial && typeof initial === 'object' ? initial : null,
  );
  const search = useDebounced(typed.trim(), 200);
  const fixed = resource === 'equipment-categories';
  const { data, error, loading } = useApi(
    open || multiple || (value && picked?._id !== value)
      ? `/${resource}`
      : null,
    fixed ? {} : { search, limit: 30, ...params },
    { keep: true },
  );
  const all = Array.isArray(data) ? data : data?.items || [];
  if (multiple)
    return error ? (
      <small className="field-error">{error}</small>
    ) : (
      <CategoryPicker {...{ value, onChange, label }} items={all} />
    );
  const items = fixed
    ? all.filter((i) => i.name.toLowerCase().includes(typed.toLowerCase()))
    : all;
  const current = value
    ? picked?._id === value
      ? picked
      : all.find((i) => i._id === value)
    : null;
  const shown = open
    ? typed
    : current
      ? nameOf(current)
      : value
        ? 'Selected record'
        : '';
  function choose(item) {
    setPicked(item);
    onChange(item._id);
    close();
  }
  function close() {
    setOpen(false);
    setTyped('');
    setActive(0);
  }
  function key(event) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) return setOpen(true);
      const by = event.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => Math.max(0, Math.min(items.length - 1, a + by)));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (items[active]) choose(items[active]);
    } else if (event.key === 'Escape' && open) {
      event.stopPropagation();
      close();
    }
  }
  return (
    <div
      className="reference-select"
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && close()}
      data-open={open || undefined}
    >
      <input
        ref={input}
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-activedescendant={
          open && items[active] ? id + '-' + active : undefined
        }
        autoComplete="off"
        placeholder={
          open && current ? nameOf(current) : `Select ${label.toLowerCase()}…`
        }
        value={shown}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onKeyDown={key}
        onChange={(e) => {
          setOpen(true);
          setActive(0);
          setTyped(e.target.value);
        }}
      />
      {value && !open ? (
        <button
          type="button"
          aria-label={`Clear ${label}`}
          onClick={(e) => {
            e.preventDefault();
            setPicked(null);
            onChange('');
          }}
        >
          <X size={14} />
        </button>
      ) : (
        <ChevronsUpDown size={14} aria-hidden="true" />
      )}
      {open && (
        <ul id={id} role="listbox" aria-label={label} className="options">
          {items.map((item, i) => (
            <li
              key={item._id}
              id={id + '-' + i}
              role="option"
              aria-selected={item._id === value}
              className={i === active ? 'active' : ''}
              onPointerMove={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(item);
              }}
            >
              {nameOf(item)}
              <small>{detailOf(item)}</small>
            </li>
          ))}
          {!items.length && (
            <li className="options-note" role="presentation">
              {error || (loading ? 'Loading…' : 'No matches')}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
