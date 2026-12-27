import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Check, FileText, MessageCircle, TriangleAlert, X } from 'lucide-react';
import { api } from '../../services/api';
import { useApi } from '../../hooks/useApi';
import { Details, FieldInput } from '../../components/common';
import { money } from '../../utils/format';
import {
  Back,
  BookingCard,
  CallOffice,
  Load,
  MessageForm,
  Problem,
  stage,
  State,
  useAction,
} from './parts';
import { useText } from './text';
const finished = (b) => ['Completed', 'Cancelled'].includes(b.status);
export function Bookings() {
  const { t } = useText();
  const list = useApi('/farmer/bookings');
  const [params, setParams] = useSearchParams();
  const past = params.get('show') === 'past';
  return (
    <>
      <h1>{t('Bookings')}</h1>
      <div className="op-views">
        {[
          [false, 'Current'],
          [true, 'Past'],
        ].map(([value, label]) => (
          <button
            key={label}
            type="button"
            aria-pressed={past === value}
            onClick={() =>
              setParams(value ? { show: 'past' } : {}, { replace: true })
            }
          >
            {t(label)}
          </button>
        ))}
      </div>
      <Load from={list}>
        {(rows) => {
          const shown = rows.filter((b) => finished(b) === past);
          // The next booking first; the past starts with the latest.
          if (!past) shown.reverse();
          return shown.length ? (
            shown.map((b) => <BookingCard key={b._id} booking={b} />)
          ) : (
            <p className="op-hint">{t('No bookings here yet.')}</p>
          );
        }}
      </Load>
    </>
  );
}
const explain = (b) => {
  if (b.status === 'Cancelled') return 'This booking was cancelled.';
  if (b.work?.status === 'Awaiting verification')
    return 'The office checks the work before the bill is made.';
  if (b.status === 'In Progress' && b.work?.status === 'In Progress')
    return 'The machine is working in your field.';
  if (b.status === 'Confirmed')
    return 'Your booking is confirmed. Please keep the field ready.';
  if (b.status === 'Pending')
    return b.waiting
      ? 'No machine is free at this time yet. Your request keeps its place.'
      : 'We look for a machine and tell you when it is reserved. This is not a confirmed time yet.';
};
const steps = ['Requested', 'Confirmed', 'Working', 'Done'];
function Steps({ at }) {
  const { t } = useText();
  return (
    <ol className="op-stages">
      {steps.map((name, i) => {
        const done = i < at || at === steps.length - 1;
        return (
          <li
            key={name}
            className={done ? 'done' : i === at ? 'at' : ''}
            aria-current={i === at ? 'step' : undefined}
          >
            <i>{done ? '✓' : i + 1}</i>
            {t(name)}
          </li>
        );
      })}
    </ol>
  );
}
/** What was measured, and the farmer's answer. The bill follows from it. */
function ConfirmWork({ booking: b, onChange }) {
  const { t, amount } = useText();
  const { busy, error, run } = useAction();
  const [wrong, setWrong] = useState(false);
  const { work } = b;
  return (
    <section className="op-now">
      <small>{t('Work done')}</small>
      <h2>{amount(work.quantity, work.unit)}</h2>
      <Details
        items={[
          work.startReading != null && [t('Meter at start'), work.startReading],
          work.endReading != null && [t('Meter at end'), work.endReading],
        ]}
      />
      <p>
        <strong>{t('Is this correct?')}</strong>{' '}
        {t('When you confirm, the bill is made from this work.')}
      </p>
      <Problem>{error}</Problem>
      {wrong ? (
        <MessageForm
          booking={b._id}
          label="What is wrong?"
          onClose={() => setWrong(false)}
        />
      ) : (
        <>
          <button
            type="button"
            className="op-button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                try {
                  await api.post(`/farmer/bookings/${b._id}/confirm-work`, {
                    measurement: work.measurement,
                    accepted: true,
                  });
                  onChange('Thank you. The work is confirmed.');
                } catch (e) {
                  // A corrected measurement is shown before the next answer.
                  if (e.response?.status === 409) onChange();
                  throw e;
                }
              })
            }
          >
            <Check size={20} />
            {t('Yes, this is correct')}
          </button>
          <button
            type="button"
            className="op-button light"
            onClick={() => setWrong(true)}
          >
            <TriangleAlert size={20} />
            {t('No, there is a problem')}
          </button>
        </>
      )}
    </section>
  );
}
function CancelForm({ booking: b, onChange, onClose }) {
  const { t } = useText();
  const { busy, error, run } = useAction();
  const [reason, setReason] = useState('');
  return (
    <form
      className="op-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await api.post(`/farmer/bookings/${b._id}/cancel`, {
            reason: reason || undefined,
          });
          onChange('The booking is cancelled.');
        });
      }}
    >
      <h2>{t('Cancel booking?')}</h2>
      <FieldInput label={t('Reason (optional)')}>
        <input
          maxLength={300}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </FieldInput>
      <Problem>{error}</Problem>
      <div className="op-pair">
        <button type="button" className="op-button light" onClick={onClose}>
          {t('Keep booking')}
        </button>
        <button className="op-button danger" disabled={busy}>
          {t('Yes, cancel it')}
        </button>
      </div>
    </form>
  );
}
function BookingDetail({ booking: b, me, reload }) {
  const { t, when, amount } = useText();
  const [open, setOpen] = useState(null);
  const [done, setDone] = useState('');
  const { text, tone, step } = stage(b);
  const note = explain(b);
  const changed = (message = '') => {
    setDone(message);
    setOpen(null);
    reload();
  };
  const close = () => setOpen(null);
  return (
    <>
      <div className="op-title">
        <h1>{b.service}</h1>
        <State tone={tone}>{t(text)}</State>
      </div>
      <p className="op-hint">{b.number}</p>
      {step != null && <Steps at={step} />}
      {done && (
        <p className="op-note" role="status">
          {t(done)}
        </p>
      )}
      {note && !done && <p className="op-note">{t(note)}</p>}
      {b.work?.status === 'Awaiting confirmation' && b.work.measurement && (
        <ConfirmWork key={b.work.measurement} booking={b} onChange={changed} />
      )}
      {b.bill && (
        <a className="op-button" href={b.bill.path}>
          <FileText size={20} />
          {t(b.bill.balancePaise > 0 ? 'See and pay' : 'Bill')} ·{' '}
          {money(b.bill.balancePaise || b.bill.totalPaise)}
        </a>
      )}
      <section className="fp-details">
        <Details
          items={[
            [t('Start'), when(b.startAt)],
            [t('End'), when(b.endAt)],
            b.field && [
              t('Field'),
              [b.field.identifier, b.field.location].filter(Boolean).join(', '),
            ],
            b.machines.length > 0 && [t('Machine'), b.machines.join(', ')],
            b.operator && [t('Operator'), b.operator],
            [t('Booked'), amount(b.quantity, b.unit)],
            b.unit === 'Hour' && [
              t('Price'),
              `${money(b.ratePaise)} ${t('per hour')}`,
            ],
            !b.bill &&
              b.status !== 'Cancelled' && [
                t('Estimated cost'),
                money(b.estimatePaise),
              ],
          ]}
        />
      </section>
      {open === 'ask' && <MessageForm booking={b._id} onClose={close} />}
      {open === 'cancel' && (
        <CancelForm booking={b} onChange={changed} onClose={close} />
      )}
      {!open && (
        <>
          {b.status === 'Confirmed' && !b.canCancel && (
            <p className="op-hint">
              {t('To change or cancel this booking, please call the office.')}
            </p>
          )}
          <button
            type="button"
            className="op-button light"
            onClick={() => setOpen('ask')}
          >
            <MessageCircle size={20} />
            {t('Ask about this booking')}
          </button>
          <CallOffice business={me.business} />
          {b.canCancel && (
            <button
              type="button"
              className="op-button danger"
              onClick={() => setOpen('cancel')}
            >
              <X size={20} />
              {t('Cancel this booking')}
            </button>
          )}
        </>
      )}
    </>
  );
}
export function BookingPage({ me }) {
  const { id } = useParams();
  const booking = useApi('/farmer/bookings/' + id);
  return (
    <>
      <Back to="/bookings">All bookings</Back>
      <Load from={booking}>
        {(b) => <BookingDetail booking={b} me={me} reload={booking.reload} />}
      </Load>
    </>
  );
}
