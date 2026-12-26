import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Copy, Mail, MapPin, Phone, Send } from 'lucide-react';
import { business, photo } from '../catalog';
import { sendRequest, shareDraft } from '../enquiry-draft';

export function ContactDetails() {
  return (
    <address>
      {business.phone && (
        <a href={'tel:' + business.phone}>
          <Phone size={18} /> {business.phone}
        </a>
      )}
      {business.email && (
        <a href={'mailto:' + business.email}>
          <Mail size={18} /> {business.email}
        </a>
      )}
      {business.location && (
        <span>
          <MapPin size={18} /> {business.location}
        </span>
      )}
      {business.social?.startsWith('https://') && (
        <a href={business.social}>Follow us</a>
      )}
    </address>
  );
}

export function Contact() {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [sent, setSent] = useState(false);
  async function submit(event) {
    event.preventDefault();
    const way = event.nativeEvent.submitter?.value;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    if (way === 'send') {
      const result = await sendRequest({
        name: values.get('name'),
        phone: values.get('phone'),
        email: values.get('email'),
        notes: values.get('message'),
      });
      setBusy(false);
      setSent(result.sent);
      setNotice(result.text);
      return;
    }
    setNotice(
      await shareDraft({
        subject: 'Website enquiry from ' + values.get('name'),
        lines: [
          values.get('message'),
          '',
          'Name: ' + values.get('name'),
          'Phone: ' + values.get('phone'),
          values.get('email') && 'Email: ' + values.get('email'),
        ].filter((line) => line !== null),
        copy: way === 'copy',
      }),
    );
    setBusy(false);
  }
  return (
    <section id="contact" className="ag-section ct">
      <div className="ag-shell ct-grid">
        <div>
          <h2>Tell us what your field needs.</h2>
          <p>
            Share the work, your village and the date you have in mind. The team
            will reply about equipment, timing and price.
          </p>
          <ContactDetails />
        </div>
        <form
          onSubmit={submit}
          onChange={() => {
            setNotice('');
            setSent(false);
          }}
        >
          <label>
            Name
            <input name="name" autoComplete="name" required maxLength={80} />
          </label>
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              autoComplete="tel"
              required
              pattern="\+?[0-9 ]{7,17}"
              title="Use 7 to 15 digits, with an optional leading +"
            />
          </label>
          <label className="ct-wide">
            Email (optional)
            <input name="email" type="email" autoComplete="email" />
          </label>
          <label className="ct-wide">
            Message
            <textarea
              name="message"
              rows={4}
              required
              minLength={10}
              maxLength={800}
            />
          </label>
          <div className="ag-actions ct-wide">
            <button
              className="ag-btn ag-dark"
              disabled={busy || sent}
              value="send"
            >
              {busy ? 'Sending…' : sent ? 'Sent' : 'Send message'}{' '}
              <Send size={16} />
            </button>
            {business.email && (
              <button className="ag-btn ag-plain" disabled={busy} value="email">
                Write email <Mail size={16} />
              </button>
            )}
            <button className="ag-btn ag-plain" disabled={busy} value="copy">
              Copy message <Copy size={16} />
            </button>
          </div>
          {notice && (
            <p className="ct-notice ct-wide" role="status">
              {notice}
            </p>
          )}
        </form>
      </div>
    </section>
  );
}

export function ErpAccess() {
  return (
    <section className="er" aria-label="Team access">
      <img loading="lazy" src={photo('combine')} alt="" />
      <div className="ag-shell">
        <h2>Already part of the team?</h2>
        <p>
          Open the AgriDesk ERP to manage bookings, machines, operators and
          billing.
        </p>
        <Link className="ag-btn ag-fresh" to="/login">
          Sign in to the ERP <ArrowRight size={18} />
        </Link>
      </div>
    </section>
  );
}
