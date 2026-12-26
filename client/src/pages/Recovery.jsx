import { useState } from 'react';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import { FieldInput } from '../components/common';
import { Button } from '../components/ui/button';
export function Recovery({ onBack }) {
  const [stage, setStage] = useState(0),
    [email, setEmail] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      if (stage === 0) await api.post('/auth/forgot-password', { email });
      else
        await api.post('/auth/reset-password', {
          email,
          password: form.get('password'),
          code: form.get('code').trim(),
        });
      setStage(stage + 1);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <h2>Reset password</h2>
      {stage === 2 ? (
        <p role="status">Password updated. Sign in with your new password.</p>
      ) : (
        <form onSubmit={submit}>
          <FieldInput label="Account email">
            <input
              required
              type="email"
              autoComplete="username"
              value={email}
              readOnly={stage === 1}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FieldInput>
          {stage === 1 && (
            <>
              <p>
                If the account is active, a reset code will arrive by email.
              </p>
              <FieldInput label="Email reset code">
                <input name="code" required autoComplete="one-time-code" />
              </FieldInput>
              <FieldInput label="New password">
                <input
                  name="password"
                  required
                  type="password"
                  autoComplete="new-password"
                  minLength={12}
                  maxLength={72}
                />
              </FieldInput>
            </>
          )}
          {error && <p role="alert">{error}</p>}
          <Button disabled={busy}>
            {stage === 0 ? 'Send reset code' : 'Save new password'}
          </Button>
        </form>
      )}
      <Button variant="ghost" onClick={onBack}>
        Back to sign in
      </Button>
    </>
  );
}
