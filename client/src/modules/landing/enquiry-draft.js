import { api } from '../../services/api';
import { errorMessage } from '../../utils/format';
import { business } from './catalog';

/** Sends a request to the office. Returns the notice to show. */
export async function sendRequest(values) {
  try {
    await api.post(
      '/public/requests',
      Object.fromEntries(Object.entries(values).filter(([, v]) => v)),
    );
    return {
      sent: true,
      text: 'Received. We will contact you. If this number is registered with an email address, a link to confirm the time is on its way.',
    };
  } catch (error) {
    return {
      sent: false,
      text: `Not sent. ${errorMessage(error)} You can still email or copy your request.`,
    };
  }
}
/**
 * The visitor's own email app or clipboard, for when the office cannot be
 * reached from the website. Returns the notice to show.
 */
export async function shareDraft({ subject, lines, copy }) {
  const message = lines.filter(Boolean).join('\n');
  if (copy || !business.email) {
    try {
      await navigator.clipboard.writeText(message);
      return 'Message copied. Paste it into a message to the rental team.';
    } catch {
      return message;
    }
  }
  window.location.href =
    'mailto:' +
    business.email +
    '?subject=' +
    encodeURIComponent(subject) +
    '&body=' +
    encodeURIComponent(message);
  return 'Your email app should now show a draft. Press send there to reach the rental team.';
}
