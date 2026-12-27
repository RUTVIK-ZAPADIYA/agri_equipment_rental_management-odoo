import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, ChevronRight, Phone, X } from 'lucide-react';
import { api } from '../../services/api';
import { FieldInput, Loading } from '../../components/common';
import { errorMessage } from '../../utils/format';
import { useText } from './text';
/** Where a booking stands, in the words of the farmer. The colour follows `tone`. */
export function stage(b) {
  if (b.status === 'Cancelled') return { text: 'Cancelled', tone: 'cancelled' };
  if (b.work?.status === 'Awaiting confirmation')
    return { text: 'Please confirm', tone: 'pending', step: 2 };
  if (b.work?.status === 'Awaiting verification')
    return { text: 'Being checked', tone: 'in-progress', step: 2 };
  if (b.status === 'Completed')
    return { text: 'Done', tone: 'completed', step: 3 };
  if (b.status === 'In Progress')
    return { text: 'Working', tone: 'in-progress', step: 2 };
  if (b.status === 'Confirmed')
    return { text: 'Confirmed', tone: 'confirmed', step: 1 };
  return {
    text: b.waiting ? 'Waiting list' : 'Requested',
    tone: 'pending',
    step: 0,
  };
}
export function State({ tone, children }) {
  return <span className={'badge ' + tone}>{children}</span>;
}
export function BookingCard({ booking: b }) {
  const { t, when } = useText();
  const { text, tone } = stage(b);
  return (
    <Link className="op-card" to={'/bookings/' + b._id}>
      <div>
        <header>
          <strong>{b.service}</strong>
          <State tone={tone}>{t(text)}</State>
        </header>
        <small>
          {[when(b.startAt), b.field?.identifier].filter(Boolean).join(' · ')}
        </small>
      </div>
      <ChevronRight size={20} />
    </Link>
  );
}
/** Loading, a problem with a way out, or the content. */
export function Load({ from, children }) {
  const { t } = useText();
  if (from.data) return children(from.data);
  if (!from.error) return <Loading rows={4} />;
  return (
    <div className="op-note bad" role="alert">
      <strong>{t(from.error)}</strong>
      <button type="button" className="op-button light" onClick={from.reload}>
        {t('Try again')}
      </button>
    </div>
  );
}
export function Back({ to, onClick, children = 'Back' }) {
  const { t } = useText();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="op-back"
      onClick={onClick || (() => navigate(to))}
    >
      <ArrowLeft size={18} />
      {t(children)}
    </button>
  );
}
export function CallOffice({ business }) {
  const { t } = useText();
  if (!business?.phone) return null;
  return (
    <a
      className="op-button light"
      href={'tel:' + business.phone.replace(/[^\d+]/g, '')}
    >
      <Phone size={20} />
      {t('Call the office')}
    </a>
  );
}
/** Runs one action at a time and keeps its problem for display. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(work) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      return await work();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run };
}
export function Problem({ children }) {
  const { t } = useText();
  if (!children) return null;
  return (
    <p className="op-note bad" role="alert">
      {t(children)}
    </p>
  );
}
/** A question to the office, about one booking or in general. */
export function MessageForm({ booking, label = 'Your message', onClose }) {
  const { t } = useText();
  const { busy, error, run } = useAction();
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  if (sent)
    return (
      <p className="op-note" role="status">
        {t('The office has your message and will call you.')}
      </p>
    );
  return (
    <form
      className="op-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await api.post('/farmer/messages', { text, booking });
          setSent(true);
        });
      }}
    >
      <FieldInput label={t(label)}>
        <textarea
          required
          autoFocus
          minLength={3}
          maxLength={400}
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </FieldInput>
      <Problem>{error}</Problem>
      <div className="op-pair">
        <button type="button" className="op-button light" onClick={onClose}>
          <X size={20} />
          {t('Close')}
        </button>
        <button className="op-button" disabled={busy}>
          {t(busy ? 'Sending…' : 'Send')}
        </button>
      </div>
    </form>
  );
}
