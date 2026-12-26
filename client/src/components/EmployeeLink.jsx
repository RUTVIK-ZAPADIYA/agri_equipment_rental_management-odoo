import { useState } from 'react';
import { FieldInput } from './common';
import { ReferenceSelect } from './ReferenceSelect';
/** Connects a sign-in to a person: a new employee record, an existing one, or neither yet. */
export function EmployeeLink({ value, role, error, onChange }) {
  const [choice, setChoice] = useState(value === 'new' ? 'new' : 'later');
  return (
    <>
      <FieldInput
        label="Employee record"
        hint="Operators and mechanics need one before work can be assigned to them."
      >
        <select
          value={choice}
          onChange={(e) => {
            setChoice(e.target.value);
            onChange(e.target.value === 'new' ? 'new' : '');
          }}
        >
          <option value="later">Leave unlinked</option>
          <option value="existing">Link an existing employee</option>
          <option value="new">Create one from these details</option>
        </select>
      </FieldInput>
      {choice === 'existing' && (
        <FieldInput label={`Existing ${role.toLowerCase()}`} error={error}>
          <ReferenceSelect
            resource="operations/employees"
            label="Employee"
            value={value}
            invalid={Boolean(error)}
            onChange={onChange}
          />
        </FieldInput>
      )}
    </>
  );
}
