import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import { Button } from './ui/button';
import { FieldInput } from './common';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';

export function ForgotPassword({ initialEmail, onBack }) {
  const [email, setEmail] = useState(initialEmail);
  const [challenge, setChallenge] = useState(null);
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = challenge
    ? Math.max(
        0,
        Math.ceil(
          (new Date(challenge.resendAvailableAt).getTime() - now) / 1000,
        ),
      )
    : 0;
  const expired = challenge && new Date(challenge.expiresAt).getTime() <= now;
  async function requestCode() {
    const { data } = await api.post('/auth/forgot-password', { email });
    setChallenge(data.data);
    setOtp('');
    setNow(Date.now());
  }
  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (!challenge) await requestCode();
      else {
        if (!isStrongPassword(password)) throw new Error(passwordRequirement);
        if (password !== confirmation)
          throw new Error('Passwords do not match.');
        await api.post('/auth/reset-password', {
          challengeId: challenge.challengeId,
          otp,
          password,
          confirmPassword: confirmation,
        });
        setPassword('');
        setConfirmation('');
        setDone(true);
      }
    } catch (err) {
      setError(err.response ? errorMessage(err) : err.message);
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError('');
    try {
      await requestCode();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section>
      <h2>{done ? 'Password reset complete' : 'Reset your password'}</h2>
      {done ? (
        <p role="status">
          Your password has been updated. Sign in with your new password and
          verify your email to continue.
        </p>
      ) : (
        <form onSubmit={submit}>
          <p>
            {challenge
              ? challenge.message
              : 'Enter your account email to request a password reset code.'}
          </p>
          <FieldInput label="Email address" required>
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              readOnly={Boolean(challenge)}
              onChange={(e) => setEmail(e.target.value)}
            />
          </FieldInput>
          {challenge && (
            <>
              <FieldInput label="Reset code" required>
                <input
                  autoComplete="one-time-code"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) =>
                    setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                />
              </FieldInput>
              <p className="otp-hint" role="status">
                {expired
                  ? 'Code expired. Request a new code below.'
                  : 'Use the latest six-digit code from your email. Check your spam folder.'}
              </p>
              <FieldInput label="New password" required>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={72}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-describedby="reset-password-feedback"
                  aria-invalid={
                    Boolean(password) && !isStrongPassword(password)
                  }
                />
                <small
                  id="reset-password-feedback"
                  role="status"
                  className={
                    password && !isStrongPassword(password)
                      ? 'password-warning'
                      : undefined
                  }
                >
                  {isStrongPassword(password)
                    ? 'Strong password.'
                    : passwordRequirement}
                </small>
              </FieldInput>
              <FieldInput label="Confirm new password" required>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  maxLength={72}
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                />
              </FieldInput>
            </>
          )}
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <Button className="login-submit" disabled={busy || Boolean(expired)}>
            {busy
              ? 'Please wait…'
              : challenge
                ? 'Reset password'
                : 'Send reset code'}
          </Button>
          {challenge && (
            <div className="otp-actions">
              <Button
                type="button"
                variant="outline"
                disabled={busy || remaining > 0}
                onClick={resend}
              >
                {remaining ? `Resend in ${remaining}s` : 'Resend code'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  setChallenge(null);
                  setOtp('');
                  setError('');
                }}
              >
                Change email
              </Button>
            </div>
          )}
        </form>
      )}
      <div className="login-help">
        <button
          type="button"
          className="auth-mode-switch"
          disabled={busy}
          onClick={onBack}
        >
          Back to sign in
        </button>
      </div>
    </section>
  );
}
