import { LocationFields, VillagePicker } from './LocationFields';
import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
import { Button } from './ui/button';
import { FieldInput } from './common';
import { ReferenceSelect } from './ReferenceSelect';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import { useToasts } from '../store/toasts';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
export function ResourceForm({ resource, config, record, onClose, onSaved }) {
  const [values, setValues] = useState(() =>
    Object.fromEntries(
      config.fields.map((field) => {
        let value = record?.[field.key] ?? field.default ?? '';
        if (field.type === 'money' && value !== '') value /= 100;
        if (field.type === 'date' && value) value = value.slice(0, 10);
        if (field.reference)
          value = Array.isArray(value)
            ? value.map((v) => v._id || v)
            : value?._id || value;
        return [field.key, value];
      }),
    ),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errors, setErrors] = useState({});
  const addToast = useToasts((s) => s.add);
  const update = (key, value) => setValues((v) => ({ ...v, [key]: value }));
  async function submit(event) {
    event.preventDefault();
    const weakPassword = config.fields.find(
      (field) =>
        field.type === 'password' &&
        values[field.key] &&
        !isStrongPassword(values[field.key]),
    );
    if (weakPassword) {
      setErrors({ [weakPassword.key]: passwordRequirement });
      return;
    }
    setBusy(true);
    setError('');
    setErrors({});
    const payload = {};
    for (const field of config.fields) {
      const value = values[field.key];
      if (value === '' || value === undefined) {
        if (record && field.nullable) payload[field.key] = null;
        else if (
          record &&
          ['text', 'textarea', 'email', 'tel', undefined].includes(
            field.type,
          ) &&
          !field.required &&
          !field.reference &&
          field.key !== 'rateReason'
        )
          payload[field.key] = '';
        continue;
      }
      payload[field.key] =
        field.type === 'money'
          ? Math.round(Number(value) * 100)
          : field.type === 'number'
            ? Number(value)
            : value;
    }
    try {
      if (record) await api.patch(`/${resource}/${record._id}`, payload);
      else await api.post(`/${resource}`, payload);
      addToast(
        `${config.singular[0].toUpperCase() + config.singular.slice(1)} ${record ? 'updated' : 'created'}.`,
      );
      onSaved();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setErrors(
        Object.fromEntries(
          (err.response?.data?.error?.details || []).map((e) => [
            e.field,
            e.message,
          ]),
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        <DialogTitle className="dialog-title">
          {record ? 'Edit' : 'Add'} {config.singular}
        </DialogTitle>
        <DialogDescription className="dialog-description">
          Keep your records accurate and up to date.
        </DialogDescription>
        <form onSubmit={submit}>
          <div className="form-grid">
            {resource === 'villages' && (
              <LocationFields
                location={values}
                errors={errors}
                onChange={(changes) => setValues((v) => ({ ...v, ...changes }))}
              />
            )}
            {config.fields
              .filter(
                (field) =>
                  resource !== 'villages' ||
                  !['name', 'state', 'district'].includes(field.key),
              )
              .map((field) =>
                field.reference === 'villages' ? (
                  <VillagePicker
                    key={field.key}
                    value={values[field.key]}
                    initial={record?.village}
                    error={errors.village}
                    onChange={(v) => update(field.key, v)}
                  />
                ) : (
                  <FieldInput
                    key={field.key}
                    label={field.label}
                    required={
                      field.required || (!record && field.requiredOnCreate)
                    }
<<<<<<< HEAD
                    min={
                      ['money', 'number'].includes(field.type) ? 0 : undefined
                    }
                    step={
                      ['money', 'number'].includes(field.type)
                        ? 'any'
                        : undefined
                    }
                    maxLength={field.type === 'password' ? 72 : 500}
                    aria-invalid={
                      field.type === 'password' &&
                      Boolean(values[field.key]) &&
                      !isStrongPassword(values[field.key])
                    }
                    autoComplete={
                      field.type === 'password' ? 'new-password' : undefined
                    }
                  />
                )}
                {field.type === 'password' && values[field.key] && (
                  <small
                    role="status"
                    className={
                      !isStrongPassword(values[field.key])
                        ? 'password-warning'
                        : undefined
                    }
                  >
                    {isStrongPassword(values[field.key])
                      ? 'Strong password.'
                      : passwordRequirement}
                  </small>
                )}
                {field.hint && <small>{field.hint}</small>}
              </FieldInput>
            ))}
=======
                    error={errors[field.key]}
                  >
                    {field.reference ? (
                      <ReferenceSelect
                        resource={field.reference}
                        label={field.label}
                        value={values[field.key]}
                        initial={record?.[field.key]}
                        onChange={(v) => update(field.key, v)}
                        required={field.required}
                        multiple={field.type === 'multiselect'}
                      />
                    ) : field.type === 'select' ? (
                      <select
                        value={values[field.key]}
                        onChange={(e) => update(field.key, e.target.value)}
                        required={field.required}
                      >
                        {field.options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </select>
                    ) : field.type === 'textarea' ? (
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={values[field.key]}
                        onChange={(e) => update(field.key, e.target.value)}
                      />
                    ) : (
                      <input
                        type={
                          field.type === 'money'
                            ? 'number'
                            : field.type || 'text'
                        }
                        value={
                          field.type === 'checkbox'
                            ? undefined
                            : values[field.key]
                        }
                        checked={
                          field.type === 'checkbox'
                            ? Boolean(values[field.key])
                            : undefined
                        }
                        onChange={(e) =>
                          update(
                            field.key,
                            field.type === 'checkbox'
                              ? e.target.checked
                              : e.target.value,
                          )
                        }
                        required={
                          field.required || (!record && field.requiredOnCreate)
                        }
                        min={
                          ['money', 'number'].includes(field.type)
                            ? 0
                            : undefined
                        }
                        step={
                          ['money', 'number'].includes(field.type)
                            ? 'any'
                            : undefined
                        }
                        maxLength={field.type === 'password' ? 72 : 500}
                        minLength={field.type === 'password' ? 12 : undefined}
                        autoComplete={
                          field.type === 'password' ? 'new-password' : undefined
                        }
                      />
                    )}
                    {field.hint && <small>{field.hint}</small>}
                  </FieldInput>
                ),
              )}
>>>>>>> b58abba530b855929a918b479343618e69a8ecee
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy}>
              {busy
                ? 'Saving…'
                : record
                  ? 'Save changes'
                  : `Add ${config.singular}`}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
