import { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { photo, rupees } from '../catalog';

export function Services({ services, enquire }) {
  const [active, setActive] = useState(0);
  return (
    <section id="services" className="ag-section sv">
      <div className="ag-shell">
        <div className="ag-heading">
          <h2>Our Services</h2>
          <p>
            Four ways to get work done in your field, each with a clear unit
            price. Operators and timing are confirmed with your booking.
          </p>
        </div>
        <div className="sv-row">
          {services.map((item, i) => (
            <article
              key={item.name}
              className="sv-card"
              data-open={active === i}
              onPointerEnter={(event) =>
                event.pointerType === 'mouse' && setActive(i)
              }
            >
              <div className="sv-image">
                <img loading="lazy" src={photo(item.image)} alt="" />
              </div>
              <button
                className="sv-title"
                aria-expanded={active === i}
                aria-controls={'service-' + i}
                onClick={() => setActive(i)}
              >
                <h3>{item.name}</h3>
                <span className="sv-price">
                  <b>{rupees(item.ratePaise)}</b> / {item.unit.toLowerCase()}
                </span>
              </button>
              <div
                className="sv-detail"
                id={'service-' + i}
                inert={active !== i}
              >
                <div>
                  <p>{item.description}</p>
                  {item.equipment && (
                    <p className="sv-equipment">{item.equipment}</p>
                  )}
                  <button className="ag-btn ag-dark" onClick={() => enquire(i)}>
                    Explore service <ArrowUpRight size={17} />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
        <p className="ag-note">
          {services[0]?.live
            ? 'Current standard rates. The final price is confirmed with your booking.'
            : 'Initial standard rates. Ask the team to confirm the current price.'}
        </p>
      </div>
    </section>
  );
}
