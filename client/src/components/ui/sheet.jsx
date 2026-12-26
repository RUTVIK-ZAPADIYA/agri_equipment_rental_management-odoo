import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { ExitGhost } from './ExitGhost';
import { keepOpenForPicker } from '../../utils/escape';
// Side panel used for record details and long forms.
export function Sheet({
  title,
  description,
  badge,
  wide,
  footer,
  children,
  onClose,
}) {
  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="overlay sheet-overlay">
          <ExitGhost />
        </DialogPrimitive.Overlay>
        <DialogPrimitive.Content
          onEscapeKeyDown={keepOpenForPicker}
          className={`sheet ${wide ? 'wide' : ''}`}
          {...(description ? {} : { 'aria-describedby': undefined })}
        >
          <header className="sheet-head">
            <div>
              <DialogPrimitive.Title>{title}</DialogPrimitive.Title>
              {description && (
                <DialogPrimitive.Description>
                  {description}
                </DialogPrimitive.Description>
              )}
            </div>
            {badge}
            <DialogPrimitive.Close
              className="icon-btn"
              aria-label="Close panel"
            >
              <X size={18} />
            </DialogPrimitive.Close>
          </header>
          <div className="sheet-body">{children}</div>
          {footer && <footer className="sheet-foot">{footer}</footer>}
          <ExitGhost to="slide" />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
