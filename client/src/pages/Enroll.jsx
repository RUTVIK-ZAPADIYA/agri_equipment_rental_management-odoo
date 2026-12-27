import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Check,
  Copy,
  Headset,
  RefreshCw,
  Tractor,
  UserCog,
  UserPlus,
  Wheat,
  Wrench,
} from 'lucide-react';
import { FieldInput, PageHeader, Panel } from '../components/common';
import { EmployeeLink } from '../components/EmployeeLink';
import { SectionTabs } from '../components/shell/SectionTabs';
import { FormFields } from '../components/form/FormFields';
import {
  focusFirstError,
  serverErrors,
  validate,
} from '../components/form/rules';
import { Button } from '../components/ui/button';
import { useAuth } from '../store/auth';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
const jobs = [
  ['Staff', Headset, 'Farmers, booking requests, inquiries and payments'],
  ['Operator', Tractor, 'Drives the machines and does field jobs on the phone'],
  ['Mechanic', Wrench, 'Repairs, services and spare parts'],
  ['Manager', UserCog, 'Runs daily work, dispatch, stock and reports'],
  ['Farmer', Wheat, 'A customer who cannot create an account alone'],
];
const fieldWork = (role) => ['Operator', 'Mechanic'].includes(role);
const pick = (letters) => {
  // Values past the last full round are skipped, so every letter is equally likely.
  const limit = 256 - (256 % letters.length);
  for (;;) {
    const [value] = crypto.getRandomValues(new Uint8Array(1));
    if (value < limit) return letters[value % letters.length];
  }
};
/** Easy to read out: no letters that look alike, in groups of four. */
export function newPassword() {
  const sets = [
    'ABCDEFGHJKLMNPQRSTUVWXYZ',
    'abcdefghjkmnpqrstuvwxyz',
    '23456789',
  ];
  const group = () =>
    [sets[0], sets[1], sets[1], sets[2]].map((set) => pick(set)).join('');
  return [group(), group(), group(), group()].join('-');
}
function PasswordField({ value, error, onChange }) {
  return (
    <div className="wide">
      <FieldInput
        label="First password"
        required
        error={error}
        hint="Give it to this person. They can choose their own with “Forgot password?” on the login page."
      >
        <input
          autoComplete="off"
          spellCheck={false}
          maxLength={72}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </FieldInput>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => onChange(newPassword())}
      >
        <RefreshCw size={14} />
        New password
      </Button>
    </div>
  );
}
const fieldsFor = (role) => [
  { key: 'name', label: 'Full name', required: true, max: 100 },
  {
    key: 'phone',
    label: 'Phone',
    type: 'tel',
    // Dispatch and wages find the person by this number.
    required: (v) => fieldWork(role) || v.employee === 'new',
  },
  {
    key: 'email',
    label: 'Email address',
    type: 'email',
    required: true,
    wide: true,
    hint: 'The sign-in code is sent here, so this person must be able to read it.',
  },
  {
    key: 'password',
    label: 'First password',
    required: true,
    check: (v) => (isStrongPassword(v) ? '' : passwordRequirement),
    render: ({ values, errors, onChange }) => (
      <PasswordField
        value={values.password}
        error={errors.password}
        onChange={(next) => onChange('password', next)}
      />
    ),
  },
  role === 'Farmer'
    ? {
        key: 'farmer',
        label: 'Farmer record',
        type: 'reference',
        resource: 'farmers',
        required: true,
        wide: true,
        hint: 'The account opens the bookings and bills of this farmer.',
      }
    : {
        key: 'employee',
        label: 'Employee record',
        render: ({ values, errors, onChange }) => (
          <EmployeeLink
            key={role}
            role={role}
            value={values.employee}
            error={errors.employee}
            onChange={(next) => onChange('employee', next)}
          />
        ),
      },
];
const empty = () => ({
  name: '',
  phone: '',
  email: '',
  password: newPassword(),
  farmer: '',
  employee: '',
});
/** The only moment the password can be read, so it is easy to pass on. */
function Enrolled({ person, onAgain }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const address = window.location.origin + '/login';
  const text = [
    `AgriDesk account for ${person.name} (${person.role})`,
    `Sign in: ${address}`,
    `Email: ${person.email}`,
    `Password: ${person.password}`,
    'A code is sent to this email address at every sign-in.',
  ].join('\n');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setError('Copy was blocked by the browser. Select the text and copy it.');
    }
  }
  return (
    <Panel className="enrolled">
      <h2 role="status">
        <Check size={20} /> {person.name} is enrolled as {person.role}
      </h2>
      <p>
        Pass these details on now. The password is not shown again.
        {fieldWork(person.role) &&
          ' Work can be assigned under Dispatch & operators.'}
      </p>
      <pre>{text}</pre>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <footer>
        <Button onClick={onAgain}>
          <UserPlus size={16} />
          Enroll another person
        </Button>
        <Button variant="outline" onClick={copy}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'Copied' : 'Copy details'}
        </Button>
        <Button asChild variant="ghost">
          <Link to="/users">See the team</Link>
        </Button>
      </footer>
    </Panel>
  );
}
/** Team accounts are made here and nowhere else; people who register are farmers. */
export function Enroll() {
  const can = useAuth((s) => s.can);
  const [role, setRole] = useState('Staff');
  const [values, setValues] = useState(empty);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [person, setPerson] = useState(null);
  const form = useRef(null);
  const fields = fieldsFor(role);
  function choose(next) {
    setRole(next);
    // Employee and farmer records belong to one role.
    setValues((v) => ({ ...v, employee: '', farmer: '' }));
    setErrors({});
    setError('');
  }
  function change(key, value) {
    setErrors((e) => ({ ...e, [key]: undefined }));
    setValues((v) => ({ ...v, [key]: value }));
  }
  async function submit(event) {
    event.preventDefault();
    const found = validate(fields, values);
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return focusFirstError(form.current);
    setBusy(true);
    try {
      const filled = Object.fromEntries(
        fields.map((f) => [f.key, values[f.key]]).filter(([, v]) => v),
      );
      await api.post('/users', { ...filled, role, active: true });
      setPerson({ ...filled, role });
      setValues(empty());
    } catch (err) {
      setErrors(serverErrors(err));
      setError(errorMessage(err));
      focusFirstError(form.current);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader title="Enroll staff" />
      <SectionTabs />
      {person ? (
        <Enrolled person={person} onAgain={() => setPerson(null)} />
      ) : (
        <form ref={form} className="enroll" onSubmit={submit} noValidate>
          <fieldset className="enroll-roles">
            <legend>Who are you enrolling?</legend>
            {jobs
              .filter(([name]) => name !== 'Farmer' || can('farmers:write'))
              .map(([name, Icon, about]) => (
                <label key={name}>
                  <input
                    type="radio"
                    name="role"
                    checked={role === name}
                    onChange={() => choose(name)}
                  />
                  <Icon size={22} />
                  <span>
                    <strong>{name}</strong>
                    <small>{about}</small>
                  </span>
                </label>
              ))}
          </fieldset>
          <Panel title={`${role} details`}>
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
            <footer>
              <Button type="submit" disabled={busy}>
                <UserPlus size={16} />
                {busy ? 'Enrolling…' : `Enroll ${role.toLowerCase()}`}
              </Button>
            </footer>
          </Panel>
        </form>
      )}
    </>
  );
}
