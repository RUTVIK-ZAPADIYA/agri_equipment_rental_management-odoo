import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Minus, Plus } from 'lucide-react';
import { api } from '../../services/api';
import { useApi } from '../../hooks/useApi';
import { FieldInput } from '../../components/common';
import { ServicePhoto } from '../../components/ServiceCard';
import { money } from '../../utils/format';
import { Back, CallOffice, Load, Problem, useAction } from './parts';
import { useText } from './text';
const dayMs = 86400000;
/** The date in India as YYYY-MM-DD, whatever the phone's own time zone. */
const indiaDay = (at) =>
  new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const times = Array.from({ length: 25 }, (_, i) => {
  const minutes = 6 * 60 + i * 30;
  return [Math.floor(minutes / 60), minutes % 60]
    .map((v) => String(v).padStart(2, '0'))
    .join(':');
});
const instant = (day, time) => new Date(`${day}T${time}:00+05:30`);
function ServiceList({ services, onChoose }) {
  const { t } = useText();
  if (!services.length)
    return (
      <p className="op-note">
        {t('No machine can be requested online now. Please call the office.')}
      </p>
    );
  return (
    <ul className="fp-services">
      {services.map((s) => (
        <li key={s._id}>
          <button type="button" onClick={() => onChoose(s)}>
            <ServicePhoto service={s} />
            <span>
              <strong>{s.name}</strong>
              <b>
                {money(s.ratePaise)} <small>{t('per hour')}</small>
              </b>
              <small>
                {t(s.operator ? 'With operator' : 'Without operator')}
              </small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
function RequestForm({ service, me, onSent }) {
  const { t } = useText();
  const { busy, error, run } = useAction();
  const [range] = useState(() =>
    [0, 1, 179].map((days) => indiaDay(Date.now() + days * dayMs)),
  );
  const [day, setDay] = useState(range[1]);
  const [time, setTime] = useState('08:00');
  const [hours, setHours] = useState(2);
  const [field, setField] = useState(
    me.fields.length === 1 ? me.fields[0]._id : '',
  );
  const [past, setPast] = useState(false);
  const step = (by) =>
    setHours((v) => Math.min(24, Math.max(0.5, Math.round(v * 2 + by) / 2)));
  return (
    <form
      className="op-form"
      onSubmit={(event) => {
        event.preventDefault();
        const startAt = instant(day, time);
        setPast(startAt <= new Date());
        if (startAt <= new Date()) return;
        run(async () => {
          const { data } = await api.post('/farmer/bookings', {
            service: service._id,
            field: field || undefined,
            startAt: startAt.toISOString(),
            quantity: hours,
          });
          onSent(data.data);
        });
      }}
    >
      {me.fields.length ? (
        <FieldInput label={t('Field')}>
          <select
            required
            value={field}
            onChange={(e) => setField(e.target.value)}
          >
            <option value="" disabled>
              {t('Choose the field')}
            </option>
            {me.fields.map((f) => (
              <option key={f._id} value={f._id}>
                {[f.identifier, f.location].filter(Boolean).join(', ')}
              </option>
            ))}
          </select>
        </FieldInput>
      ) : (
        <p className="op-note">
          {t(
            'Your fields are not registered yet. The office will ask where to send the machine.',
          )}
        </p>
      )}
      <div className="op-pair">
        <FieldInput label={t('Date')}>
          <input
            type="date"
            required
            min={range[0]}
            max={range[2]}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </FieldInput>
        <FieldInput label={t('Start time')}>
          <select value={time} onChange={(e) => setTime(e.target.value)}>
            {times.map((v) => (
              <option key={v} value={v}>
                {instant('2026-01-01', v).toLocaleTimeString('en-IN', {
                  timeZone: 'Asia/Kolkata',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </option>
            ))}
          </select>
        </FieldInput>
      </div>
      <div className="fp-hours" role="group" aria-label={t('How many hours?')}>
        <span>{t('How many hours?')}</span>
        <button
          type="button"
          aria-label={t('Fewer hours')}
          disabled={hours <= 0.5}
          onClick={() => step(-1)}
        >
          <Minus size={22} />
        </button>
        <output>{hours}</output>
        <button
          type="button"
          aria-label={t('More hours')}
          disabled={hours >= 24}
          onClick={() => step(1)}
        >
          <Plus size={22} />
        </button>
      </div>
      <div className="op-now">
        <small>{t('About this much')}</small>
        <h2>{money(Math.round(hours * service.ratePaise))}</h2>
        <p>{t('The bill follows the work measured in your field.')}</p>
      </div>
      <Problem>{past ? 'Choose a future time.' : error}</Problem>
      <button className="op-button" disabled={busy}>
        {t(busy ? 'Sending…' : 'Send request')}
      </button>
    </form>
  );
}
export function RequestMachine({ me }) {
  const { t, when } = useText();
  const services = useApi('/farmer/services');
  const [service, setService] = useState(null);
  const [sent, setSent] = useState(null);
  const choose = (next) => {
    setService(next);
    window.scrollTo(0, 0);
  };
  if (sent)
    return (
      <div className="op-now fp-sent" role="status">
        <CheckCircle2 size={40} />
        <h1>{t('Request received')}</h1>
        <p>
          <strong>{sent.service}</strong> · {when(sent.startAt)}
        </p>
        <p>
          {t(
            'We look for a machine and tell you when it is reserved. This is not a confirmed time yet.',
          )}
        </p>
        <Link className="op-button" to={'/bookings/' + sent._id}>
          {t('See my request')}
        </Link>
      </div>
    );
  if (service)
    return (
      <>
        <Back onClick={() => choose(null)}>Choose other work</Back>
        <h1>{service.name}</h1>
        <p className="op-hint">
          {money(service.ratePaise)} {t('per hour')} ·{' '}
          {t(service.operator ? 'With operator' : 'Without operator')}
        </p>
        <RequestForm
          service={service}
          me={me}
          onSent={(booking) => {
            setSent(booking);
            window.scrollTo(0, 0);
          }}
        />
      </>
    );
  return (
    <>
      <h1>{t('Which work?')}</h1>
      <Load from={services}>
        {(rows) => (
          <>
            <ServiceList services={rows} onChoose={choose} />
            {!rows.length && <CallOffice business={me.business} />}
          </>
        )}
      </Load>
    </>
  );
}
