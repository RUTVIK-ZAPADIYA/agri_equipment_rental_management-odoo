import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, LogIn } from 'lucide-react';
import { Magnetic } from '../Magnetic';

const ease = [0.2, 0.7, 0.2, 1];
export function HeroCopy() {
  const reduced = useReducedMotion();
  const enter = (delay) => ({
    initial: reduced ? false : { opacity: 0, y: 22 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.8, delay, ease },
  });
  return (
    <div className="ag-shell ag-hero">
      <h1>
        {['Moving Agriculture', 'Forward.'].map((line, i) => (
          <span className="ag-line" key={line}>
            <motion.span
              initial={reduced ? false : { y: '105%' }}
              animate={{ y: 0 }}
              transition={{ duration: 1, delay: 0.1 + i * 0.12, ease }}
            >
              {line}{' '}
            </motion.span>
          </span>
        ))}
      </h1>
      <motion.p className="ag-hero-lead" {...enter(0.45)}>
        Powering Every Acre. Empowering Every Farmer.
      </motion.p>
      <motion.p {...enter(0.55)}>
        From field preparation to harvesting, we provide reliable agricultural
        machinery, professional operators and smarter rental solutions that help
        farming operations move forward.
      </motion.p>
      <motion.div className="ag-actions" {...enter(0.65)}>
        <Magnetic>
          <a href="#services" className="ag-btn ag-fresh">
            Explore Our Services <ArrowRight size={18} />
          </a>
        </Magnetic>
        <Magnetic>
          <Link to="/login" className="ag-btn ag-outline">
            Access ERP <LogIn size={17} />
          </Link>
        </Magnetic>
      </motion.div>
    </div>
  );
}
