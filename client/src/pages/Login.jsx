import { useState } from 'react';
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
  const login = useAuth((s) => s.login);
  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login({ email, password });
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
          <h2>Welcome back</h2>
          <p>Sign in to manage your rental business.</p>
          <form onSubmit={submit}>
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
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            <Button className="login-submit" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
              <ArrowRight size={17} />
            </Button>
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
