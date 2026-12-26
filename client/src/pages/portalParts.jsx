import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ActionForm } from '../components/ActionForm';
import { ErrorState, Loading, PageHeader } from '../components/common';
import { useApi } from '../hooks/useApi';
import { useLive } from '../hooks/useLive';
import { useAuth } from '../store/auth';
/** Live figures of a portal dashboard. Only figures the API sent are drawn. */
export function Figures({ items, counts }) {
  return (
    <section className="kpis portal-kpis" aria-label="Key figures">
      {items
        .filter((i) => counts[i.key] !== undefined)
        .map(({ key, label, to, icon: Icon, alert }) => (
          <Link
            key={key}
            to={to}
            className={`kpi ${alert && counts[key] ? 'alert' : ''}`}
          >
            <span className="kpi-label">
              <Icon size={15} />
              {label}
            </span>
            <strong>{counts[key]}</strong>
          </Link>
        ))}
    </section>
  );
}
/** Loads one portal's data, keeps it fresh and hosts the forms opened from it. */
export function PortalPage({ path, title, description, actions, children }) {
  const { data, error, reload } = useApi(path);
  const [action, setAction] = useState(null);
  const user = useAuth((s) => s.user);
  useLive(reload);
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) reload();
    }, 30000);
    return () => clearInterval(timer);
  }, [reload]);
  if (!data)
    return error ? (
      <ErrorState message={error} retry={reload} />
    ) : (
      <Loading rows={8} />
    );
  return (
    <>
      <PageHeader
        title={typeof title === 'function' ? title(user) : title}
        description={description}
      >
        {actions?.(setAction)}
      </PageHeader>
      {children({ data, reload, run: setAction })}
      {action && (
        <ActionForm
          action={action}
          onClose={() => setAction(null)}
          onSaved={reload}
        />
      )}
    </>
  );
}
