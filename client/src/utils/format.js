export const money = (paise = 0) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
    ...(paise % 100 === 0 ? { minimumFractionDigits: 0 } : {}),
  }).format(paise / 100);
// Lakh and crore for axis ticks and dense tiles.
export const shortMoney = (paise = 0) =>
  '₹' +
  new Intl.NumberFormat('en-IN', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(paise / 100);
export const number = (value, digits = 2) =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(
    value ?? 0,
  );
export const acres = (value) =>
  value == null ? '—' : `${number(value)} ${value === 1 ? 'acre' : 'acres'}`;
export const duration = (minutes) => {
  if (minutes == null) return '—';
  const hours = Math.floor(minutes / 60);
  if (hours >= 48) return `${Math.floor(hours / 24)} d ${hours % 24} h`;
  return hours ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
};
export const date = (value) =>
  value
    ? new Date(value).toLocaleDateString('en-IN', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : '—';
export const datetime = (value) =>
  value
    ? new Date(value).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        ...(new Date(value).getFullYear() === new Date().getFullYear()
          ? {}
          : { year: 'numeric' }),
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';
export const time = (value) =>
  new Date(value).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
export function ago(value) {
  const minutes = Math.round((Date.now() - new Date(value)) / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return minutes < 10080 ? `${Math.floor(minutes / 1440)} d ago` : date(value);
}
export const errorMessage = (error) =>
  error.response?.data?.error?.message ||
  'Unable to reach the server. Please try again.';
export const initials = (name) =>
  name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
export const plural = (count, one, many = one + 's') =>
  `${number(count)} ${count === 1 ? one : many}`;
