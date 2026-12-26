import { useEffect, useState } from 'react';
import { api } from '../services/api';
import { Button } from '../components/ui/button';
import { FieldInput, Loading } from '../components/common';
import { acres, errorMessage, plural } from '../utils/format';
export function FarmerConfirmation() {
  const [data, setData] = useState(null),
    [error, setError] = useState(''),
    [done, setDone] = useState(false),
    [busy, setBusy] = useState(false);
  const [token] = useState(() => window.location.hash.slice(1));
  useEffect(() => {
    api
      .post('/field-confirmation/preview', { token })
      .then((r) => setData(r.data.data))
      .catch((e) => setError(errorMessage(e)));
  }, [token]);
  async function submit(e) {
    e.preventDefault();
    const name = new FormData(e.currentTarget).get('name');
    setBusy(true);
    try {
      await api.post('/field-confirmation/confirm', {
        token,
        name,
        accepted: true,
      });
      setDone(true);
      history.replaceState(null, '', location.pathname);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="page-content farmer-review">
      <section className="panel">
        <h1>Confirm fieldwork</h1>
        {done ? (
          <p>Thank you. Your confirmation has been recorded.</p>
        ) : (
          <>
            {error && <p role="alert">{error}</p>}
            {data ? (
              <form onSubmit={submit}>
                <h2>{data.booking}</h2>
                <p>
                  Engine readings {data.startReading} – {data.endReading}.
                  {data.areaAcres > 0 &&
                    ` Area covered ${acres(data.areaAcres)}.`}
                </p>
                <p>
                  Measured work{' '}
                  <strong>
                    {plural(data.quantity, data.unit.toLowerCase())}
                  </strong>
                </p>
                <FieldInput label="Farmer or representative name">
                  <input required name="name" />
                </FieldInput>
                <label>
                  <input required type="checkbox" /> I confirm these
                  measurements.
                </label>
                <Button disabled={busy}>Confirm measurement</Button>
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
