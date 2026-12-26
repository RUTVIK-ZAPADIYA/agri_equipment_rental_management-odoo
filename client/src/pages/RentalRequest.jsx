import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { FieldInput, Loading } from '../components/common';
import { datetime, errorMessage, money } from '../utils/format';
const local = (value) => {
  const at = new Date(value);
  return new Date(at - at.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
/** Opened from the private link in an email. The token stays out of server logs. */
export function RentalRequest() {
  const [token] = useState(() => window.location.hash.slice(1));
  const [data, setData] = useState(null);
  const [quantity, setQuantity] = useState('1');
  const [error, setError] = useState('');
  const [booked, setBooked] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api
      .post('/public/requests/preview', { token })
      .then((r) => setData(r.data.data))
      .catch((e) => setError(errorMessage(e)));
  }, [token]);
  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { data: answer } = await api.post('/public/requests/confirm', {
        token,
        field: form.get('field') || undefined,
        startAt: new Date(form.get('startAt')).toISOString(),
        quantity: Number(quantity),
      });
      setBooked(answer.data);
      history.replaceState(null, '', location.pathname);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const unit = data?.service.unit.toLowerCase();
  return (
    <main className="page-content farmer-review">
      <section className="panel">
        <h1>{booked ? 'Request received' : 'Confirm your request'}</h1>
        {booked ? (
          <p>
            Your request is <strong>{booked.number}</strong> for{' '}
            {datetime(booked.startAt)}. We email you as soon as a machine is
            reserved. It is not a confirmed appointment until then.
          </p>
        ) : (
          <>
            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}
            {data ? (
              <form onSubmit={submit}>
                <p>
                  {data.farmer}, you asked for{' '}
                  <strong>{data.service.name}</strong> at{' '}
                  {money(data.service.ratePaise)} per {unit}.
                </p>
                <FieldInput label="Start">
                  <input
                    name="startAt"
                    type="datetime-local"
                    required
                    min={local(new Date())}
                    defaultValue={data.startAt ? local(data.startAt) : ''}
                  />
                </FieldInput>
                <FieldInput label={`How many ${unit}s`}>
                  <input
                    type="number"
                    required
                    min="0.1"
                    max="1000"
                    step="any"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                  />
                </FieldInput>
                {data.fields.length > 0 && (
                  <FieldInput label="Field">
                    <select name="field" defaultValue={data.fields[0]._id}>
                      {data.fields.map((f) => (
                        <option key={f._id} value={f._id}>
                          {[f.identifier, f.location]
                            .filter(Boolean)
                            .join(', ')}
                        </option>
                      ))}
                    </select>
                  </FieldInput>
                )}
                {Number(quantity) > 0 && (
                  <p>
                    About{' '}
                    <strong>
                      {money(
                        Math.round(Number(quantity) * data.service.ratePaise),
                      )}
                    </strong>
                    . The bill follows the work measured in your field.
                  </p>
                )}
                <Button disabled={busy}>
                  {busy ? 'Sending…' : 'Request this time'}
                </Button>
              </form>
            ) : (
              !error && <Loading />
            )}
          </>
        )}
      </section>
    </main>
  );
}
