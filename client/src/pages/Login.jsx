import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../store/auth';
import { errorMessage } from '../utils/format';
import { Button } from '../components/ui/button';
import { FieldInput } from '../components/common';
import { VillageChoice } from '../components/VillageChoice';
import { ForgotPassword } from '../components/ForgotPassword';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
const rememberedEmailKey = 'agridesk.rememberedEmail';
function readEmail() {
  try {
    return localStorage.getItem(rememberedEmailKey) || '';
  } catch {
    return '';
  }
}
function saveEmail(value) {
  try {
    if (value) localStorage.setItem(rememberedEmailKey, value);
    else localStorage.removeItem(rememberedEmailKey);
  } catch {
    /* Restricted storage must not block sign-in. */
  }
}
export function Login() {
  const [email, setEmail] = useState(readEmail);
  const [remember, setRemember] = useState(Boolean(email));
  const [mode, setMode] = useState(() =>
    new URLSearchParams(window.location.search).has('register')
      ? 'register'
      : 'login',
  );
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [village, setVillage] = useState({});
  const [confirmPassword, setConfirmPassword] = useState('');
  const [registered, setRegistered] = useState(false);
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [otp, setOtp] = useState('');
  const [now, setNow] = useState(Date.now);
  const [notice, setNotice] = useState('');
  const { login, register, verifyOtp, resendOtp, cancelOtp, pendingChallenge } =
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
      if (pendingChallenge) {
        const result = await verifyOtp(otp);
        if (result.user) {
          saveEmail(remember ? email : '');
          window.history.replaceState(
            window.history.state,
            '',
            location.pathname + location.search,
          );
          window.scrollTo(0, 0);
        }
        if (result.approvalRequired) {
          setRegistered(true);
          setMode('login');
          setOtp('');
        }
      } else {
        if (mode === 'register') {
          if (!isStrongPassword(password)) {
            setError(passwordRequirement);
            return;
          }
          if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
          }
          await register({
            name,
            email,
            phone,
            ...village,
            password,
            confirmPassword,
          });
        } else {
          // The API rejects these before checking the account.
          if (!isStrongPassword(password)) {
            setError(
              'Check your password. If it is an older, shorter one, choose “Forgot password?” to set a new one.',
            );
            return;
          }
          await login({ email, password });
        }
        setPassword('');
        setConfirmPassword('');
        setNow(Date.now());
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  function switchMode(next) {
    cancelOtp();
    setMode(next);
    setShow(false);
    setPassword('');
    setConfirmPassword('');
    setOtp('');
    setError('');
    setNotice('');
    setRegistered(false);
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
    <div className="login-form-wrap">
      <span className="team-label">Team login</span>
      {mode === 'recovery' ? (
        <ForgotPassword
          initialEmail={email}
          onBack={() => switchMode('login')}
        />
      ) : (
        <>
          <h2>
            {registered
              ? 'Registration submitted'
              : pendingChallenge
                ? 'Verify your email'
                : mode === 'register'
                  ? 'Create your farmer account'
                  : 'Welcome back'}
          </h2>
          <p>
            {registered
              ? 'Your email is verified. Our office will check your details and open your account. After that you can sign in here.'
              : pendingChallenge
                ? `Enter the six-digit code sent to ${email}.`
                : mode === 'register'
                  ? 'For farmers: request machines and see your bookings and bills. We send a code to your email to confirm it.'
                  : 'Enter your details to receive a sign-in code by email.'}
          </p>
          {registered ? (
            <Button
              className="login-submit"
              onClick={() => switchMode('login')}
            >
              Back to sign in
              <ArrowRight size={17} />
            </Button>
          ) : (
            <form onSubmit={submit}>
              {!pendingChallenge ? (
                <>
                  {mode === 'register' && (
                    <FieldInput label="Full name" required>
                      <input
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        minLength={2}
                        maxLength={100}
                        required
                      />
                    </FieldInput>
                  )}
                  <FieldInput label="Email address" required>
                    <input
                      type="email"
                      autoComplete="username"
                      placeholder="you@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </FieldInput>
                  {mode === 'register' && (
                    <>
                      <FieldInput label="Mobile number" required>
                        <input
                          type="tel"
                          autoComplete="tel"
                          pattern="\+?[\d ]{10,17}"
                          title="Enter a mobile number with at least 10 digits"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          required
                        />
                      </FieldInput>
                      <VillageChoice value={village} onChange={setVillage} />
                    </>
                  )}
                  <FieldInput label="Password" required>
                    <div className="password-input">
                      <input
                        type={show ? 'text' : 'password'}
                        autoComplete={
                          mode === 'register'
                            ? 'new-password'
                            : 'current-password'
                        }
                        placeholder="Enter your password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        maxLength={72}
                        minLength={mode === 'register' ? 12 : undefined}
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
                  {mode === 'register' && (
                    <p
                      className={`password-feedback ${password && !isStrongPassword(password) ? 'password-warning' : ''}`}
                      role="status"
                    >
                      {isStrongPassword(password)
                        ? 'Strong password.'
                        : passwordRequirement}
                    </p>
                  )}
                  {mode === 'register' && (
                    <FieldInput label="Confirm password" required>
                      <input
                        type={show ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        minLength={12}
                        maxLength={72}
                        required
                      />
                    </FieldInput>
                  )}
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
              {!pendingChallenge && mode === 'login' && (
                <div className="login-options">
                  <label>
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(event) => {
                        setRemember(event.target.checked);
                        if (!event.target.checked) saveEmail('');
                      }}
                    />
                    Remember my email
                  </label>
                  <button
                    className="auth-mode-switch"
                    type="button"
                    disabled={busy}
                    onClick={() => switchMode('recovery')}
                  >
                    Forgot password?
                  </button>
                </div>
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
                    ? pendingChallenge.purpose === 'registration'
                      ? 'Verify and register'
                      : 'Verify and sign in'
                    : mode === 'register'
                      ? 'Register and send code'
                      : 'Login'}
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
                    {mode === 'register'
                      ? 'Back to registration'
                      : 'Back to sign in'}
                  </Button>
                </div>
              )}
            </form>
          )}
          {mode === 'login' && !registered && (
            <div className="login-security">
              <ShieldCheck size={16} />
              <span>Team accounts are created by the business owner</span>
            </div>
          )}
          {!pendingChallenge && !registered && (
            <div className="login-help">
              {mode === 'register' ? 'Already have an account?' : 'New farmer?'}{' '}
              <button
                type="button"
                className="auth-mode-switch"
                disabled={busy}
                onClick={() =>
                  switchMode(mode === 'register' ? 'login' : 'register')
                }
              >
                {mode === 'register' ? 'Sign in' : 'Create an account'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
