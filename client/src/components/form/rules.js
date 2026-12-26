export const numeric = (type) => type === 'number' || type === 'money';
export const visibleFields = (fields, values) =>
  fields.filter((f) => !f.when || f.when(values));
export const needs = (field, values) =>
  typeof field.required === 'function'
    ? field.required(values)
    : Boolean(field.required);
export const blank = (v) => v === undefined || v === null || v === '';
/** Client-side checks give instant feedback; the API stays the authority. */
export function validate(fields, values) {
  const errors = {};
  for (const f of visibleFields(fields, values)) {
    const v = values[f.key];
    if (blank(v)) {
      if (needs(f, values))
        errors[f.key] = `${f.label.replace(' (₹)', '')} is required.`;
      continue;
    }
    if (
      numeric(f.type) &&
      (Number.isNaN(Number(v)) || Number(v) < (f.min ?? 0))
    )
      errors[f.key] = `Enter ${f.min ?? 0} or more.`;
    if (f.type === 'email' && !/^\S+@\S+\.\S+$/.test(v))
      errors[f.key] = 'Enter a valid email address.';
    if (f.type === 'tel' && !/^\+?[\d ()-]{7,20}$/.test(v))
      errors[f.key] = 'Enter a valid phone number.';
    if (f.minLength && String(v).length < f.minLength)
      errors[f.key] = `Use at least ${f.minLength} characters.`;
    const custom = f.check?.(v, values);
    if (custom) errors[f.key] = custom;
  }
  return errors;
}
export const serverErrors = (error) =>
  Object.fromEntries(
    (error.response?.data?.error?.details || []).map((d) => [
      d.field,
      d.message,
    ]),
  );
export function toPayload(field, value) {
  if (field.type === 'money') return Math.round(Number(value) * 100);
  if (field.type === 'number') return Number(value);
  if (field.type === 'datetime-local') return new Date(value).toISOString();
  return value;
}
export function focusFirstError(form) {
  requestAnimationFrame(() =>
    form?.querySelector('[aria-invalid="true"]')?.focus(),
  );
}
