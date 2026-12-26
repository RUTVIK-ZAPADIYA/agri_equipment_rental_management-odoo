import { motion, useReducedMotion } from 'framer-motion';
import { photo } from '../catalog';

const steps = [
  [
    'Choose Your Agricultural Service.',
    'Pick the field operation or tool you need and check its rate.',
  ],
  [
    'Submit Your Rental Request.',
    'Send your village, field details and preferred date to our team.',
  ],
  [
    'Equipment and Operator Allocation.',
    'We confirm the time and match a machine and operator to the job.',
  ],
  [
    'Complete Your Agricultural Work.',
    'Check the recorded hours or acres before the bill is prepared.',
  ],
];
export function Process() {
  const reduced = useReducedMotion();
  const view = { once: true, amount: 0.45 };
  return (
    <section id="how" className="ag-section pr">
      <div className="ag-shell">
        <div className="ag-heading">
          <h2>How It Works</h2>
          <p>Four steps between a job on your list and a finished field.</p>
        </div>
        <ol>
          {steps.map(([title, text], i) => (
            <motion.li
              key={title}
              initial={reduced ? false : 'hidden'}
              whileInView="shown"
              viewport={view}
            >
              <motion.i
                className="pr-line"
                aria-hidden="true"
                variants={{ hidden: { scale: 0 }, shown: { scale: 1 } }}
                transition={{ duration: 0.7, delay: i * 0.22 }}
              />
              <motion.span
                aria-hidden="true"
                variants={{
                  hidden: { backgroundColor: '#dfe9d9', color: '#123d2a' },
                  shown: { backgroundColor: '#267a45', color: '#ffffff' },
                }}
                transition={{ duration: 0.4, delay: i * 0.22 }}
              >
                {i + 1}
              </motion.span>
              <h3>{title}</h3>
              <p>{text}</p>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}

const reasons = [
  [
    'Reliable Machinery',
    'Service is scheduled by date and engine hours, so a machine is looked after before it reaches your field.',
  ],
  [
    'Professional Operators',
    'The person at the wheel is assigned to your job and knows the machine.',
  ],
  [
    'Transparent Pricing',
    'The rate is fixed when you book. You check the measured work before you are billed.',
  ],
  [
    'Convenient Booking',
    'Ask for the window that suits your crop, and move it when it rains.',
  ],
  [
    'Multiple Agricultural Services',
    'One team for soil preparation, sowing, crop care and harvest.',
  ],
  [
    'Customer Support',
    'Talk to the rental team about schedules, equipment or a bill.',
  ],
];
export function Reasons() {
  return (
    <section className="ag-section wy">
      <div className="ag-shell wy-grid">
        <div className="wy-side">
          <h2>Why farmers choose us</h2>
          <img
            loading="lazy"
            src={photo('sow-small')}
            alt="A tractor and seed drill working at sunrise"
          />
        </div>
        <dl>
          {reasons.map(([title, text]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
