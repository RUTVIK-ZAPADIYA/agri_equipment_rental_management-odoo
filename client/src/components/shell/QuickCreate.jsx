import { useNavigate } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { quickActions } from '../../navigation/nav';
import { useAuth } from '../../store/auth';
import { Button } from '../ui/button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '../ui/menu';
/** One place on the dashboard to start any record. Other pages have their own button. */
export function QuickCreate() {
  const navigate = useNavigate();
  const can = useAuth((s) => s.can);
  const actions = quickActions.filter((a) => can(a.permission));
  if (!actions.length) return null;
  return (
    <Menu>
      <MenuTrigger asChild>
        <Button>
          <Plus size={16} />
          Create
        </Button>
      </MenuTrigger>
      <MenuContent>
        {actions.map((a) => (
          <MenuItem key={a.to} icon={a.icon} onSelect={() => navigate(a.to)}>
            {a.label}
          </MenuItem>
        ))}
      </MenuContent>
    </Menu>
  );
}
