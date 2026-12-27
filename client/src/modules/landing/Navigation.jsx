import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Menu, UserRound, X } from 'lucide-react';
import { navLinks } from './catalog';

export function Logo() {
  return (
    <Link className="ag-logo" to="/#home" aria-label="AgriDesk home">
      <span className="ag-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      AgriDesk
    </Link>
  );
}

function useActiveSection() {
  const [state, setState] = useState({ active: 'home', solid: false });
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.4;
      const active =
        navLinks
          .map(([id]) => document.getElementById(id))
          .filter((el) => el && el.getBoundingClientRect().top < line)
          .sort((a, b) => a.offsetTop - b.offsetTop)
          .at(-1)?.id || 'home';
      const solid = window.scrollY > 40;
      setState((previous) =>
        previous.active === active && previous.solid === solid
          ? previous
          : { active, solid },
      );
    };
    const queue = () => {
      frame ||= requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
    };
  }, []);
  return state;
}

export function Navigation() {
  const [open, setOpen] = useState(false);
  const { active, solid } = useActiveSection();
  const toggle = useRef(null);
  useEffect(() => {
    if (!open) return;
    const close = (event) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggle.current?.focus();
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);
  return (
    <header className={'ag-header' + (solid || open ? ' ag-solid' : '')}>
      <div className="ag-bar">
        <Logo />
        <nav
          id="ag-menu"
          aria-label="Main menu"
          className={open ? 'ag-expanded' : ''}
          onClick={() => setOpen(false)}
        >
          {navLinks.map(([id, label]) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={active === id ? 'location' : undefined}
            >
              {active === id && (
                <motion.i
                  layoutId="ag-nav-active"
                  transition={{ type: 'spring', stiffness: 420, damping: 36 }}
                />
              )}
              <span>{label}</span>
            </a>
          ))}
          <a className="ag-farmer" href="/farmer">
            <span>Farmer login</span>
          </a>
        </nav>
        <Link className="ag-login" to="/login">
          <UserRound size={17} />
          ERP Login
        </Link>
        <button
          className="ag-toggle"
          ref={toggle}
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="ag-menu"
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  );
}
