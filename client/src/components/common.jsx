import { Children, cloneElement, isValidElement, useId } from 'react';
import { ExitGhost } from './ui/ExitGhost';
import { AlertCircle, CheckCircle2, Search, X, Inbox } from 'lucide-react';
import { Button } from './ui/button';
import { useToasts } from '../store/toasts';
export function Toasts() {
  const { items, dismiss } = useToasts();
  return (
    <div className="toast-container" aria-live="polite">
      {items.map((t) => (
        <div className={`toast ${t.type}`} key={t.id}>
          {t.type === 'error' ? (
            <AlertCircle size={18} />
          ) : (
            <CheckCircle2 size={18} />
          )}
          <span>{t.message}</span>
          <button
            aria-label="Dismiss notification"
            onClick={() => dismiss(t.id)}
          >
            <X size={16} />
          </button>
          <ExitGhost />
        </div>
      ))}
    </div>
  );
}
export function Loading({ rows = 5 }) {
  return (
    <div aria-label="Loading" role="status" className="skeleton-list">
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton" key={i} />
      ))}
      <span className="sr-only">Loading records…</span>
    </div>
  );
}
export function ErrorState({ message, retry }) {
  return (
    <div className="empty-state error-state" role="alert">
      <span className="empty-icon">
        <AlertCircle size={22} />
      </span>
      <h3>We couldn’t load this information</h3>
      <p>{message}</p>
      {retry && (
        <Button variant="outline" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}
export function EmptyState({
  title = 'No records yet',
  description = 'Add your first record to get started.',
  icon: Icon = Inbox,
  action,
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Icon size={22} />
      </span>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}
export function SearchInput({
  value,
  onChange,
  placeholder = 'Search records…',
}) {
  return (
    <div className="search-input">
      <Search size={16} />
      <input
        aria-label={placeholder}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange('')}
        >
          <X size={15} />
        </button>
      )}
    </div>
  );
}
export function Badge({ children }) {
  return (
    <span
      className={`badge ${String(children).toLowerCase().replaceAll(' ', '-')}`}
    >
      {children}
    </span>
  );
}
export function FieldInput({ label, error, hint, required, children }) {
  const id = useId();
  const child = Children.toArray(children)[0];
  // Native controls get the error wired up; composite controls handle their own.
  const control =
    error && isValidElement(child) && typeof child.type === 'string'
      ? [
          cloneElement(child, {
            key: 'control',
            'aria-invalid': true,
            'aria-describedby': id,
          }),
          ...Children.toArray(children).slice(1),
        ]
      : children;
  return (
    <label className={`form-field ${error ? 'invalid' : ''}`}>
      <span>
        {label}
        {required && <span className="required"> *</span>}
      </span>
      {control}
      {hint && !error && <small>{hint}</small>}
      {error && (
        <small id={id} className="field-error">
          {error}
        </small>
      )}
    </label>
  );
}
export function PageHeader({ title, description, children, meta }) {
  return (
    <div className="page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
        {meta}
      </div>
      {children && <div className="heading-actions">{children}</div>}
    </div>
  );
}
export function Panel({
  title,
  description,
  actions,
  children,
  className = '',
  flush,
}) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <header className="panel-head">
          <div>
            <h2>{title}</h2>
            {description && <p>{description}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className={flush ? '' : 'panel-body'}>{children}</div>
    </section>
  );
}
export function Details({ items }) {
  return (
    <dl className="details">
      {items.filter(Boolean).map(([label, value, wide]) => (
        <div key={label} className={wide ? 'wide' : ''}>
          <dt>{label}</dt>
          <dd>{value === '' || value == null ? '—' : value}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Timeline({ items }) {
  return (
    <ol className="timeline">
      {items.map(({ id, title, time, note, state = 'done' }, i) => (
        <li key={id ?? i} className={state}>
          <strong>{title}</strong>
          {time && <time>{time}</time>}
          {note && <p>{note}</p>}
        </li>
      ))}
    </ol>
  );
}
