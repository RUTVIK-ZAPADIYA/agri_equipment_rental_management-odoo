import { useState } from 'react';
import { Check, Copy, Link2, LogOut, MessageCircle } from 'lucide-react';
import { api } from '../services/api';
import { useApi } from '../hooks/useApi';
import { datetime, errorMessage } from '../utils/format';
import { Details, ErrorState, Loading } from './common';
import { Button } from './ui/button';
import { Sheet } from './ui/sheet';
const words = {
  English: (name, url) =>
    `Hello ${name}, open your AgriDesk account with this link: ${url}\nIt works once, within 48 hours. Do not share it.`,
  Hindi: (name, url) =>
    `नमस्ते ${name}, इस लिंक से अपना AgriDesk खाता खोलें: ${url}\nयह लिंक 48 घंटे तक, एक ही बार चलेगा। इसे किसी को न भेजें।`,
};
/** Opens WhatsApp with the message ready; a person still has to send it. */
function whatsapp(farmer, url) {
  const digits = farmer.phone.replace(/\D/g, '').slice(-10);
  const text = (words[farmer.language] || words.English)(farmer.name, url);
  return `https://wa.me/91${digits}?text=${encodeURIComponent(text)}`;
}
/** How a farmer gets into the farmer portal, for whoever helps on the phone. */
export function PortalAccess({ farmer, onClose }) {
  const path = `/farmers/${farmer._id}/portal-access`;
  const access = useApi(path, undefined, { fresh: true });
  const [url, setUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(work) {
    setBusy(true);
    setError('');
    try {
      await work();
      access.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const create = () =>
    run(async () => {
      const { data } = await api.post(path);
      setUrl(location.origin + '/farmer#' + data.data.token);
      setCopied(false);
    });
  const end = () =>
    run(async () => {
      await api.delete(path);
      setUrl('');
    });
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError('Copy was blocked by the browser. Select the link and copy it.');
    }
  }
  const state = access.data;
  return (
    <Sheet
      title="Portal access"
      description={farmer.name}
      onClose={onClose}
      footer={
        (state?.lastLoginAt || state?.linkUntil) && (
          <Button variant="outline" disabled={busy} onClick={end}>
            <LogOut size={16} />
            Sign out everywhere
          </Button>
        )
      }
    >
      {access.error && !state && (
        <ErrorState message={access.error} retry={access.reload} />
      )}
      {!state && !access.error && <Loading rows={3} />}
      {state && (
        <>
          <p className="portal-about">
            In the farmer portal, {farmer.name} can see bookings and bills, ask
            for a machine and confirm finished work.
          </p>
          <Details
            items={[
              [
                'Last sign-in',
                state.lastLoginAt ? datetime(state.lastLoginAt) : 'Never',
              ],
              [
                'Sign-in code by email',
                state.emailCodes ? 'Possible' : 'No usable email address',
              ],
              state.linkUntil && [
                'Unused link valid until',
                datetime(state.linkUntil),
              ],
            ]}
          />
          <div className="confirm-link">
            <p>
              Create a sign-in link and send it to the farmer’s own phone only.
              Whoever opens it is signed in as this farmer.
            </p>
            {url ? (
              <>
                <div className="inline-form">
                  <input
                    readOnly
                    aria-label="Farmer sign-in link"
                    value={url}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button type="button" variant="outline" onClick={copy}>
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? 'Copied' : 'Copy'}
                  </Button>
                </div>
                <Button asChild size="sm">
                  <a
                    href={whatsapp(farmer, url)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MessageCircle size={15} />
                    Send with WhatsApp
                  </a>
                </Button>
                <p>
                  <small>
                    Valid for 48 hours and for one use. A new link replaces it.
                  </small>
                </p>
              </>
            ) : (
              <Button size="sm" disabled={busy} onClick={create}>
                <Link2 size={15} />
                Create sign-in link
              </Button>
            )}
          </div>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Sheet>
  );
}
