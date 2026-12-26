import { useRef } from 'react';
const step = { ArrowRight: 1, ArrowLeft: -1 };
export function Tabs({
  items,
  value,
  onChange,
  label = 'Sections',
  kind = '',
}) {
  const list = useRef(null);
  function move(event) {
    const by = step[event.key];
    if (!by) return;
    event.preventDefault();
    const at = items.findIndex((i) => i.id === value);
    const next = (at + by + items.length) % items.length;
    onChange(items[next].id);
    list.current.children[next].focus();
  }
  return (
    <div
      className={`tabs ${kind}`}
      role="tablist"
      aria-label={label}
      ref={list}
      onKeyDown={move}
    >
      {items.map(({ id, label: text, icon: Icon, count }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={id === value}
          tabIndex={id === value ? 0 : -1}
          onClick={() => onChange(id)}
        >
          {Icon && <Icon size={15} />}
          {text}
          {count !== undefined && <span className="count-pill">{count}</span>}
        </button>
      ))}
    </div>
  );
}
