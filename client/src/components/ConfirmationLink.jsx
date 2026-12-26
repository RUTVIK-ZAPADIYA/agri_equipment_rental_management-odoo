import { useState } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
import { Button } from './ui/button';
export function ConfirmationLink({ job }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  async function issue() {
    setError('');
    try {
      const r = await api.post(
        '/operations/jobs/' + job + '/confirmation-link',
      );
      setUrl(location.origin + '/field-confirmation#' + r.data.data.token);
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setError('Copy was blocked by the browser. Select the link and copy it.');
    }
  }
  return (
    <div className="confirm-link">
      <p>
        The work is measured. Share this link with the farmer: when they accept,
        the invoice is issued.
      </p>
      {url ? (
        <div className="inline-form">
          <input
            readOnly
            aria-label="Farmer confirmation link"
            value={url}
            onFocus={(e) => e.target.select()}
          />
          <Button type="button" variant="outline" onClick={copy}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
      ) : (
        <Button size="sm" onClick={issue}>
          <Link2 size={15} />
          Get farmer confirmation link
        </Button>
      )}
      {url && <small>Valid for 24 hours. A new link replaces this one.</small>}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
