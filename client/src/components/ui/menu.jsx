import * as M from '@radix-ui/react-dropdown-menu';
import * as P from '@radix-ui/react-popover';
import * as T from '@radix-ui/react-tooltip';
import { Check } from 'lucide-react';
export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export function MenuContent({ children, label, ...props }) {
  return (
    <M.Portal>
      <M.Content
        className="menu"
        sideOffset={6}
        align="end"
        collisionPadding={10}
        {...props}
      >
        {label && <M.Label className="menu-label">{label}</M.Label>}
        {children}
      </M.Content>
    </M.Portal>
  );
}
export function MenuItem({ icon: Icon, children, tone, hint, ...props }) {
  return (
    <M.Item className={`menu-item ${tone || ''}`} {...props}>
      {Icon && <Icon size={16} />}
      <span>{children}</span>
      {hint && <kbd>{hint}</kbd>}
    </M.Item>
  );
}
export function MenuCheck({ children, ...props }) {
  return (
    <M.CheckboxItem
      className="menu-item"
      onSelect={(e) => e.preventDefault()}
      {...props}
    >
      <span className="menu-tick">
        <M.ItemIndicator>
          <Check size={13} />
        </M.ItemIndicator>
      </span>
      <span>{children}</span>
    </M.CheckboxItem>
  );
}
export const MenuSeparator = () => <M.Separator className="menu-line" />;

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverClose = P.Close;
export function PopoverContent({ children, className = '', ...props }) {
  return (
    <P.Portal>
      <P.Content
        className={`popover ${className}`}
        sideOffset={6}
        align="end"
        collisionPadding={10}
        {...props}
      >
        {children}
      </P.Content>
    </P.Portal>
  );
}

export const TooltipProvider = T.Provider;
export function Tip({ label, side = 'bottom', children }) {
  if (!label) return children;
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          className="tooltip"
          side={side}
          sideOffset={6}
          collisionPadding={8}
        >
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
