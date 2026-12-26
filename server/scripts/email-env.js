import { appendFile, readFile } from 'node:fs/promises';
export const emailSettings = {
  SMTP_HOST: '',
  SMTP_PORT: '587',
  SMTP_SECURE: 'false',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_FROM_EMAIL: '',
  SMTP_FROM_NAME: 'AgriDesk',
  OTP_EXPIRES_MINUTES: '5',
  OTP_RESEND_SECONDS: '60',
  OTP_MAX_ATTEMPTS: '5',
};
export async function ensureEmailEnv(
  path = new URL('../.env', import.meta.url),
) {
  const content = await readFile(path, 'utf8').catch((error) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  const missing = Object.entries(emailSettings).filter(
    ([key]) =>
      !new RegExp(`^\\s*(?:export\\s+)?${key}\\s*=`, 'm').test(content),
  );
  if (missing.length)
    await appendFile(
      path,
      `\n# Email OTP verification: supply your email provider's SMTP credentials.\n${missing.map(([key, value]) => `${key}=${value}`).join('\n')}\n`,
      { mode: 0o600 },
    );
  return missing.length;
}
