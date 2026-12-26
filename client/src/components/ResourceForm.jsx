<<<<<<< HEAD
import { FormSheet } from './form/FormSheet';
import { toPayload } from './form/rules';
=======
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
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
<<<<<<< HEAD
const textual = ['text', 'textarea', 'email', 'tel', undefined];
const referenceId = (value) =>
  Array.isArray(value) ? value.map((v) => v._id || v) : value?._id || value;
=======
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
export function ResourceForm({ resource, config, record, onClose, onSaved }) {
  const toast = useToasts((s) => s.add);
  const fields = config.fields.map((field) => ({
    ...field,
    required: field.required || (!record && field.requiredOnCreate),
    ...(field.reference
      ? {
          resource: field.reference,
          type: field.type || 'reference',
          initial: record?.[field.key],
        }
      : {}),
    // The API needs a reason whenever a saved price changes.
    ...(field.key === 'rateReason'
      ? {
          minLength: 3,
          when: (v) =>
            Boolean(record) &&
            (Math.round(Number(v.currentRatePaise) * 100) !==
              record.currentRatePaise ||
              v.unit !== record.unit),
          required: true,
        }
      : {}),
  }));
  const initial = Object.fromEntries(
    config.fields.map((field) => {
      let value = record?.[field.key] ?? field.default ?? '';
      if (field.type === 'money' && value !== '') value /= 100;
      if (field.type === 'date' && value) value = value.slice(0, 10);
      if (field.reference) value = referenceId(value);
      return [field.key, value];
    }),
  );
<<<<<<< HEAD
  async function save(values) {
=======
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
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
    const payload = {};
    for (const field of config.fields) {
      const value = values[field.key];
      if (value === '' || value === undefined) {
        if (record && field.nullable) payload[field.key] = null;
        else if (
          record &&
          textual.includes(field.type) &&
          !field.required &&
          !field.reference &&
          field.key !== 'rateReason'
        )
          payload[field.key] = '';
        continue;
      }
      payload[field.key] = toPayload(field, value);
    }
    if (record) await api.patch(`/${resource}/${record._id}`, payload);
    else await api.post(`/${resource}`, payload);
    toast(
      `${config.singular[0].toUpperCase() + config.singular.slice(1)} ${record ? 'updated' : 'created'}.`,
    );
    onSaved?.();
  }
  return (
<<<<<<< HEAD
    <FormSheet
      title={`${record ? 'Edit' : 'Add'} ${config.singular}`}
      description={
        record
          ? record.name || record.identifier
          : 'Fields marked * are required.'
      }
      fields={fields}
      initial={initial}
      submitLabel={record ? 'Save changes' : `Add ${config.singular}`}
      onSubmit={save}
      onClose={onClose}
    />
=======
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
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
  );
}
