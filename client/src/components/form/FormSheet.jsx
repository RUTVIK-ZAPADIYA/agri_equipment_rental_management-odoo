import { useRef, useState } from 'react';
import { Sheet } from '../ui/sheet';
import { Button } from '../ui/button';
import { ConfirmDialog } from '../ConfirmDialog';
import { FormFields } from './FormFields';
import { focusFirstError, serverErrors, validate } from './rules';
import { errorMessage } from '../../utils/format';
/** Side-panel form: validation, server errors, busy state and a guard for unsaved changes. */
export function FormSheet({
  title,
  description,
  fields,
  initial,
  submitLabel,
  onSubmit,
  onClose,
  children,
  onChange,
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const form = useRef(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  const close = () => {
    if (busy) return;
    if (dirty) setLeaving(true);
    else onClose();
  };
  function change(key, value) {
    setErrors((e) => ({ ...e, [key]: undefined }));
    setValues((old) => {
      const next = { ...old, [key]: value };
      return onChange ? onChange(next, key) : next;
    });
  }
  async function submit(event) {
    event.preventDefault();
    const found = validate(fields, values);
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return focusFirstError(form.current);
    setBusy(true);
    try {
      await onSubmit(values);
      onClose();
    } catch (err) {
      setErrors(serverErrors(err));
      setError(errorMessage(err));
      focusFirstError(form.current);
      setBusy(false);
    }
  }
  return (
    <Sheet
      title={title}
      description={description}
      onClose={close}
      footer={
        <>
          <Button
            type="button"
            variant="outline"
            onClick={close}
            disabled={busy}
          >
            Cancel
          </Button>
          <Button type="submit" form="sheet-form" disabled={busy}>
            {busy ? 'Saving…' : submitLabel}
          </Button>
        </>
      }
    >
      <form id="sheet-form" ref={form} onSubmit={submit} noValidate>
        <FormFields
          fields={fields}
          values={values}
          errors={errors}
          onChange={change}
        />
        {children?.(values)}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </form>
      {leaving && (
        <ConfirmDialog
          title="Discard your changes?"
          description="What you entered in this form has not been saved."
          confirm="Discard"
          cancel="Keep editing"
          destructive
          onConfirm={onClose}
          onClose={() => setLeaving(false)}
        />
      )}
    </Sheet>
  );
}
