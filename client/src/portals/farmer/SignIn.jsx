import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import '../../modules/landing/styles/base.css';
import '../../modules/landing/styles/login.css';
import { photo } from '../../modules/landing/catalog';
import { FieldInput } from '../../components/common';
import { api } from '../../services/api';
import { Problem, useAction } from './parts';
import { useLanguage, useText } from './text';
/** Both languages stay readable, whichever is chosen. */
export function LanguageChoice({ onChange }) {
  const { language, setLanguage } = useLanguage();
  return (
    <div className="op-views fp-language" role="group" aria-label="Language">
      {[
        ['English', 'English'],
        ['Hindi', 'हिन्दी'],
      ].map(([value, label]) => (
        <button
          key={value}
          type="button"
          aria-pressed={language === value}
          onClick={() => (onChange || setLanguage)(value)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}
function CodeForm({ challenge, onAgain, onOther, onDone }) {
  const { t } = useText();
  const { busy, error, run } = useAction();
  const [code, setCode] = useState('');
  const [left, setLeft] = useState(challenge.resendSeconds);
  useEffect(() => {
    const timer = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(timer);
  }, []);
  return (
    <form
      className="op-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(async () => {
          await api.post('/farmer/auth/verify', {
            challengeId: challenge.challengeId,
            code,
          });
          await onDone();
        });
      }}
    >
      <div>
        <h1>{t('Enter the code')}</h1>
        <p>
          {t(
            'If this number is registered with an email address, a 6-digit code is on its way to that email.',
          )}
        </p>
      </div>
      <FieldInput label={t('6-digit code')}>
        <input
          className="fp-code"
          required
          autoFocus
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        />
      </FieldInput>
      <Problem>{error}</Problem>
      <button className="op-button" disabled={busy || code.length < 6}>
        {t(busy ? 'Checking…' : 'Sign in')}
      </button>
      <button
        type="button"
        className="op-button light"
        disabled={left > 0}
        onClick={onAgain}
      >
        {left > 0
          ? `${t('New code in')} ${left} ${t('seconds')}`
          : t('Send a new code')}
      </button>
      <button type="button" className="op-back" onClick={onOther}>
        <ArrowLeft size={18} />
        {t('Use another number')}
      </button>
    </form>
  );
}
function PhoneForm({ onDone }) {
  const { t } = useText();
  const { busy, error, run } = useAction();
  const [phone, setPhone] = useState('');
  const [challenge, setChallenge] = useState(null);
  const ask = () =>
    run(async () => {
      const { data } = await api.post('/farmer/auth/code', { phone });
      setChallenge(data.data);
    });
  if (challenge)
    return (
      <>
        <CodeForm
          key={challenge.challengeId}
          challenge={challenge}
          onAgain={ask}
          onOther={() => setChallenge(null)}
          onDone={onDone}
        />
        <Problem>{error}</Problem>
      </>
    );
  return (
    <form
      className="op-form"
      onSubmit={(event) => {
        event.preventDefault();
        ask();
      }}
    >
      <div>
        <h1>{t('Farmer sign-in')}</h1>
        <p>{t('See your bookings and bills, and ask for a machine.')}</p>
      </div>
      <FieldInput
        label={t('Mobile number')}
        hint={t('The number you gave our office')}
      >
        <input
          type="tel"
          required
          autoComplete="tel"
          pattern="\+?[\d ]{10,17}"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
      </FieldInput>
      <Problem>{error}</Problem>
      <button className="op-button" disabled={busy}>
        {t(busy ? 'Sending…' : 'Send me a code')}
      </button>
      <p className="op-note">
        <strong>{t('No email address?')}</strong>
        {t(
          'Ask our office for a sign-in link. It opens your account without a code.',
        )}
      </p>
    </form>
  );
}
/** A button, not an automatic visit: the link works only once. */
function LinkForm({ token, onDone, onOther }) {
  const { t } = useText();
  const { busy, error, run } = useAction();
  return (
    <div className="op-form">
      <div>
        <h1>{t('Open your account')}</h1>
        <p>{t('This link signs you in on this phone. It works once.')}</p>
      </div>
      <Problem>{error}</Problem>
      {!error && (
        <button
          type="button"
          className="op-button"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await api.post('/farmer/auth/link', { token });
              await onDone();
            })
          }
        >
          {t(busy ? 'Checking…' : 'Open my account')}
        </button>
      )}
      <button type="button" className="op-button light" onClick={onOther}>
        {t('Sign in with a code instead')}
      </button>
    </div>
  );
}
export function SignIn({ token, onDone, onOther }) {
  const { t } = useText();
  return (
    <div className="ag-site lg fp-sign-in">
      <aside>
        <picture>
          <source media="(max-width: 860px)" srcSet={photo('hero-small')} />
          <img src={photo('hero')} alt="" fetchPriority="high" />
        </picture>
        <a className="ag-logo" href="/">
          AgriDesk
        </a>
        <div className="lg-tagline">
          <p>{t('Request a machine')}</p>
        </div>
      </aside>
      <main>
        <a href="/" className="lg-back">
          <ArrowLeft size={17} /> {t('Back to website')}
        </a>
        <div className="lg-card">
          <LanguageChoice />
          {token ? (
            <LinkForm token={token} onOther={onOther} onDone={onDone} />
          ) : (
            <PhoneForm onDone={onDone} />
          )}
          {!token && (
            <a className="fp-team" href="/login?register=1">
              {t('New here? Create an account')}
            </a>
          )}
          <a className="fp-team" href="/login">
            {t('Sign in with email and password')}
          </a>
        </div>
      </main>
    </div>
  );
}
