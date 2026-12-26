import { useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Avatar } from './Avatar';
import { FormFields } from './form/FormFields';
import { focusFirstError, serverErrors, validate } from './form/rules';
import { Button } from './ui/button';
import { api } from '../services/api';
import { useAuth } from '../store/auth';
import { useToasts } from '../store/toasts';
import { errorMessage } from '../utils/format';
const fields = [
  { key: 'name', label: 'Full name', required: true, minLength: 2 },
  { key: 'jobTitle', label: 'Job title', max: 80 },
  { key: 'phone', label: 'Phone', type: 'tel' },
  { key: 'alternatePhone', label: 'Alternate phone', type: 'tel' },
  {
    key: 'dateOfBirth',
    label: 'Date of birth',
    type: 'date',
    check: (v) => (new Date(v) < new Date() ? '' : 'Enter a date in the past.'),
  },
  {
    key: 'bio',
    label: 'Bio',
    type: 'textarea',
    hint: 'A few words about you and your work.',
  },
  {
    key: 'address',
    section: 'Address',
    label: 'Address',
    wide: true,
    max: 300,
  },
  { key: 'city', section: 'Address', label: 'Village or city', max: 80 },
  { key: 'state', section: 'Address', label: 'State', max: 80 },
  {
    key: 'pinCode',
    section: 'Address',
    label: 'PIN code',
    max: 6,
    check: (v) =>
      /^[1-9][0-9]{5}$/.test(v.trim()) ? '' : 'Enter a six-digit PIN code.',
  },
];
const valuesOf = (user) =>
  Object.fromEntries(
    fields.map((f) => [
      f.key,
      f.type === 'date' ? (user[f.key] || '').slice(0, 10) : user[f.key] || '',
    ]),
  );
/** A square of at most 400 pixels, so the picture opens quickly everywhere. */
async function shrink(file) {
  const image = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  const side = Math.min(image.width, image.height);
  const size = Math.min(400, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  canvas
    .getContext('2d')
    .drawImage(
      image,
      (image.width - side) / 2,
      (image.height - side) / 2,
      side,
      side,
      0,
      0,
      size,
      size,
    );
  const blob = await new Promise((done) =>
    canvas.toBlob(done, 'image/jpeg', 0.86),
  );
  if (!blob) throw new Error('The picture could not be read.');
  return blob;
}
function Picture({ user, onSaved }) {
  const [busy, setBusy] = useState(false);
  const toast = useToasts((s) => s.add);
  async function run(work, message) {
    setBusy(true);
    try {
      onSaved((await work()).data.data);
      toast(message);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  }
  async function choose(event) {
    const input = event.target;
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    let picture;
    try {
      picture = await shrink(file);
    } catch {
      return toast('Choose a JPEG, PNG or WebP picture.', 'error');
    }
    const body = new FormData();
    body.append('image', picture, 'photo.jpg');
    run(() => api.post('/users/me/photo', body), 'Profile picture updated.');
  }
  return (
    <div className="profile-picture">
      <Avatar user={user} large />
      <div>
        <strong>{user.name}</strong>
        <p>
          {user.role} · {user.email}
        </p>
        <div className="profile-picture-actions">
          <label className="picture-button">
            <Camera size={15} />
            {busy ? 'Saving…' : user.photoAt ? 'Change picture' : 'Add picture'}
            <input
              type="file"
              className="sr-only"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              onChange={choose}
            />
          </label>
          {user.photoAt && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                run(
                  () => api.delete('/users/me/photo'),
                  'Profile picture removed.',
                )
              }
            >
              Remove
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
/** Everything people may change about themselves. */
export function ProfileForm() {
  const user = useAuth((s) => s.user);
  const update = useAuth((s) => s.update);
  const toast = useToasts((s) => s.add);
  const [values, setValues] = useState(() => valuesOf(user));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const form = useRef(null);
  const saved = valuesOf(user);
  const changed = fields.filter((f) => values[f.key] !== saved[f.key]);
  async function submit(event) {
    event.preventDefault();
    const found = validate(fields, values);
    setErrors(found);
    setError('');
    if (Object.keys(found).length) return focusFirstError(form.current);
    setBusy(true);
    try {
      const { data } = await api.patch(
        '/users/me',
        Object.fromEntries(
          changed.map((f) => [f.key, values[f.key].trim() || null]),
        ),
      );
      update(data.data);
      setValues(valuesOf(data.data));
      toast('Profile saved.');
    } catch (err) {
      setErrors(serverErrors(err));
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Picture user={user} onSaved={update} />
      <form ref={form} onSubmit={submit} noValidate>
        <FormFields
          fields={fields}
          values={values}
          errors={errors}
          onChange={(key, value) => {
            setErrors((e) => ({ ...e, [key]: undefined }));
            setValues((v) => ({ ...v, [key]: value }));
          }}
        />
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="dialog-actions">
          <Button disabled={busy || !changed.length}>
            {busy ? 'Saving…' : 'Save profile'}
          </Button>
        </div>
      </form>
    </>
  );
}
