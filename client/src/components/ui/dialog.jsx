import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { ExitGhost } from './ExitGhost';
import { keepOpenForPicker } from '../../utils/escape';
import { cn } from '../../utils/cn';
export const Dialog = DialogPrimitive.Root;
export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
export function DialogContent({ className, children, ...props }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="overlay fixed inset-0 z-50 bg-black/40">
        <ExitGhost />
      </DialogPrimitive.Overlay>
      <DialogPrimitive.Content
        onEscapeKeyDown={keepOpenForPicker}
        className={cn(
          'dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 -translate-y-1/2 rounded-xl border bg-background p-6 shadow-xl max-h-[90dvh] overflow-y-auto',
          className,
        )}
        {...props}
      >
        {children}
        <DialogPrimitive.Close
          className="absolute right-4 top-4 rounded p-1 text-muted-foreground hover:bg-accent"
          aria-label="Close dialog"
        >
          <X size={18} />
        </DialogPrimitive.Close>
        <ExitGhost to="shrink" />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
