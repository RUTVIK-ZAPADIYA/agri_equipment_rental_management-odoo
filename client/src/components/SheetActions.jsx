import { MoreHorizontal } from 'lucide-react';
import { Button } from './ui/button';
import { Menu, MenuContent, MenuItem, MenuTrigger } from './ui/menu';
/** The next step as a button, one more beside it, and everything else in a menu. */
export function SheetActions({ actions }) {
  if (!actions.length) return null;
  const main = actions.find((a) => a.primary);
  const others = actions.filter((a) => a !== main);
  const beside = others.length > 2 ? others.slice(0, 1) : others;
  const rest = others.slice(beside.length);
  const button = (a) => (
    <Button
      key={a.label}
      variant={a === main ? 'default' : 'outline'}
      onClick={a.onSelect}
    >
      {a.icon && <a.icon size={16} />}
      {a.label}
    </Button>
  );
  return (
    <>
      {rest.length > 0 && (
        <Menu>
          <MenuTrigger asChild>
            <Button variant="outline" className="sheet-more">
              <MoreHorizontal size={16} />
              More
            </Button>
          </MenuTrigger>
          <MenuContent align="start" side="top">
            {rest.map((a) => (
              <MenuItem
                key={a.label}
                icon={a.icon}
                tone={a.tone}
                onSelect={a.onSelect}
              >
                {a.label}
              </MenuItem>
            ))}
          </MenuContent>
        </Menu>
      )}
      {[...beside].reverse().map(button)}
      {main && button(main)}
    </>
  );
}
