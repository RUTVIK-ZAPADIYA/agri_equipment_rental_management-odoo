import {
  AlertCircle,
  CheckCircle2,
  Search,
  X,
  Inbox,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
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
      <AlertCircle size={30} />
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
  action,
}) {
  return (
    <div className="empty-state">
      <span className="empty-icon">
        <Inbox size={25} />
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
      <Search size={17} />
      <input
        aria-label={placeholder}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && (
        <button aria-label="Clear search" onClick={() => onChange('')}>
          <X size={15} />
        </button>
      )}
    </div>
  );
}
export function Pagination({ pagination, onChange }) {
  const { page, pages, total, limit } = pagination;
  return (
    <div className="pagination">
      <span>
        {total
          ? `${(page - 1) * limit + 1}–${Math.min(page * limit, total)} of ${total} records`
          : '0 records'}
      </span>
      <div>
        <Button
          size="icon"
          variant="outline"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          <ChevronLeft size={16} />
        </Button>
        <span>
          Page {page} of {pages}
        </span>
        <Button
          size="icon"
          variant="outline"
          aria-label="Next page"
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
        >
          <ChevronRight size={16} />
        </Button>
      </div>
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
export function FieldInput({ label, error, required, children }) {
  return (
    <label className="form-field">
      <span>
        {label}
        {required && <span className="required"> *</span>}
      </span>
      {children}
      {error && <small className="field-error">{error}</small>}
    </label>
  );
}
