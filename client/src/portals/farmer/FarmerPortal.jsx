import { useCallback, useEffect, useState } from 'react';
import {
  BrowserRouter,
  NavLink,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import {
  CalendarDays,
  House,
  IndianRupee,
  Phone,
  Tractor,
  UserRound,
} from 'lucide-react';
import { Loading } from '../../components/common';
import { api } from '../../services/api';
import { forget } from '../../services/cache';
import { errorMessage } from '../../utils/format';
import { Account } from './Account';
import { Bills } from './Bills';
import { BookingPage, Bookings } from './Bookings';
import { Home } from './Home';
import { Load } from './parts';
import { RequestMachine } from './RequestMachine';
import { SignIn } from './SignIn';
import { useLanguage, useText } from './text';
const tabs = [
  ['/', 'Home', House],
  ['/bookings', 'Bookings', CalendarDays],
  ['/request', 'Request', Tractor],
  ['/bills', 'Bills', IndianRupee],
  ['/account', 'Account', UserRound],
];
// The token stays in the part of the address that is never sent to a server.
const linkToken = () =>
  /^#([\w-]{43})$/.exec(window.location.hash)?.[1] || null;
function Screens({ me, onSignedOut }) {
  const { t } = useText();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="op-shell fp-shell">
      <a className="skip-link" href="#main">
        {t('Skip to content')}
      </a>
      <header>
        <strong>{me.business.name}</strong>
        {me.business.phone && (
          <a
            className="op-status"
            href={'tel:' + me.business.phone.replace(/[^\d+]/g, '')}
          >
            <Phone size={16} />
            {t('Call')}
          </a>
        )}
      </header>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route path="/" element={<Home me={me} />} />
          <Route path="/bookings" element={<Bookings />} />
          <Route path="/bookings/:id" element={<BookingPage me={me} />} />
          <Route path="/request" element={<RequestMachine me={me} />} />
          <Route path="/bills" element={<Bills />} />
          <Route
            path="/account"
            element={<Account me={me} onSignedOut={onSignedOut} />}
          />
          <Route
            path="*"
            element={
              <p className="op-note">{t('This page does not exist.')}</p>
            }
          />
        </Routes>
      </main>
      <nav aria-label={t('Main navigation')}>
        {tabs.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end={to === '/'}>
            <Icon size={22} />
            {t(label)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
/**
 * Farmers have their own session. It is separate from the team's accounts, so
 * this portal never asks who is signed in there.
 */
export default function FarmerPortal() {
  const [me, setMe] = useState(undefined);
  const [error, setError] = useState('');
  const { language, setLanguage } = useLanguage();
  const load = useCallback(
    () =>
      api
        .get('/farmer/me')
        .then(({ data }) => {
          setLanguage(data.data.language);
          setMe(data.data);
          // The bill page can then offer the way back.
          sessionStorage.setItem('farmer-portal', '1');
          setError('');
        })
        .catch((e) => {
          if (e.response?.status === 401) setMe(null);
          else setError(errorMessage(e));
        }),
    [setLanguage],
  );
  useEffect(() => {
    // One person's records are never shown to the next.
    const ended = () => {
      forget();
      setMe(null);
    };
    window.addEventListener('session-expired', ended);
    load();
    return () => window.removeEventListener('session-expired', ended);
  }, [load]);
  useEffect(() => {
    document.documentElement.lang = language === 'Hindi' ? 'hi' : 'en-IN';
  }, [language]);
  // A new sign-in link opens the account it belongs to, not the current one.
  const [link, setLink] = useState(linkToken);
  useEffect(() => {
    // Opened in a tab that already shows the portal.
    const changed = () => linkToken() && setLink(linkToken());
    window.addEventListener('hashchange', changed);
    return () => window.removeEventListener('hashchange', changed);
  }, []);
  const leaveLink = () => {
    window.history.replaceState(null, '', '/farmer');
    setLink(null);
  };
  if (link || me === null)
    return (
      <SignIn
        key={link}
        token={link}
        onOther={leaveLink}
        onDone={async () => {
          forget();
          await load();
          if (link) leaveLink();
        }}
      />
    );
  if (!me)
    return (
      <div className="initial-loading">
        {error ? <Load from={{ error, reload: load }} /> : <Loading rows={3} />}
      </div>
    );
  return (
    <BrowserRouter basename="/farmer">
      <Screens
        me={me}
        onSignedOut={() => {
          forget();
          setMe(null);
        }}
      />
    </BrowserRouter>
  );
}
