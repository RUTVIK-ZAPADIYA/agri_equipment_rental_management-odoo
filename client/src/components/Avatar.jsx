import { initials } from '../utils/format';
const base = import.meta.env.VITE_API_URL || '/api/v1';
/** Someone's picture, or their initials when none has been added. */
export function Avatar({ user, large }) {
  const className = `avatar ${large ? 'large' : ''}`;
  return user.photoAt ? (
    <img
      className={className}
      src={`${base}/users/${user._id}/photo?v=${new Date(user.photoAt).getTime()}`}
      alt=""
    />
  ) : (
    <span className={className} aria-hidden="true">
      {initials(user.name || '')}
    </span>
  );
}
