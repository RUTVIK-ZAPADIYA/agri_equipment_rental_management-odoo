import { Link } from 'react-router-dom';
import { machines, navLinks } from '../catalog';
import { Logo } from '../Navigation';
import { ContactDetails } from './Contact';

export function Footer({ services, enquire }) {
  return (
    <footer className="ft">
      <div className="ag-shell">
        <div className="ft-grid">
          <div>
            <Logo />
            <p>
              Farm machinery rental and operator services for every stage of the
              growing season.
            </p>
            <ContactDetails />
          </div>
          <nav aria-label="Footer">
            <h3>Explore</h3>
            {navLinks.map(([id, label]) => (
              <a key={id} href={'#' + id}>
                {label}
              </a>
            ))}
            <a href="/farmer">Farmer login</a>
            <Link to="/login">ERP Login</Link>
          </nav>
          <div>
            <h3>Services</h3>
            {services.map((service, i) => (
              <button key={service.name} onClick={() => enquire(i)}>
                {service.name}
              </button>
            ))}
          </div>
          <div>
            <h3>Equipment</h3>
            {machines.map((machine) => (
              <a key={machine.name} href="#equipment">
                {machine.name}
              </a>
            ))}
          </div>
        </div>
        <p className="ft-legal">
          © {new Date().getFullYear()} AgriDesk. All rights reserved.
        </p>
      </div>
    </footer>
  );
}
