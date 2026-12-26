import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  Sun,
  UserRound,
} from 'lucide-react';
import {
  ErrorState,
  FieldInput,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { FormFields } from '../components/form/FormFields';
import {
  focusFirstError,
  serverErrors,
  validate,
} from '../components/form/rules';
import { ProfileForm } from '../components/ProfileForm';
import { Button } from '../components/ui/button';
import { useApi } from '../hooks/useApi';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { usePreferences } from '../store/preferences';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
function Choice({ label, value, options, onChange }) {
  return (
    <fieldset className="choice">
      <legend>{label}</legend>
      <div>
        {options.map(([id, text, Icon]) => (
          <label key={id}>
            <input
              type="radio"
              name={label}
              checked={value === id}
              onChange={() => onChange(id)}
            />
            {Icon && <Icon size={17} />}
            {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
function Appearance() {
  const p = usePreferences();
  return (
    <Panel title="Appearance" description="Saved in this browser.">
      <Choice
        label="Theme"
        value={p.theme}
        onChange={(theme) => p.set({ theme })}
        options={[
          ['light', 'Light', Sun],
          ['dark', 'Dark', Moon],
          ['system', 'Match this device', Monitor],
        ]}
      />
    </Panel>
  );
}
const companyFields = [
  { key: 'name', label: 'Business name', required: true, max: 100 },
  { key: 'phone', label: 'Phone', type: 'tel', max: 40 },
  { key: 'email', label: 'Email', type: 'email' },
  { key: 'taxId', label: 'GSTIN', max: 20 },
  {
    key: 'address',
    label: 'Address',
    type: 'textarea',
    max: 300,
  },
  {
    key: 'bankDetails',
    label: 'Bank or UPI details',
    type: 'textarea',
    max: 400,
    hint: 'Shown on bills for people who do not pay online.',
  },
  {
    key: 'invoiceNote',
    label: 'Note at the end of every invoice',
    type: 'textarea',
    max: 300,
  },
];
/** Details typed into this browser before the server kept them. */
function earlier() {
  try {
    const { state } = JSON.parse(localStorage.getItem('agridesk-preferences'));
    return state.letterhead?.name ? state.letterhead : {};
  } catch {
    return {};
  }
}
const companyValues = (row) =>
  Object.fromEntries(companyFields.map((f) => [f.key, row[f.key] || '']));
function CompanyForm({ saved, onSaved }) {
  const editable = useAuth((s) => s.can('accounts:write'));
  const toast = useToasts((s) => s.add);
  const [values, setValues] = useState(() =>
    companyValues(saved._id ? saved : { ...saved, ...earlier() }),
  );
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  const same = JSON.stringify(values) === JSON.stringify(companyValues(saved));
  async function submit(event) {
    event.preventDefault();
    const found = validate(companyFields, values);
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return focusFirstError(form.current);
    setBusy(true);
    try {
      await api.put('/business', values);
      toast('Company details saved. New bills use them.');
      onSaved();
    } catch (err) {
      setErrors(serverErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form ref={form} onSubmit={submit} noValidate>
      <fieldset className="plain" disabled={!editable}>
        <FormFields
          fields={companyFields}
          values={values}
          errors={errors}
          onChange={(key, value) => {
            setErrors((e) => ({ ...e, [key]: undefined }));
            setValues((v) => ({ ...v, [key]: value }));
          }}
        />
      </fieldset>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      {editable ? (
        <div className="dialog-actions">
          <Button disabled={busy || same}>
            {busy ? 'Saving…' : 'Save details'}
          </Button>
        </div>
      ) : (
        <p className="sheet-note">
          Only people who manage the accounts can change these.
        </p>
      )}
    </form>
  );
}
function Company() {
  const { data, error, reload } = useApi('/business', {}, { fresh: true });
  return (
    <Panel
      title="Company details"
      description="Shown on invoices, their PDF files and the payment page."
    >
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : data ? (
        <CompanyForm key={data.updatedAt} saved={data} onSaved={reload} />
      ) : (
        <Loading rows={4} />
      )}
    </Panel>
  );
}
function Profile() {
  return (
    <Panel
      title="Profile"
      description="Colleagues see your name and picture. An owner can change your email or role."
    >
      <ProfileForm />
    </Panel>
  );
}
function Security() {
  const user = useAuth((s) => s.user);
  const clear = useAuth((s) => s.clear);
  const toast = useToasts((s) => s.add);
  const [challenge, setChallenge] = useState(null);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function run(work) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  const send = () =>
    run(async () => {
      // Within the waiting time the last code still applies; no new one is sent.
      if (
        !challenge ||
        new Date(challenge.resendAvailableAt).getTime() <= Date.now()
      ) {
        const { data } = await api.post('/auth/forgot-password', {
          email: user.email,
        });
        setChallenge(data.data);
      }
      setSent(true);
    });
  function change(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = form.get('password');
    const confirmPassword = form.get('confirmPassword');
    if (!isStrongPassword(password)) return setError(passwordRequirement);
    if (password !== confirmPassword)
      return setError('Passwords do not match.');
    run(async () => {
      await api.post('/auth/reset-password', {
        challengeId: challenge.challengeId,
        otp: form.get('code').trim(),
        password,
        confirmPassword,
      });
      toast('Password changed. Sign in with your new password.');
      clear();
    });
  }
  return (
    <Panel
      title="Password and sign-in"
      description="Sign-in always needs a code sent to your email."
    >
      {!sent ? (
        <div className="setting-row">
          <div>
            <strong>Change password</strong>
            <p>
              We’ll email a single-use code to {user.email}. You will be signed
              out everywhere afterwards.
            </p>
          </div>
          <Button variant="outline" disabled={busy} onClick={send}>
            {busy ? 'Sending…' : 'Email me a code'}
          </Button>
        </div>
      ) : (
        <form onSubmit={change}>
          <div className="form-grid">
            <FieldInput label="Code from the email" required>
              <input
                name="code"
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                title="Enter the six digits from the email."
                autoComplete="one-time-code"
              />
            </FieldInput>
            <FieldInput
              label="New password"
              required
              hint={passwordRequirement}
            >
              <input
                name="password"
                type="password"
                required
                maxLength={72}
                autoComplete="new-password"
              />
            </FieldInput>
            <FieldInput label="Confirm new password" required>
              <input
                name="confirmPassword"
                type="password"
                required
                maxLength={72}
                autoComplete="new-password"
              />
            </FieldInput>
          </div>
          <div className="dialog-actions">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => setSent(false)}
            >
              Cancel
            </Button>
            <Button disabled={busy}>
              {busy ? 'Saving…' : 'Change password'}
            </Button>
          </div>
        </form>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </Panel>
  );
}
const sections = [
  { id: 'profile', label: 'Profile', icon: UserRound, view: Profile },
  {
    id: 'company',
    label: 'Company details',
    icon: Building2,
    view: Company,
    permission: 'billing:write',
  },
  { id: 'security', label: 'Security', icon: KeyRound, view: Security },
  { id: 'appearance', label: 'Appearance', icon: Palette, view: Appearance },
];
export function Settings() {
  const can = useAuth((s) => s.can);
  const [params, setParams] = useSearchParams();
  const allowed = sections.filter((s) => !s.permission || can(s.permission));
  const current =
    allowed.find((s) => s.id === params.get('section')) || allowed[0];
  const View = current.view;
  return (
    <>
      <PageHeader
        title="Settings"
        description="Your profile, the company and this app."
      />
      <div className="settings-layout">
        <nav aria-label="Settings sections">
          {allowed.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-current={s === current ? 'page' : undefined}
              onClick={() => setParams({ section: s.id })}
            >
              <s.icon size={17} />
              {s.label}
            </button>
          ))}
        </nav>
        <View key={current.id} />
      </div>
    </>
  );
}
