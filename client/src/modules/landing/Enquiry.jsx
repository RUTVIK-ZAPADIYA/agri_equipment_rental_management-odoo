import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from '../../components/ui/dialog';
import { Mail, Copy, Send } from 'lucide-react';
import { business, photo, rupees } from './catalog';
import { sendRequest, shareDraft } from './enquiry-draft';
export function Enquiry({ services, index, machine, close }) {
  const [selected, setSelected] = useState(index);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const item = services[selected];
  async function prepare(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const way = event.nativeEvent.submitter?.value;
    if (way === 'send') {
      setBusy(true);
      const result = await sendRequest({
        name: values.get('name'),
        phone: values.get('phone'),
        village: values.get('village'),
        service: machine ? undefined : item.id,
        machine: machine || (item.id ? undefined : item.name),
        // The business works on India time, wherever the visitor is.
        startAt: `${values.get('date')}T${values.get('time')}:00+05:30`,
        notes: values.get('notes'),
      });
      setBusy(false);
      setSent(result.sent);
      setNotice(result.text);
      return;
    }
    const lines = [
      'Hello AgriDesk,',
      'I would like to request ' + (machine || item.name) + '.',
      'Name: ' + values.get('name'),
      'Village: ' + values.get('village'),
      'Phone: ' + values.get('phone'),
      'Preferred time: ' + values.get('date') + ' ' + values.get('time'),
      values.get('notes'),
      'Please confirm availability and the rate.',
    ];
    setNotice(
      await shareDraft({
        subject: 'Rental enquiry: ' + (machine || item.name),
        lines,
        copy: way === 'copy',
      }),
    );
  }
  const today = new Date();
  today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="ag-enquiry">
        <DialogTitle className="dialog-title">Request equipment</DialogTitle>
        <DialogDescription className="dialog-description">
          Your request goes straight to the rental team. It is not a booking
          until a machine has been confirmed for you.
        </DialogDescription>
        <form
          onSubmit={prepare}
          onChange={() => {
            setNotice('');
            setSent(false);
          }}
        >
          {machine ? (
            <p>
              <b>{machine}</b>
              <br />
              The team will confirm the price for this machine.
            </p>
          ) : (
            <>
              <label>
                Service
                <select
                  value={selected}
                  onChange={(e) => setSelected(Number(e.target.value))}
                >
                  {services.map((s, i) => (
                    <option value={i} key={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="ag-quote">
                <img src={photo(item.image)} alt="" />
                <p>
                  <b>
                    {rupees(item.ratePaise)} / {item.unit.toLowerCase()}
                  </b>
                  <br />
                  {item.tip}
                </p>
              </div>
            </>
          )}
          <div className="form-grid">
            <label>
              Your name
              <input name="name" autoComplete="name" required maxLength={80} />
            </label>
            <label>
              Phone number
              <input
                name="phone"
                type="tel"
                autoComplete="tel"
                pattern="\+?[0-9]{7,15}"
                title="Use 7 to 15 digits with an optional leading +"
                required
              />
            </label>
            <label>
              Village
              <input name="village" required maxLength={100} />
            </label>
            <label>
              Preferred date
              <input
                name="date"
                type="date"
                min={today.toISOString().slice(0, 10)}
                required
              />
            </label>
            <label>
              Preferred start
              <input name="time" type="time" defaultValue="08:00" required />
            </label>
          </div>
          <label>
            Field or tool details
            <textarea name="notes" maxLength={300} rows={2} />
          </label>
          <div className="ag-actions">
            <button
              className="ag-btn ag-dark"
              value="send"
              disabled={busy || sent}
            >
              <Send size={17} />
              {busy ? 'Sending…' : sent ? 'Sent' : 'Send request'}
            </button>
            {business.email && (
              <button className="ag-btn ag-copy" value="email">
                <Mail size={17} />
                Open email
              </button>
            )}
            <button className="ag-btn ag-copy" value="copy">
              <Copy size={16} />
              Copy request
            </button>
          </div>
          {notice && <p role="status">{notice}</p>}
        </form>
      </DialogContent>
    </Dialog>
  );
}
