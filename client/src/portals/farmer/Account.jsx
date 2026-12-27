import { useState } from 'react';
import { LogOut, MessageCircle } from 'lucide-react';
import { api } from '../../services/api';
import { Details } from '../../components/common';
import { CallOffice, MessageForm, Problem, useAction } from './parts';
import { LanguageChoice } from './SignIn';
import { useLanguage, useText } from './text';
export function Account({ me, onSignedOut }) {
  const { t, amount } = useText();
  const setLanguage = useLanguage((s) => s.setLanguage);
  const { busy, error, run } = useAction();
  const [writing, setWriting] = useState(false);
  const change = (language) =>
    run(async () => {
      await api.patch('/farmer/me', { language });
      setLanguage(language);
    });
  return (
    <>
      <h1>{t('Account')}</h1>
      <Problem>{error}</Problem>
      <section className="fp-details">
        <h2>{t('Your details')}</h2>
        <Details
          items={[
            [me.name, me.phone],
            me.village && [t('Village'), me.village],
            me.email && [t('Email'), me.email],
          ]}
        />
      </section>
      <section>
        <h2>{t('Your fields')}</h2>
        {me.fields.length ? (
          <ul className="op-queue">
            {me.fields.map((f) => (
              <li key={f._id}>
                <strong>{f.identifier}</strong>
                <small>
                  {[amount(f.areaAcres, 'Acre'), f.location, f.crop]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </li>
            ))}
          </ul>
        ) : (
          <p className="op-hint">{t('No fields registered yet.')}</p>
        )}
      </section>
      <section>
        <h2>{t('Language')}</h2>
        <LanguageChoice onChange={change} />
        <p className="op-hint">
          {t('Messages from us use this language too.')}
        </p>
      </section>
      <section>
        <h2>{t('Help')}</h2>
        <p className="op-hint">
          {t('Something wrong? Send us a message and we correct it.')}
        </p>
        {writing ? (
          <MessageForm onClose={() => setWriting(false)} />
        ) : (
          <button
            type="button"
            className="op-button light"
            onClick={() => setWriting(true)}
          >
            <MessageCircle size={20} />
            {t('Write to the office')}
          </button>
        )}
        <CallOffice business={me.business} />
      </section>
      <section>
        <button
          type="button"
          className="op-button danger"
          disabled={busy}
          onClick={() =>
            run(async () => {
              await api.post('/farmer/auth/logout');
              onSignedOut();
            })
          }
        >
          <LogOut size={20} />
          {t('Sign out')}
        </button>
        <p className="op-hint">{t('This signs you out on every phone.')}</p>
      </section>
    </>
  );
}
