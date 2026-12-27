import { useLocation, useNavigate } from 'react-router-dom';
import { currentItem, navigationFor } from '../../navigation/nav';
import { useAuth } from '../../store/auth';
import { Tabs } from '../ui/tabs';
/** Tabs between pages that share one navigation entry, such as farmers and villages. */
export function SectionTabs() {
  const location = useLocation();
  const navigate = useNavigate();
  const can = useAuth((s) => s.can);
  const role = useAuth((s) => s.user.role);
  const current = currentItem(location, navigationFor(role, can));
  if (!current?.tabs) return null;
  return (
    <div className="page-tabs">
      <Tabs
        label={current.label}
        value={current.page.to}
        onChange={(to) => navigate(to)}
        items={current.tabs.map((t) => ({ id: t.to, label: t.label }))}
      />
    </div>
  );
}
