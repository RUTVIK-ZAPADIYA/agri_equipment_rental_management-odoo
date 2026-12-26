import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../store/auth';
import { errorMessage } from '../utils/format';
import { Button } from '../components/ui/button';
import { FieldInput } from '../components/common';
<<<<<<< HEAD
import { Recovery } from './Recovery';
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
=======
import { ForgotPassword } from '../components/ForgotPassword';
import {
  isStrongPassword,
  passwordRequirement,
} from '../../../shared/password-policy';
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
export function Login() {
  const [email, setEmail] = useState(readEmail);
  const [remember, setRemember] = useState(Boolean(email));
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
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
        if (result.registrationComplete) {
          setRegistered(true);
          setMode('login');
          setOtp('');
        }
      } else {
        if (!isStrongPassword(password)) {
          setError(passwordRequirement);
          return;
        }
        if (mode === 'register') {
          if (password !== confirmPassword) {
            setError('Passwords do not match.');
            return;
          }
          await register({ name, email, password, confirmPassword });
        } else await login({ email, password });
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
<<<<<<< HEAD
    <div className="login-form-wrap">
      <span className="team-label">Team login</span>
      {mode === 'recovery' ? (
        <Recovery onBack={() => switchMode('login')} />
      ) : (
        <>
          <h2>
            {registered
              ? 'Registration submitted'
              : pendingChallenge
                ? 'Verify your email'
                : mode === 'register'
                  ? 'Create your account'
                  : 'Welcome back'}
          </h2>
          <p>
            {registered
              ? 'Your email is verified. The business owner must approve your account before you can sign in.'
              : pendingChallenge
                ? `Enter the six-digit code sent to ${email}.`
                : mode === 'register'
                  ? 'Register for team access. Email verification and owner approval are required.'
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
                      <small>
                        Use 12–72 characters. Roles are assigned by the business
                        owner.
                      </small>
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
=======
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
          {mode === 'forgot' ? (
            <ForgotPassword
              initialEmail={email}
              onBack={() => switchMode('login')}
            />
          ) : (
            <>
              <span className="eyebrow">YOUR DAILY WORKSPACE</span>
              <h2>
                {registered
                  ? 'Registration submitted'
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
                  : pendingChallenge
                    ? 'Verify your email'
                    : mode === 'register'
<<<<<<< HEAD
                      ? 'Register and send code'
                      : 'Login'}
                <ArrowRight size={17} />
              </Button>
              {pendingChallenge && (
                <div className="otp-actions">
=======
                      ? 'Create your account'
                      : 'Welcome back'}
              </h2>
              <p>
                {registered
                  ? 'Your email is verified. The business owner must approve your account before you can sign in.'
                  : pendingChallenge
                    ? `Enter the six-digit code sent to ${email}.`
                    : mode === 'register'
                      ? 'Register for team access. Email verification and owner approval are required.'
                      : 'Sign in to manage your rental business.'}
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
                            autoComplete={
                              mode === 'register'
                                ? 'new-password'
                                : 'current-password'
                            }
                            placeholder="Enter your password"
                            value={password}
                            aria-invalid={
                              password.length > 0 && !isStrongPassword(password)
                            }
                            aria-describedby="password-feedback"
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            maxLength={72}
                          />
                          <button
                            type="button"
                            aria-label={
                              show ? 'Hide password' : 'Show password'
                            }
                            onClick={() => setShow((s) => !s)}
                          >
                            {show ? <EyeOff size={18} /> : <Eye size={18} />}
                          </button>
                        </div>
                        <small
                          id="password-feedback"
                          role="status"
                          className={
                            password && !isStrongPassword(password)
                              ? 'password-warning'
                              : undefined
                          }
                        >
                          {password && isStrongPassword(password)
                            ? 'Strong password.'
                            : passwordRequirement}
                        </small>
                      </FieldInput>
                      {mode === 'register' && (
                        <FieldInput label="Confirm password" required>
                          <input
                            type={show ? 'text' : 'password'}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            maxLength={72}
                            required
                          />
                          <small>
                            Use 12–72 characters. Roles are assigned by the
                            business owner.
                          </small>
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
                            setOtp(
                              e.target.value.replace(/\D/g, '').slice(0, 6),
                            )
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
>>>>>>> 6fbf801dc220552f29146a514cf582902b9d7d12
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
                        {mode === 'register'
                          ? 'Back to registration'
                          : 'Back to sign in'}
                      </Button>
                    </div>
                  )}
                </form>
              )}
              {!pendingChallenge && mode === 'login' && !registered && (
                <div className="login-help">
                  <button
                    type="button"
                    className="auth-mode-switch"
                    disabled={busy}
                    onClick={() => switchMode('forgot')}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
              <div className="login-security">
                <ShieldCheck size={16} />
                <span>Secure access for your internal team</span>
              </div>
              {!pendingChallenge && !registered && (
                <div className="login-help">
                  {mode === 'register'
                    ? 'Already have an account?'
                    : 'Need an account?'}{' '}
                  <button
                    type="button"
                    className="auth-mode-switch"
                    disabled={busy}
                    onClick={() =>
                      switchMode(mode === 'register' ? 'login' : 'register')
                    }
                  >
                    {mode === 'register' ? 'Sign in' : 'Register'}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
