import { FormSheet } from './form/FormSheet';
import { toPayload } from './form/rules';
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
const textual = ['text', 'textarea', 'email', 'tel', undefined];
const referenceId = (value) =>
  Array.isArray(value) ? value.map((v) => v._id || v) : value?._id || value;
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
  async function save(values) {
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
