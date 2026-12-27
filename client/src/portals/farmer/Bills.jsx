import { ChevronRight } from 'lucide-react';
import { useApi } from '../../hooks/useApi';
import { money } from '../../utils/format';
import { Load, State } from './parts';
import { useText } from './text';
const states = {
  Paid: ['paid', 'Paid'],
  Issued: ['pending', 'Not paid'],
  'Partially Paid': ['pending', 'Partly paid'],
  Void: ['cancelled', 'Cancelled'],
};
export function Bills() {
  const { t, date } = useText();
  const bills = useApi('/farmer/bills');
  return (
    <>
      <h1>{t('Bills')}</h1>
      <Load from={bills}>
        {(rows) => {
          const due = rows.reduce((sum, b) => sum + b.balancePaise, 0);
          if (!rows.length)
            return <p className="op-hint">{t('No bills yet.')}</p>;
          return (
            <>
              <section className={'op-now' + (due ? '' : ' idle')}>
                <small>{t(due ? 'To pay' : 'Nothing to pay')}</small>
                {due > 0 && <h2>{money(due)}</h2>}
                <p>{t('Open a bill to pay it or save it as a PDF.')}</p>
              </section>
              <section>
                {/* Unpaid bills come first. */}
                {[...rows]
                  .sort((a, b) => (b.balancePaise > 0) - (a.balancePaise > 0))
                  .map((b) => (
                    <a className="op-card" key={b._id} href={b.path}>
                      <div>
                        <header>
                          <strong>
                            {money(b.balancePaise || b.totalPaise)}
                          </strong>
                          <State tone={states[b.status][0]}>
                            {t(states[b.status][1])}
                          </State>
                        </header>
                        <small>
                          {[b.service, b.number].filter(Boolean).join(' · ')}
                          <br />
                          {b.balancePaise > 0 && b.dueAt
                            ? `${t('due')} ${date(b.dueAt)}`
                            : b.issuedAt && date(b.issuedAt)}
                        </small>
                      </div>
                      <ChevronRight size={20} />
                    </a>
                  ))}
              </section>
            </>
          );
        }}
      </Load>
    </>
  );
}
