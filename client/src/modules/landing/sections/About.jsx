import { useEffect, useRef } from 'react';
import { animate, useInView, useReducedMotion } from 'framer-motion';
import { initialStats, photo } from '../catalog';

const points = [
  ['Reliable agricultural machinery', 'serviced by date and engine hours'],
  ['Experienced operators', 'assigned with the machine for fieldwork'],
  ['Transparent pricing', 'by the hour, acre or day, agreed up front'],
  ['Convenient booking', 'around your crop calendar and the weather'],
  ['Multiple agricultural services', 'from the first pass to the harvest'],
  ['Operational support', 'from scheduling through to the final bill'],
];
export function About() {
  return (
    <section id="about" className="ag-section ab">
      <div className="ag-shell ab-grid">
        <h2>Driving the Future of Agriculture.</h2>
        <figure>
          <img
            loading="lazy"
            src={photo('about')}
            alt="A farmer and a machine operator look over a job on a tablet beside a tractor"
          />
        </figure>
        <div className="ab-copy">
          <p className="ab-lead">
            Good machinery changes what a season can deliver. Owning it should
            not be the price of using it.
          </p>
          <p>
            We rent agricultural machinery to farmers who need it for days, not
            years. You get a maintained machine and a person who knows how to
            run it, without the cost of buying, storing and repairing it.
          </p>
          <ul>
            {points.map(([title, detail]) => (
              <li key={title}>
                <b>{title}</b> {detail}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Counter({ value, suffix = '', label }) {
  const ref = useRef(null);
  const visible = useInView(ref, { once: true });
  const reduced = useReducedMotion();
  const text = (n) => Math.round(n).toLocaleString('en-IN') + suffix;
  useEffect(() => {
    if (!visible || reduced) return;
    const node = ref.current;
    const run = animate(0, value, {
      duration: 1.4,
      ease: [0.16, 0.8, 0.3, 1],
      onUpdate: (n) => {
        node.textContent = Math.round(n).toLocaleString('en-IN') + suffix;
      },
    });
    return () => run.stop();
  }, [visible, reduced, value, suffix]);
  return (
    <div>
      <dt>{label}</dt>
      <dd ref={ref}>{text(value)}</dd>
    </div>
  );
}

export function Stats({ data }) {
  // Partial records would understate the business, so use live totals only
  // once every measure has been entered in the ERP.
  const live =
    data && Object.values(data.stats).every((n) => n > 0) ? data.stats : null;
  const stats = live || initialStats;
  return (
    <section className="st" aria-label="Business statistics">
      <div className="ag-shell">
        <dl key={live ? 'live' : 'initial'}>
          <Counter value={stats.farmers} label="Farmers Served" />
          <Counter value={stats.villages} label="Villages Covered" />
          <Counter
            value={stats.equipment}
            suffix={live ? '' : '+'}
            label="Equipment Fleet"
          />
          <Counter value={stats.services} label="Agricultural Services" />
        </dl>
        <p>
          {live
            ? 'Totals from our rental records.'
            : 'Approximate figures from our business profile, not live totals.'}
        </p>
      </div>
    </section>
  );
}
