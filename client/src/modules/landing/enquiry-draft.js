import { business } from './catalog';

/**
 * There is no public enquiry API, so requests leave through the visitor's own
 * email app or clipboard. Returns the notice to show.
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
