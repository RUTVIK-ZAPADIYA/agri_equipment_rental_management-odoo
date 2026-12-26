import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Plus } from 'lucide-react';
import { testimonials } from '../catalog';

/** Hidden until the business adds feedback customers agreed to publish. */
export function Testimonials({ items = testimonials }) {
  const [index, setIndex] = useState(0);
  if (!items.length) return null;
  const item = items[index];
  const move = (step) => setIndex((index + step + items.length) % items.length);
  return (
    <section className="ag-section ts" aria-label="Customer feedback">
      <div className="ag-shell">
        <AnimatePresence mode="wait" initial={false}>
          <motion.figure
            key={index}
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -24 }}
            transition={{ duration: 0.3 }}
          >
            <blockquote>{item.quote}</blockquote>
            <figcaption>
              {item.photo && <img src={item.photo} alt="" />}
              <b>{item.name || 'AgriDesk customer'}</b>
              {item.village && <span>{item.village}</span>}
            </figcaption>
          </motion.figure>
        </AnimatePresence>
        {items.length > 1 && (
          <div className="sh-arrows">
            <button aria-label="Previous feedback" onClick={() => move(-1)}>
              <ArrowLeft />
            </button>
            <button aria-label="Next feedback" onClick={() => move(1)}>
              <ArrowRight />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}

const questions = [
  [
    'Does an operator come with the machine?',
    'For fieldwork such as rotavating, sowing and harvesting, an operator is assigned with the equipment. Small tools can be hired by the day.',
  ],
  [
    'How is the price worked out?',
    'Each service is priced by the hour, acre or day. The rate is recorded when you book, and the bill follows the work measured in your field.',
  ],
  [
    'Can I check the work before I am billed?',
    'Yes. The recorded hours or acres are shared with you to confirm before the bill is prepared.',
  ],
  [
    'What happens if it rains on my date?',
    'Tell the team as early as you can. Your booking can be moved to another free time.',
  ],
  [
    'Can several farmers book together?',
    'Yes. Neighbouring farmers can ask for a group booking, and the team may agree a different rate for it.',
  ],
  [
    'Is my request a confirmed booking?',
    'Not yet. The team checks equipment, operator and timing first, then confirms the booking with you.',
  ],
];
export function Questions() {
  return (
    <section className="ag-section fq">
      <div className="ag-shell fq-grid">
        <div>
          <h2>Frequently asked questions</h2>
          <p>
            Something else on your mind? <a href="#contact">Ask the team</a>.
          </p>
        </div>
        <div>
          {questions.map(([question, answer]) => (
            <details key={question} name="faq">
              <summary>
                {question}
                <Plus size={20} aria-hidden="true" />
              </summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
