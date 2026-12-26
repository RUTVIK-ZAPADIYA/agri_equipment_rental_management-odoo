import { useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
export function Photos({ row, resource, onChange, editable = true }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState(row.photos || []);
  async function upload(e) {
    const input = e.target;
    if (!input.files[0]) return;
    const form = new FormData();
    form.set('image', input.files[0]);
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post(
        '/operations/' + resource + '/' + row._id + '/photos',
        form,
      );
      setPhotos(data.data.photos || []);
      onChange?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      input.value = '';
    }
  }
  return (
    <>
      <div className="photo-row">
        {photos.map((url, i) => (
          <a key={url} href={url} target="_blank" rel="noreferrer">
            <img src={url} alt={`Photograph ${i + 1}`} loading="lazy" />
          </a>
        ))}
        {editable && photos.length < 12 && (
          <label className="photo-add">
            <ImagePlus size={18} />
            {busy ? 'Uploading…' : 'Add photo'}
            <input
              type="file"
              className="sr-only"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={upload}
            />
          </label>
        )}
      </div>
      {!photos.length && !editable && (
        <p className="muted">No photographs were added.</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
