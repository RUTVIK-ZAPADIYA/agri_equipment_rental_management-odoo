import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Button } from './ui/button';
export function ConfirmDialog({
  title,
  description,
  confirm = 'Confirm',
  cancel = 'Cancel',
  destructive,
  onConfirm,
  onClose,
}) {
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      // The caller has reported the failure; keep the dialog open to retry.
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogTitle className="dialog-title">{title}</DialogTitle>
        <DialogDescription className="dialog-description">
          {description}
        </DialogDescription>
        <div className="dialog-actions">
          <Button variant="outline" disabled={busy} onClick={onClose}>
            {cancel}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            disabled={busy}
            onClick={run}
          >
            {busy ? 'Working…' : confirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
