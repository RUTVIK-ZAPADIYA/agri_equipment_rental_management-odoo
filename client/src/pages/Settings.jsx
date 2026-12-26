import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Building2,
  CalendarRange,
  KeyRound,
  Monitor,
  Moon,
  Palette,
  Sun,
  Tags,
  UserRound,
} from 'lucide-react';
import {
  Badge,
  Details,
  FieldInput,
  PageHeader,
  Panel,
} from '../components/common';
import { Button } from '../components/ui/button';
import { attentionChecks } from '../hooks/useAttention';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { usePreferences } from '../store/preferences';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import { currentYear, yearLabel } from '../utils/period';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
const months = Array.from({ length: 12 }, (_, i) =>
  new Date(2000, i, 1).toLocaleDateString('en-IN', { month: 'long' }),
);
const here = 'Saved in this browser.';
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
    <Panel title="Appearance" description={here}>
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
      <Choice
        label="Table density"
        value={p.density}
        onChange={(density) => p.set({ density })}
        options={[
          ['comfortable', 'Comfortable'],
          ['compact', 'Compact'],
        ]}
      />
      <Choice
        label="Rows per page"
        value={p.pageSize}
        onChange={(pageSize) => p.set({ pageSize })}
        options={[15, 25, 50, 100].map((n) => [n, String(n)])}
      />
      <div className="setting-row">
        <div>
          <strong>Table layouts and saved filters</strong>
          <p>
            Restore the default columns, page sizes and filters on every table.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!Object.keys(p.tables).length}
          onClick={() => p.set({ tables: {} })}
        >
          Reset tables
        </Button>
      </div>
    </Panel>
  );
}
function Company() {
  const saved = usePreferences((s) => s.letterhead);
  const set = usePreferences((s) => s.set);
  const toast = useToasts((s) => s.add);
  const [values, setValues] = useState(saved);
  const change = (key) => (e) =>
    setValues({ ...values, [key]: e.target.value });
  return (
    <Panel
      title="Company details for invoices"
      description={`Printed at the top of invoices. ${here}`}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          set({ letterhead: values });
          toast('Company details saved for printed invoices.');
        }}
      >
        <div className="form-grid">
          <FieldInput label="Business name">
            <input
              value={values.name}
              maxLength={100}
              onChange={change('name')}
            />
          </FieldInput>
          <FieldInput label="Phone">
            <input
              value={values.phone}
              maxLength={40}
              onChange={change('phone')}
            />
          </FieldInput>
          <FieldInput label="GSTIN">
            <input
              value={values.taxId}
              maxLength={20}
              onChange={change('taxId')}
            />
          </FieldInput>
          <div className="wide">
            <FieldInput label="Address">
              <textarea
                rows={3}
                maxLength={300}
                value={values.address}
                onChange={change('address')}
              />
            </FieldInput>
          </div>
        </div>
        <div className="dialog-actions">
          <Button disabled={JSON.stringify(values) === JSON.stringify(saved)}>
            Save details
          </Button>
        </div>
      </form>
    </Panel>
  );
}
function Financial() {
  const { yearStart, set } = usePreferences();
  return (
    <Panel
      title="Financial year"
      description={`Used by the date ranges in reports and analytics. ${here}`}
    >
      <div className="form-grid">
        <FieldInput
          label="First month"
          hint={`The current year is ${yearLabel(currentYear(yearStart), yearStart)}.`}
        >
          <select
            value={yearStart}
            onChange={(e) =>
              set({ yearStart: Number(e.target.value), year: null })
            }
          >
            {months.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </FieldInput>
      </div>
    </Panel>
  );
}
function Alerts() {
  const can = useAuth((s) => s.can);
  const { mutedAlerts, set } = usePreferences();
  return (
    <Panel
      title="Notification preferences"
      description={`Choose what the bell in the top bar warns you about. ${here}`}
    >
      <ul className="switches">
        {attentionChecks
          .filter((c) => can(c.permission))
          .map((c) => {
            const on = !mutedAlerts.includes(c.id);
            return (
              <li key={c.id}>
                <label>
                  <c.icon size={17} />
                  <span>{c.label}</span>
                  <input
                    type="checkbox"
                    role="switch"
                    checked={on}
                    onChange={() =>
                      set({
                        mutedAlerts: on
                          ? [...mutedAlerts, c.id]
                          : mutedAlerts.filter((m) => m !== c.id),
                      })
                    }
                  />
                </label>
              </li>
            );
          })}
      </ul>
      <p className="muted">
        Messages addressed to you, such as job assignments, always appear.
      </p>
    </Panel>
  );
}
function Rental() {
  const can = useAuth((s) => s.can);
  const links = [
    [
      '/rental-services',
      'Rental services and rates',
      'Prices, billing units and the machines each service uses.',
      'rental-services:read',
    ],
    [
      '/villages',
      'Villages and travel',
      'Distances, bigha conversion and coverage map positions.',
      'villages:read',
    ],
    ['/users', 'Team members', 'Accounts, roles and access.', 'users:read'],
    [
      '/roles',
      'Roles and permissions',
      'What each role is allowed to do.',
      'users:read',
    ],
  ].filter(([, , , permission]) => can(permission));
  return (
    <Panel
      title="Rental configuration"
      description="Business rules are kept with the records they belong to."
    >
      <ul className="link-list">
        {links.map(([to, label, note]) => (
          <li key={to}>
            <Link to={to}>
              <div>
                <strong>{label}</strong>
                <p>{note}</p>
              </div>
              <ArrowRight size={16} />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
function Account() {
  const user = useAuth((s) => s.user);
  return (
    <Panel title="Your account">
      <Details
        items={[
          ['Name', user.name],
          ['Email', user.email],
          ['Role', <Badge key="r">{user.role}</Badge>],
        ]}
      />
      <p className="muted">
        An owner can change your name, email or role from Team members.
      </p>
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
  { id: 'appearance', label: 'Appearance', icon: Palette, view: Appearance },
  {
    id: 'company',
    label: 'Company details',
    icon: Building2,
    view: Company,
    permission: 'billing:write',
  },
  {
    id: 'year',
    label: 'Financial year',
    icon: CalendarRange,
    view: Financial,
    permission: 'accounts:write',
  },
  { id: 'rental', label: 'Rental configuration', icon: Tags, view: Rental },
  { id: 'notifications', label: 'Notifications', icon: Bell, view: Alerts },
  { id: 'account', label: 'Your account', icon: UserRound, view: Account },
  { id: 'security', label: 'Security', icon: KeyRound, view: Security },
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
        description="Your preferences and how the business is set up."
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
