import { useState } from 'react';
import { Sheet } from '../../components/ui/sheet';
import { FieldInput } from '../../components/common';
import { number } from '../../utils/format';
import { useToasts } from '../../store/toasts';
import { useField } from './store';
const reading = (key, label, optional) => ({ key, label, optional });
const notes = { key: 'notes', label: 'Notes', text: true, optional: true };
const measured = [
  reading('endReading', 'Ending engine hours'),
  reading('areaAcres', 'Area covered (acres)'),
  reading('fuelLitres', 'Diesel used (litres)', true),
  notes,
];
const forms = {
  start: {
    title: 'Start work',
    save: 'Start work',
    fields: [reading('startReading', 'Engine hours on the meter')],
    position: true,
  },
  progress: {
    title: 'Record progress',
    save: 'Save progress',
    fields: [
      reading('areaAcres', 'Area done so far (acres)', true),
      reading('engineHours', 'Engine hours now', true),
      reading('fuelLitres', 'Diesel filled (litres)', true),
      notes,
    ],
  },
  finish: { title: 'Complete work', save: 'Complete work', fields: measured },
  resubmit: {
    title: 'Correct measurements',
    save: 'Send corrections',
    fields: measured,
  },
  reportBreakdown: {
    title: 'Report a breakdown',
    save: 'Report breakdown',
    fields: [
      { key: 'description', label: 'What is wrong', text: true },
      { key: 'machineDown', label: 'The machine cannot be used', check: true },
    ],
  },
};
/** Work is charged by the hour. Only work agreed per acre earlier asks for its area. */
const fieldsOf = (command, job) =>
  forms[command].fields.filter(
    (f) => f.key !== 'areaAcres' || job.unit === 'Acre',
  );
/** Checks made on the phone, so that mistakes are found in the field and not at sync time. */
export function check(command, values, job) {
  const errors = {};
  const data = {};
  for (const f of fieldsOf(command, job)) {
    const raw = values[f.key];
    if (f.check) {
      data[f.key] = Boolean(raw);
      continue;
    }
    const text = String(raw ?? '').trim();
    if (!text) {
      if (!f.optional) errors[f.key] = 'Required.';
      continue;
    }
    if (f.text) data[f.key] = text;
    else if (!Number.isFinite(Number(text)) || Number(text) < 0)
      errors[f.key] = 'Enter a number.';
    else data[f.key] = Number(text);
  }
  const meter = job.equipment?.engineHours;
  if (command === 'start' && data.startReading < meter)
    errors.startReading = `The last recorded reading is ${number(meter)} h.`;
  if (data.endReading < job.startReading)
    errors.endReading = `Work started at ${number(job.startReading)} h.`;
  if (data.engineHours < job.startReading)
    errors.engineHours = `Work started at ${number(job.startReading)} h.`;
  if (job.unit === 'Acre' && data.areaAcres === 0 && command !== 'progress')
    errors.areaAcres = 'This job is charged by area.';
  if (
    job.unit === 'Hour' &&
    data.endReading !== undefined &&
    data.endReading === job.startReading
  )
    errors.endReading = 'This job is charged by engine hours.';
  if (command === 'progress' && !Object.keys(data).length && !errors.notes)
    errors[job.unit === 'Acre' ? 'areaAcres' : 'engineHours'] ||=
      'Enter a measurement or a note.';
  return { errors, data };
}
/** Where the work starts, if the phone finds out within ten seconds. */
const position = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) =>
        resolve({
          latitude: coords.latitude,
          longitude: coords.longitude,
          accuracyMetres: coords.accuracy,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
const initial = (command, job, entry) =>
  entry?.data ||
  (command === 'resubmit'
    ? {
        endReading: job.endReading,
        areaAcres: job.areaAcres,
        fuelLitres: job.fuelLitres,
        notes: job.notes,
      }
    : {});
export function WorkForm({ command, job, entry, onClose }) {
  const form = forms[command];
  const [values, setValues] = useState(() => initial(command, job, entry));
  const [errors, setErrors] = useState({});
  const [failure, setFailure] = useState('');
  const [busy, setBusy] = useState(false);
  const [locate, setLocate] = useState(false);
  const { submit, retry } = useField();
  const toast = useToasts((s) => s.add);
  async function save(event) {
    event.preventDefault();
    const { errors: found, data } = check(command, values, job);
    setErrors(found);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      const location = locate ? await position() : entry?.data?.location;
      if (location) data.location = location;
      if (entry) await retry(entry.seq, { data, revision: job.revision });
      else await submit(command, job, data);
      // Deliberately “saved”, not “sent”: the status line reports delivery.
      toast(
        locate && !location
          ? 'Saved on this device, without a position.'
          : 'Saved on this device.',
      );
      onClose();
    } catch {
      setBusy(false);
      setFailure(
        'This phone could not save the entry. Free some storage and try again, and do not close this form.',
      );
    }
  }
  return (
    <Sheet
      title={form.title}
      description={`${job.number} · ${job.farmer?.name || ''}`}
      onClose={onClose}
    >
      <form className="op-form" onSubmit={save} noValidate>
        {failure && (
          <p className="form-error" role="alert">
            {failure}
          </p>
        )}
        {command === 'start' && (
          <p>
            Last recorded reading: {number(job.equipment?.engineHours || 0)} h.
            The start time is saved now.
          </p>
        )}
        {fieldsOf(command, job).map((f) =>
          f.check ? (
            <label key={f.key} className="op-check">
              <input
                type="checkbox"
                checked={Boolean(values[f.key])}
                onChange={(e) =>
                  setValues({ ...values, [f.key]: e.target.checked })
                }
              />
              {f.label}
            </label>
          ) : (
            <FieldInput
              key={f.key}
              label={f.label + (f.optional ? ' (optional)' : '')}
              error={errors[f.key]}
            >
              <input
                type="text"
                inputMode={f.text ? 'text' : 'decimal'}
                autoComplete="off"
                maxLength={f.text ? 200 : 12}
                value={values[f.key] ?? ''}
                onChange={(e) =>
                  setValues({ ...values, [f.key]: e.target.value })
                }
              />
            </FieldInput>
          ),
        )}
        {form.position && (
          <label className="op-check">
            <input
              type="checkbox"
              checked={locate}
              onChange={(e) => setLocate(e.target.checked)}
            />
            Record where I start (optional)
          </label>
        )}
        <button type="submit" className="op-button" disabled={busy}>
          {busy ? 'Saving…' : form.save}
        </button>
      </form>
    </Sheet>
  );
}
