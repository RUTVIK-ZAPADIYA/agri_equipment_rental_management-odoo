import { Link } from 'react-router-dom';
import { ChevronRight, IndianRupee, Tractor } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { money } from '../../utils/format';
import { BookingCard, CallOffice, Load } from './parts';
import { useText } from './text';
export function Home({ me }) {
  const { t, date, amount } = useText();
  const home = useApi('/farmer/home');
  return (
    <>
      <h1>
        {t('Hello')}, {me.name}
      </h1>
      <Load from={home}>
        {(h) => (
          <>
            {h.toConfirm.map((b) => (
              <section className="op-now" key={b._id}>
                <small>{t('Please confirm the work')}</small>
                <h2>{b.service}</h2>
                <p>
                  {[
                    amount(b.work.quantity ?? 0, b.work.unit),
                    b.field?.identifier,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                <Link className="op-button" to={'/bookings/' + b._id}>
                  {t('Check and confirm')}
                </Link>
              </section>
            ))}
            {h.duePaise > 0 && (
              <section>
                <Link className="op-card fp-due" to="/bills">
                  <IndianRupee size={24} />
                  <div>
                    <small>{t('To pay')}</small>
                    <strong>{money(h.duePaise)}</strong>
                    <small>
                      {h.openBills === 1 && h.nextBill.dueAt
                        ? `${t('due')} ${date(h.nextBill.dueAt)}`
                        : `${h.openBills} ${t(h.openBills === 1 ? 'open bill' : 'open bills')}`}
                    </small>
                  </div>
                  <ChevronRight size={20} />
                </Link>
              </section>
            )}
            <section>
              <h2>{t('Coming up')}</h2>
              {h.coming.length ? (
                h.coming.map((b) => <BookingCard key={b._id} booking={b} />)
              ) : (
                <p className="op-hint">
                  {t('No machine is booked. Ask for one whenever you need it.')}
                </p>
              )}
              <Link
                className={'op-button' + (h.toConfirm.length ? ' light' : '')}
                to="/request"
              >
                <Tractor size={20} />
                {t('Request a machine')}
              </Link>
              <CallOffice business={me.business} />
            </section>
          </>
        )}
      </Load>
    </>
  );
}
