import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ActivitySquare } from 'lucide-react';
import {
  ErrorState,
  FieldInput,
  Loading,
  PageHeader,
  Panel,
} from '../components/common';
import { Button } from '../components/ui/button';
import { useApi } from '../hooks/useApi';
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
import { ago, errorMessage } from '../utils/format';
const toggle = (path, label, hint) => ({ path, label, hint, type: 'switch' });
const choice = (path, label, options, hint) => ({
  path,
  label,
  options,
  hint,
  type: 'select',
});
const whole = (path, label, min, max, hint) => ({
  path,
  label,
  min,
  max,
  hint,
  type: 'number',
});
const hours = (from, to) =>
  Array.from({ length: to - from + 1 }, (_, i) => [
    from + i,
    `${String(from + i).padStart(2, '0')}:00`,
  ]);
const moves = [
  ['automatic', 'Change it automatically'],
  ['propose', 'Ask a manager first'],
];
const sections = [
  {
    title: 'Bookings',
    fields: [
      toggle(
        'confirmation.auto',
        'Confirm bookings automatically',
        'Only when a machine, an operator and the travel time are reserved.',
      ),
      toggle(
        'allocation.assignOperators',
        'Assign operators automatically',
        'Off sends work that needs an operator to the dispatcher.',
      ),
      choice(
        'allocation.dayStartHour',
        'Working day starts',
        hours(0, 23),
        'Used when a new time is suggested.',
      ),
      choice('allocation.dayEndHour', 'Working day ends', hours(1, 24)),
      choice(
        'rescheduling.newTime',
        'If a breakdown, absence or rain needs a new time',
        moves,
        'Automatic changes a confirmed appointment without asking.',
      ),
    ],
  },
  {
    title: 'Bills and reminders',
    fields: [
      toggle(
        'billing.autoInvoice',
        'Bill after the farmer confirms',
        'Off sends every job to a manager first.',
      ),
      toggle('reminders.payments', 'Payment reminders'),
      toggle('reminders.tools', 'Overdue tool reminders'),
      whole('billing.dueDays', 'Days to pay', 0, 180),
      {
        path: 'reminders.paymentDays',
        label: 'Remind after the due date (days)',
        type: 'days',
        hint: 'Separated by commas. The last one also goes to the office.',
      },
    ],
  },
  {
    title: 'Email',
    fields: [
      toggle(
        'email.enabled',
        'Send emails',
        'In-app notifications continue either way.',
      ),
      { path: 'contact.name', label: 'Name for questions', type: 'text' },
      { path: 'contact.phone', label: 'Phone for questions', type: 'text' },
    ],
  },
];
/** Sensible as they are; most businesses never open these. */
const advanced = [
  {
    title: 'Queue',
    fields: [
      toggle(
        'queue.strict',
        'Strict order of arrival',
        'A later request never takes a slot an earlier one is waiting for. Off uses free time better.',
      ),
      whole(
        'queue.maxAttempts',
        'Attempts before a person decides',
        1,
        20,
        'Counts technical failures, not waiting for a free machine.',
      ),
    ],
  },
  {
    title: 'Machines and operators',
    fields: [
      choice('allocation.machineRule', 'Preferred machine', [
        ['leastUsed', 'Fewest engine hours'],
        ['nearest', 'Shortest travel'],
      ]),
      choice('allocation.operatorRule', 'Preferred operator', [
        ['balanced', 'Least planned work'],
        ['nearest', 'Shortest travel'],
      ]),
      whole(
        'allocation.maxDailyHours',
        'Working hours per operator and day',
        1,
        24,
      ),
      whole('allocation.searchDays', 'Days searched for a free time', 1, 30),
    ],
  },
  {
    title: 'Travel',
    description:
      'Distances come from village coordinates, or else from the distance entered for the village.',
    fields: [
      whole('allocation.speedKmh', 'Average speed (km/h)', 5, 120),
      whole(
        'allocation.bufferMinutes',
        'Extra time per trip (minutes)',
        0,
        240,
      ),
      whole(
        'allocation.defaultTravelMinutes',
        'Travel when the distance is unknown (minutes)',
        0,
        1440,
      ),
      {
        path: 'allocation.baseLatitude',
        label: 'Yard latitude (optional)',
        type: 'decimal',
      },
      {
        path: 'allocation.baseLongitude',
        label: 'Yard longitude (optional)',
        type: 'decimal',
      },
    ],
  },
  {
    title: 'When plans break',
    description:
      'Breakdowns, absence, late jobs and rain. If nothing fits, a manager is told.',
    fields: [
      toggle('rescheduling.enabled', 'Repair the schedule'),
      choice(
        'rescheduling.sameTime',
        'Other machine or operator, same time',
        moves,
      ),
      whole('rescheduling.horizonHours', 'Hours looked ahead', 1, 336),
    ],
  },
  {
    title: 'Billing',
    fields: [
      whole(
        'billing.tolerancePercent',
        'Allowed difference from the booking (%)',
        0,
        200,
        'A larger difference waits for a manager.',
      ),
    ],
  },
  {
    title: 'Reminders and escalation',
    fields: [
      whole('duties.reminderHours', 'Remind operators (hours before)', 1, 72),
      whole(
        'duties.escalateMinutes',
        'Tell a manager if a duty is not answered (minutes)',
        5,
        1440,
      ),
      toggle(
        'reminders.service',
        'Plan services from engine hours',
        'For machines with a service interval.',
      ),
      whole(
        'reminders.serviceLeadHours',
        'Plan a service (engine hours before)',
        1,
        500,
      ),
      whole(
        'reminders.confirmationHours',
        'Report unconfirmed work after (hours)',
        1,
        336,
      ),
    ],
  },
  {
    title: 'Summaries',
    description:
      'Sent to people who may read reports. Amounts are included only for those who handle accounts.',
    fields: [
      toggle('reports.daily.enabled', 'Daily'),
      toggle('reports.weekly.enabled', 'Weekly, on Sunday'),
      toggle('reports.monthly.enabled', 'Monthly, on the first'),
      choice('reports.hour', 'Sent at', hours(0, 23)),
    ],
  },
  {
    title: 'Email',
    fields: [whole('email.maxAttempts', 'Attempts per message', 1, 15)],
  },
];
const at = (values, path) => path.split('.').reduce((v, k) => v?.[k], values);
const put = (values, [key, ...rest], next) => ({
  ...values,
  [key]: rest.length ? put(values[key] || {}, rest, next) : next,
});
const typed = {
  number: (v) => (v === '' ? '' : Number(v)),
  decimal: (v) => (v === '' ? null : Number(v)),
  days: (v) => v,
};
function Switch({ label, hint, checked, disabled, onChange }) {
  return (
    <li>
      <label>
        <span>
          <strong>{label}</strong>
          {hint && <small>{hint}</small>}
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
      </label>
    </li>
  );
}
function Control({ field, value, onChange }) {
  if (field.type === 'select')
    return (
      <select
        value={value}
        onChange={(e) =>
          onChange(
            typeof field.options[0][0] === 'number'
              ? Number(e.target.value)
              : e.target.value,
          )
        }
      >
        {field.options.map(([id, label]) => (
          <option key={id} value={id}>
            {label}
          </option>
        ))}
      </select>
    );
  const parse = typed[field.type] || ((v) => v);
  const number = ['number', 'decimal'].includes(field.type);
  return (
    <input
      type={number ? 'number' : 'text'}
      min={field.min}
      max={field.max}
      step={field.type === 'decimal' ? 'any' : undefined}
      required={field.type === 'number'}
      value={value ?? ''}
      onChange={(e) => onChange(parse(e.target.value))}
    />
  );
}
function Section({ section, values, change }) {
  const switches = section.fields.filter((f) => f.type === 'switch');
  const inputs = section.fields.filter((f) => f.type !== 'switch');
  return (
    <Panel title={section.title} description={section.description}>
      {switches.length > 0 && (
        <ul className="switches">
          {switches.map((f) => (
            <Switch
              key={f.path}
              label={f.label}
              hint={f.hint}
              checked={at(values, f.path)}
              onChange={(v) => change(f.path, v)}
            />
          ))}
        </ul>
      )}
      {inputs.length > 0 && (
        <div className="form-grid auto-inputs">
          {inputs.map((f) => (
            <FieldInput key={f.path} label={f.label} hint={f.hint}>
              <Control
                field={f}
                value={at(values, f.path)}
                onChange={(v) => change(f.path, v)}
              />
            </FieldInput>
          ))}
        </div>
      )}
    </Panel>
  );
}
function Messages({ messages, values, change }) {
  const mute = (channel, event, on) => {
    const list = values.muted[channel].filter((e) => e !== event);
    change('muted.' + channel, on ? list : [...list, event]);
  };
  return (
    <Panel
      title="Which messages are sent"
      description="Farmers have no account, so they receive email only."
      flush
    >
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Message</th>
              <th>For</th>
              <th>Email</th>
              <th>In the app</th>
            </tr>
          </thead>
          <tbody>
            {messages.map((m) => (
              <tr key={m.event}>
                <td className="primary-cell">{m.label}</td>
                <td>{m.audience}</td>
                {['email', 'inApp'].map((channel) => (
                  <td key={channel}>
                    {(channel === 'email' ? !m.inAppOnly : !m.farmer) && (
                      <input
                        type="checkbox"
                        aria-label={`${m.label}: ${channel === 'email' ? 'email' : 'in the app'}`}
                        checked={!values.muted[channel].includes(m.event)}
                        onChange={(e) =>
                          mute(channel, m.event, e.target.checked)
                        }
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
/** The wording of farmer emails. Facts such as time and amount are added below it. */
function Templates({ messages, values, change }) {
  const own = messages.filter((m) => m.farmer);
  const [event, setEvent] = useState(own[0].event);
  const [language, setLanguage] = useState('English');
  const message = own.find((m) => m.event === event);
  const custom = values.templates[event]?.[language];
  const words = custom || message[language];
  const save = (next) => {
    const rest = { ...values.templates[event] };
    if (next) rest[language] = next;
    else delete rest[language];
    const templates = { ...values.templates, [event]: rest };
    if (!Object.keys(rest).length) delete templates[event];
    change('templates', templates);
  };
  return (
    <Panel
      title="Wording of farmer emails"
      description="{{farmer}}, {{service}}, {{booking}} and {{invoice}} are filled in where they are known."
    >
      <div className="form-grid">
        <FieldInput label="Message">
          <select value={event} onChange={(e) => setEvent(e.target.value)}>
            {own.map((m) => (
              <option key={m.event} value={m.event}>
                {m.label}
              </option>
            ))}
          </select>
        </FieldInput>
        <FieldInput label="Language">
          <select
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            <option>English</option>
            <option>Hindi</option>
          </select>
        </FieldInput>
        <div className="wide">
          <FieldInput label="Subject">
            <input
              required
              maxLength={150}
              value={words.subject}
              onChange={(e) => save({ ...words, subject: e.target.value })}
            />
          </FieldInput>
        </div>
        <div className="wide">
          <FieldInput label="Text">
            <textarea
              required
              rows={4}
              maxLength={1000}
              value={words.body}
              onChange={(e) => save({ ...words, body: e.target.value })}
            />
          </FieldInput>
        </div>
      </div>
      {custom && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => save(null)}
        >
          Use the original wording
        </Button>
      )}
    </Panel>
  );
}
const loaded = (values) => ({
  ...values,
  reminders: {
    ...values.reminders,
    paymentDays: values.reminders.paymentDays.join(', '),
  },
});
/** Text such as “0, 3, 7” back to days; the API checks the range. */
const outgoing = (values) => ({
  ...values,
  reminders: {
    ...values.reminders,
    paymentDays: [
      ...new Set(
        values.reminders.paymentDays
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean)
          .map(Number),
      ),
    ].sort((a, b) => a - b),
  },
});
function Rules({ data, reload }) {
  const start = loaded(data.values);
  const [values, setValues] = useState(start);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const toast = useToasts((s) => s.add);
  const dirty = JSON.stringify(values) !== JSON.stringify(start);
  const change = (path, next) => {
    setError('');
    setValues((v) => put(v, path.split('.'), next));
  };
  const panel = (section) => (
    <Section
      key={section.title}
      section={section}
      values={values}
      change={change}
    />
  );
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.put('/automation/settings', {
        version: data.version,
        values: outgoing(values),
      });
      toast('Automation rules saved.');
      reload();
    } catch (err) {
      const details = err.response?.data?.error?.details || [];
      setError(details.map((d) => d.message).join(' ') || errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="auto-rules" onSubmit={save}>
      <Panel title="Automation">
        <ul className="switches">
          <Switch
            label="Automation is on"
            hint="Off stops new decisions. Confirmed bookings, duties and messages already written stay as they are."
            checked={values.enabled}
            disabled={!data.available}
            onChange={(v) => change('enabled', v)}
          />
        </ul>
      </Panel>
      {sections.map(panel)}
      <details className="more-fields" open={Boolean(error) || undefined}>
        <summary>Advanced rules, messages and wording</summary>
        <div className="auto-rules">
          {advanced.map(panel)}
          <Messages messages={data.messages} values={values} change={change} />
          <Templates messages={data.messages} values={values} change={change} />
        </div>
      </details>
      <div className="auto-save">
        {error ? (
          <p className="form-error" role="alert">
            {error}
          </p>
        ) : (
          <p>
            {dirty
              ? 'You have unsaved changes.'
              : data.updatedAt
                ? `Last changed ${ago(data.updatedAt)} by ${data.updatedBy || 'a former user'}.`
                : 'These are the original rules.'}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          disabled={!dirty || busy}
          onClick={() => setValues(start)}
        >
          Undo changes
        </Button>
        <Button disabled={!dirty || busy || !data.available}>
          {busy ? 'Saving…' : 'Save rules'}
        </Button>
      </div>
    </form>
  );
}
export function AutomationSettings() {
  const { data, error, reload } = useApi(
    '/automation/settings',
    {},
    { fresh: true },
  );
  return (
    <>
      <PageHeader
        title="Automation rules"
        description="Only the Owner can change these. Every change is in the audit trail."
      >
        <Button variant="outline" asChild>
          <Link to="/automation">
            <ActivitySquare size={16} />
            Queue and decisions
          </Link>
        </Button>
      </PageHeader>
      {data && !data.available && (
        <p className="auto-note" role="status">
          Automation needs a MongoDB replica set, so these rules have no effect
          yet.
        </p>
      )}
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : data ? (
        <Rules key={data.version} data={data} reload={reload} />
      ) : (
        <Loading rows={8} />
      )}
    </>
  );
}
