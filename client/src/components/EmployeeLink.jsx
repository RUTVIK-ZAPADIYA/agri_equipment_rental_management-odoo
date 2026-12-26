import { useState } from 'react';
import { FieldInput } from './common';
import { ReferenceSelect } from './ReferenceSelect';
/** Operators and mechanics get an employee record by themselves; one can be chosen instead. */
export function EmployeeLink({ value, role, error, onChange }) {
  const automatic = ['Operator', 'Mechanic'].includes(role);
  const [choice, setChoice] = useState('auto');
  return (
    <>
      <FieldInput
        label="Employee record"
        hint={
          automatic
            ? 'Work is assigned through this record. The one with the same phone number is used, or a new one is made.'
            : 'Only needed for attendance and wages.'
        }
      >
        <select
          value={choice}
          onChange={(e) => {
            setChoice(e.target.value);
            onChange('');
          }}
        >
          <option value="auto">{automatic ? 'Automatic' : 'None'}</option>
          <option value="existing">Link an existing employee</option>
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
