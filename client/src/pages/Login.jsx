import { useEffect, useState } from 'react';
import { Tractor, ArrowRight, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../store/auth';
import { errorMessage } from '../utils/format';
import { Button } from '../components/ui/button';
import { FieldInput } from '../components/common';
export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState('');
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState('');
  const { login, verifyOtp, resendOtp, cancelOtp, pendingChallenge } =
    useAuth();
  useEffect(() => {
    if (!pendingChallenge) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pendingChallenge]);
  const resendSeconds = pendingChallenge
    ? Math.max(
        0,
        Math.ceil(
          (new Date(pendingChallenge.resendAvailableAt).getTime() - now) / 1000,
        ),
      )
    : 0;
  const expired =
    pendingChallenge && new Date(pendingChallenge.expiresAt).getTime() <= now;
  async function submit(e) {
    e.preventDefault();
    setError('');
    setNotice('');
    setBusy(true);
    try {
      if (pendingChallenge) await verifyOtp(otp);
      else {
        await login({ email, password });
        setPassword('');
        setNow(Date.now());
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await resendOtp();
      setOtp('');
      setNow(Date.now());
      setNotice('A new code was sent. Use the latest email.');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="login-page">
      <aside className="login-story">
        <div className="brand">
          <span className="brand-icon">
            <Tractor size={25} />
          </span>
          <div>
            AgriDesk<small>RENTAL MANAGEMENT</small>
          </div>
        </div>
        <div className="login-story-content">
          <span className="banner-tag">
            <span />
            BUILT FOR THE WAY YOU WORK
          </span>
          <h1>
            Rooted in farming.
            <br />
            Ready for growth.
          </h1>
          <p>
            Bring your farmers, equipment, and services together. Spend less
            time on paperwork and more time moving your business forward.
          </p>
          <div className="login-tractor" aria-hidden="true">
            <Tractor strokeWidth={0.8} />
          </div>
        </div>
        <span className="login-footer">
          A better season starts with a well-run business.
        </span>
      </aside>
      <main className="login-main">
        <div className="login-form-wrap">
          <div className="mobile-brand">
            <Tractor />
            AgriDesk
          </div>
          <span className="eyebrow">YOUR DAILY WORKSPACE</span>
          <h2>{pendingChallenge ? 'Verify your email' : 'Welcome back'}</h2>
          <p>
            {pendingChallenge
              ? `Enter the six-digit code sent to ${email}.`
              : 'Sign in to manage your rental business.'}
          </p>
          <form onSubmit={submit}>
            {!pendingChallenge ? (
              <>
                <FieldInput label="Email address" required>
                  <input
                    type="email"
                    autoComplete="username"
                    placeholder="you@company.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </FieldInput>
                <FieldInput label="Password" required>
                  <div className="password-input">
                    <input
                      type={show ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      maxLength={72}
                    />
                    <button
                      type="button"
                      aria-label={show ? 'Hide password' : 'Show password'}
                      onClick={() => setShow((s) => !s)}
                    >
                      {show ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </FieldInput>
              </>
            ) : (
              <>
                <FieldInput label="Verification code" required>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    minLength={6}
                    maxLength={6}
                    value={otp}
                    onChange={(e) =>
                      setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))
                    }
                    placeholder="000000"
                    autoFocus
                    required
                    className="otp-input"
                  />
                </FieldInput>
                <p className="otp-hint" role="status">
                  {expired
                    ? 'This code has expired. Request a new code below.'
                    : `Code expires at ${new Date(pendingChallenge.expiresAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}. Check spam if the email is missing.`}
                </p>
              </>
            )}
            {notice && (
              <p className="otp-hint" role="status">
                {notice}
              </p>
            )}
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Button
              className="login-submit"
              disabled={busy || Boolean(expired)}
            >
              {busy
                ? 'Please wait…'
                : pendingChallenge
                  ? 'Verify and sign in'
                  : 'Send verification code'}
              <ArrowRight size={17} />
            </Button>
            {pendingChallenge && (
              <div className="otp-actions">
                <Button
                  type="button"
                  variant="outline"
                  onClick={resend}
                  disabled={busy || resendSeconds > 0}
                >
                  {resendSeconds > 0
                    ? `Resend in ${resendSeconds}s`
                    : 'Resend code'}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    cancelOtp();
                    setOtp('');
                    setError('');
                    setNotice('');
                  }}
                >
                  Back to sign in
                </Button>
              </div>
            )}
          </form>
          <div className="login-security">
            <ShieldCheck size={16} />
            <span>Secure access for your internal team</span>
          </div>
          <p className="login-help">
            Need access? Contact your business owner.
          </p>
        </div>
      </main>
    </div>
  );
}
