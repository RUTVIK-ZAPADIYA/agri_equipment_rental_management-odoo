export const passwordRequirement =
  'Use 12–72 characters with an uppercase letter, a lowercase letter, a number, and a symbol.';

export function isStrongPassword(value) {
  return (
    typeof value === 'string' &&
    value.length >= 12 &&
    value.length <= 72 &&
    new TextEncoder().encode(value).length <= 72 &&
    /[A-Z]/.test(value) &&
    /[a-z]/.test(value) &&
    /[0-9]/.test(value) &&
    /[^A-Za-z0-9\s]/u.test(value)
  );
}
