import { Fragment, useState } from 'react';
import { FieldInput } from '../common';
import { ReferenceSelect } from '../ReferenceSelect';
import { blank, needs, numeric, visibleFields } from './rules';
function Control({ field, value, values, onChange, error }) {
  const { type = 'text', key, label } = field;
  if (type === 'reference' || type === 'multiselect')
    return (
      <ReferenceSelect
        resource={field.resource}
        params={field.params?.(values)}
        label={label}
        value={value}
        initial={field.initial}
        multiple={type === 'multiselect'}
        invalid={Boolean(error)}
        onChange={onChange}
      />
    );
  if (type === 'select')
    return (
      <select value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
        {(blank(value) || !needs(field, values)) && (
          <option value="">Select…</option>
        )}
        {field.options.map((o) => {
          const [id, text] = Array.isArray(o) ? o : [o, o];
          return (
            <option key={id} value={id}>
              {text}
            </option>
          );
        })}
      </select>
    );
  if (type === 'textarea')
    return (
      <textarea
        rows={3}
        maxLength={field.max || 500}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
      />
    );
  if (type === 'checkbox')
    return (
      <input
        type="checkbox"
        checked={Boolean(value)}
        onChange={(e) => onChange(e.target.checked)}
      />
    );
  return (
    <input
      name={key}
      type={numeric(type) ? 'number' : type}
      inputMode={numeric(type) ? 'decimal' : undefined}
      value={value ?? ''}
      min={numeric(type) ? (field.min ?? 0) : undefined}
      step={type === 'money' ? '0.01' : numeric(type) ? 'any' : undefined}
      maxLength={type === 'password' ? 72 : field.max || 500}
      placeholder={field.placeholder}
      autoComplete={type === 'password' ? 'new-password' : 'off'}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
/** Rarely needed fields (`more: true`) wait behind one line below the form. */
export function FormFields({ fields, values, errors = {}, onChange }) {
  const shown = visibleFields(fields, values);
  const extra = shown.filter((f) => f.more);
  const usual = (f) => (f.type === 'checkbox' ? false : (f.default ?? ''));
  const [filled] = useState(() =>
    extra.some((f) => !blank(values[f.key]) && values[f.key] !== usual(f)),
  );
  const show = (list) => (
    <Sections {...{ values, errors, onChange }} fields={list} />
  );
  return (
    <>
      {show(shown.filter((f) => !f.more))}
      {extra.length > 0 && (
        <details
          className="more-fields"
          open={filled || extra.some((f) => errors[f.key])}
        >
          <summary>More details (optional)</summary>
          {show(extra)}
        </details>
      )}
    </>
  );
}
function Sections({ fields, values, errors, onChange }) {
  const sections = [];
  for (const field of fields) {
    const title = field.section || '';
    let group = sections.find((s) => s.title === title);
    if (!group) sections.push((group = { title, fields: [] }));
    if (!field.inline) group.fields.push(field);
  }
  return sections.map(({ title, fields: list }) => (
    <fieldset className="form-section" key={title}>
      {title && <legend>{title}</legend>}
      <div className="form-grid">
        {list.map((field) => {
          // Fields such as locations draw their own labelled controls.
          if (field.render)
            return (
              <Fragment key={field.key}>
                {field.render({ values, errors, onChange })}
              </Fragment>
            );
          const props = {
            label: field.label,
            required: needs(field, values),
            error: errors[field.key],
            hint: field.hint,
          };
          const control = Control({
            field,
            values,
            value: values[field.key],
            error: errors[field.key],
            onChange: (v) => onChange(field.key, v),
          });
          return (
            <div
              key={field.key}
              className={
                field.wide || ['textarea', 'multiselect'].includes(field.type)
                  ? 'wide'
                  : ''
              }
            >
              <FieldInput {...props}>{control}</FieldInput>
            </div>
          );
        })}
      </div>
    </fieldset>
  ));
}
