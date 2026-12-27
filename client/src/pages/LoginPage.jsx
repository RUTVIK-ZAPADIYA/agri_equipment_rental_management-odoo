import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import '@fontsource-variable/dm-sans';
import '../modules/landing/styles/base.css';
import '../modules/landing/styles/login.css';
import { Logo } from '../modules/landing/Navigation';
import { photo } from '../modules/landing/catalog';
import { useAuth } from '../store/auth';
import { Login } from './Login';

export default function LoginPage() {
  const { connectionError, initialize } = useAuth();
  return (
    <div className="ag-site lg">
      <aside>
        <picture>
          <source media="(max-width: 860px)" srcSet={photo('hero-small')} />
          <img src={photo('hero')} alt="" fetchPriority="high" />
        </picture>
        <Logo />
        <div className="lg-tagline">
          <p>Moving Agriculture Forward.</p>
          <span>Bookings, machines, operators and billing in one place.</span>
        </div>
      </aside>
      <main>
        <Link to="/" className="lg-back">
          <ArrowLeft size={17} /> Back to website
        </Link>
        <div className="lg-card">
          {connectionError && (
            <p className="form-error" role="alert">
              The ERP is temporarily unavailable.{' '}
              <button onClick={initialize}>Retry connection</button>
            </p>
          )}
          <Login />
          <a className="lg-farmer" href="/farmer">
            Are you a farmer? Sign in here
          </a>
        </div>
      </main>
    </div>
  );
}
