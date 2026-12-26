import { create } from 'zustand';
/** Makes the operator portal installable. Only called inside that portal. */
export const useInstall = create(() => ({ prompt: null }));
let ready = false;
export function prepareInstall() {
  if (ready) return;
  ready = true;
  for (const [rel, href] of [
    ['manifest', '/operator.webmanifest'],
    ['apple-touch-icon', '/agri/app-192.png'],
  ]) {
    const link = document.createElement('link');
    Object.assign(link, { rel, href });
    document.head.append(link);
  }
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    useInstall.setState({ prompt: event });
  });
  window.addEventListener('appinstalled', () =>
    useInstall.setState({ prompt: null }),
  );
  if (import.meta.env.PROD && 'serviceWorker' in navigator)
    navigator.serviceWorker
      .register('/sw.js', { scope: '/operator/', updateViaCache: 'none' })
      .catch(() => {});
  // Ask the browser not to evict unsent work when storage runs low.
  navigator.storage?.persist?.().catch(() => {});
}
