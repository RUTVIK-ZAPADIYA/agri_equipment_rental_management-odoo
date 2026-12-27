import { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Button } from './ui/button';
import { FormFields } from './form/FormFields';
import {
  focusFirstError,
  serverErrors,
  toPayload,
  validate,
  visibleFields,
} from './form/rules';
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
import { useAuth } from '../store/auth';
import { errorMessage } from '../utils/format';
// Actions describe fields as tuples: [key, label, type, options or resource, optional, extra].
function toField(
  [key, label, type = 'text', options, optional, extra],
  action,
) {
  const field = { key, label, type, required: !optional, ...extra };
  if (type === 'select') field.options = options;
  if (type === 'reference') {
    field.resource = options;
    if (['/operations/allocate', '/operations/reassign'].includes(action.url)) {
      // Only machines and operators that are free for this booking and travel time.
      field.resource = 'operations/available';
      field.params = (values) => ({
        kind: key === 'employee' ? 'operator' : 'equipment',
        booking: action.data.booking,
        travelMinutes: values.travelMinutes || 0,
      });
    }
  }
  return field;
}
export function ActionForm({ action, onClose, onSaved }) {
  const [values, setValues] = useState(action.initial || {});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const [key] = useState(() => crypto.randomUUID());
  const form = useRef(null);
  const toast = useToasts((s) => s.add);
  const can = useAuth((s) => s.can);
  const fields = (action.fields || []).map((f) => {
    const field = toField(f, action);
    // Conditions may also depend on what this person is allowed to do.
    return field.when
      ? { ...field, when: (values) => f.at(-1).when(values, can) }
      : field;
  });
  function change(name, value) {
    setErrors((e) => ({ ...e, [name]: undefined }));
    // Changing the travel time changes who is free, so clear earlier choices.
    setValues((old) =>
      name === 'travelMinutes'
        ? { travelMinutes: value }
        : { ...old, [name]: value },
    );
  }
  async function submit(e) {
    e.preventDefault();
    const found = validate(fields, values);
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return focusFirstError(form.current);
    setBusy(true);
    try {
      const body = { ...action.data };
      for (const field of visibleFields(fields, values)) {
        const v = values[field.key];
        if (v === undefined || v === '') continue;
        body[field.key] = toPayload(field, v);
      }
      if (action.idempotent) body.idempotencyKey = key;
      await api.post(action.url, body);
      toast(action.success || 'Saved.');
      onSaved();
      onClose();
    } catch (err) {
      const byField = serverErrors(err);
      const known = fields.some((f) => byField[f.key]);
      setErrors(byField);
      setError(
        known
          ? errorMessage(err)
          : Object.entries(byField)
              .map(([name, message]) => name + ' · ' + message)
              .join(' ') || errorMessage(err),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle className="dialog-title">{action.title}</DialogTitle>
        <DialogDescription className="dialog-description">
          {action.description || 'Review the details and confirm.'}
        </DialogDescription>
        <form onSubmit={submit} ref={form} noValidate>
          <FormFields
            fields={fields}
            values={values}
            errors={errors}
            onChange={change}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button disabled={busy}>{busy ? 'Saving…' : 'Confirm'}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
