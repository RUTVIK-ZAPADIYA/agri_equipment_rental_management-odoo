import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { api } from '../../services/api';
import { kindOf } from '../../modules/notices';
import { ago, errorMessage } from '../../utils/format';
import { useToasts } from '../../store/toasts';
export function NoticeList({ notices, reload, onNavigate }) {
  const toast = useToasts((s) => s.add);
  async function mark(id) {
    try {
      await api.patch(`/notifications/${id}/read`);
      reload();
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }
  return (
    <ul className="notice-list">
      {notices.map((n) => {
        const kind = kindOf(n);
        // Newer messages name the page they are about.
        const to = n.path || kind.to;
        const body = (
          <>
            <strong>{n.title}</strong>
            <p>{n.message}</p>
            <small>
              {kind.label} · {ago(n.createdAt)}
            </small>
          </>
        );
        return (
          <li key={n._id} className={n.readAt ? 'read' : ''}>
            <span className="notice-icon">
              <kind.icon size={16} />
            </span>
            {to ? (
              <Link
                to={to}
                onClick={() => {
                  if (!n.readAt) mark(n._id);
                  onNavigate?.();
                }}
              >
                {body}
              </Link>
            ) : (
              <div>{body}</div>
            )}
            {!n.readAt && (
              <button
                type="button"
                className="icon-btn"
                aria-label={`Mark “${n.title}” as read`}
                title="Mark as read"
                onClick={() => mark(n._id)}
              >
                <Check size={15} />
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
export function AttentionList({ items, onNavigate }) {
  return (
    <ul className="attention">
      {items.map((a) => (
        <li key={a.id}>
          <Link to={a.to} onClick={onNavigate} className={a.tone}>
            <a.icon size={16} />
            <span>{a.label}</span>
            <strong>{a.count}</strong>
          </Link>
        </li>
      ))}
    </ul>
  );
}
