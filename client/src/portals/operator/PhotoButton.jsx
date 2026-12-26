import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { useToasts } from '../../store/toasts';
import { compress } from './photo';
import { useField } from './store';
export function PhotoButton({ job }) {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const submit = useField((s) => s.submit);
  const toast = useToasts((s) => s.add);
  const count = (job.photos?.length || 0) + job.queuedPhotos;
  async function add(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      await submit('photo', job, null, {
        file: await compress(file),
        // Only a photo the job cannot do without may hold back later entries.
        required: Boolean(job.photosRequired),
      });
      toast('Photograph saved on this device.');
    } catch {
      toast('The photograph could not be saved. Take it again.', 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Take a photograph"
        onChange={add}
      />
      <button
        type="button"
        className="op-button light"
        disabled={busy || count >= 12}
        onClick={() => input.current.click()}
      >
        <Camera size={20} />
        {busy ? 'Saving…' : `Add photo${count ? ` (${count})` : ''}`}
      </button>
    </>
  );
}
