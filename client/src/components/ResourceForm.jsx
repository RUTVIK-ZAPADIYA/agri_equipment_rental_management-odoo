import { FormSheet } from './form/FormSheet';
import { toPayload } from './form/rules';
import { LocationFields, VillagePicker } from './LocationFields';
import { EmployeeLink } from './EmployeeLink';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
const textual = ['text', 'textarea', 'email', 'tel', undefined];
const referenceId = (value) =>
  Array.isArray(value) ? value.map((v) => v._id || v) : value?._id || value;
const locationKeys = ['state', 'district', 'name'];
/** Extra behaviour for fields that need more than a plain input. */
function special(resource, field, record) {
  if (field.type === 'password')
    return {
      minLength: undefined,
      check: (v) => (isStrongPassword(v) ? '' : passwordRequirement),
    };
  // The account opens the bookings and bills of this customer.
  if (resource === 'users' && field.key === 'farmer')
    return { when: (v) => v.role === 'Farmer' };
  if (resource === 'users' && field.key === 'employee')
    return {
      when: (v) => !['Owner', 'Farmer'].includes(v.role),
      render: ({ values, errors, onChange }) => (
        <EmployeeLink
          value={values.employee}
          role={values.role}
          error={errors.employee}
          onChange={(next) => onChange('employee', next)}
        />
      ),
    };
  if (resource === 'villages' && locationKeys.includes(field.key))
    // One control edits all three values; each is still validated on its own.
    return field.key !== 'name'
      ? { inline: true }
      : {
          render: ({ values, errors, onChange }) => (
            <LocationFields
              location={values}
              errors={errors}
              onChange={(next) =>
                locationKeys.forEach((key) => {
                  if (next[key] !== values[key]) onChange(key, next[key]);
                })
              }
            />
          ),
        };
  if (field.reference === 'villages')
    return {
      check: (v) =>
        typeof v === 'object' && locationKeys.some((key) => !v[key]?.trim())
          ? 'Choose a state, district and village.'
          : '',
      render: ({ values, errors, onChange }) => (
        <VillagePicker
          value={values[field.key]}
          initial={record?.[field.key]}
          error={errors[field.key]}
          onChange={(next) => onChange(field.key, next)}
        />
      ),
    };
  return {};
}
/** `preset` starts a new record; `fixed` is sent with it but not shown. */
export function ResourceForm({
  resource,
  config,
  record,
  preset,
  fixed,
  onClose,
  onSaved,
}) {
  const toast = useToasts((s) => s.add);
  // A linked employee record stays linked; only unlinked accounts offer the choice.
  const source = config.fields.filter(
    (f) => !(resource === 'users' && f.key === 'employee' && record?.employee),
  );
  const fields = source.map((field) => ({
    ...field,
    required: field.required || (!record && field.requiredOnCreate),
    ...(field.reference
      ? {
          resource: field.reference,
          type: field.type || 'reference',
          initial: (record || preset)?.[field.key],
        }
      : {}),
    // The API needs a reason whenever a saved price changes.
    ...(field.key === 'rateReason'
      ? {
          minLength: 3,
          when: (v) =>
            Boolean(record) &&
            Math.round(Number(v.currentRatePaise) * 100) !==
              record.currentRatePaise,
          required: true,
        }
      : {}),
    ...special(resource, field, record || preset),
  }));
  const initial = Object.fromEntries(
    source.map((field) => {
      let value = (record || preset)?.[field.key] ?? field.default ?? '';
      if (field.type === 'money' && value !== '') value /= 100;
      if (field.type === 'date' && value) value = value.slice(0, 10);
      if (field.reference) value = referenceId(value);
      return [field.key, value];
    }),
  );
  async function save(values) {
    const payload = {};
    for (const field of source) {
      if (
        resource === 'users' &&
        ((field.key === 'employee' &&
          ['Owner', 'Farmer'].includes(values.role)) ||
          (field.key === 'farmer' && values.role !== 'Farmer'))
      )
        continue;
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
    else await api.post(`/${resource}`, { ...payload, ...fixed });
    toast(
      `${config.singular[0].toUpperCase() + config.singular.slice(1)} ${record ? 'updated' : 'created'}.`,
    );
    onSaved?.();
  }
  return (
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
  );
}
