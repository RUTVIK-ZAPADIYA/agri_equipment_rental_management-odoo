import { create } from 'zustand';
import { registerPush } from '../../pwa/push';
import { portals } from '../config';
export const isNewJob = (notice) => notice?.event === 'duty.assigned';
const supported = () => typeof Notification !== 'undefined';
/** default | granted | denied, or null when this browser cannot notify. */
export const usePermission = create(() => ({
  state: supported() ? Notification.permission : null,
  // Whether this device is reached while the portal is closed.
  push: false,
  connecting: false,
}));
export async function allowNotifications() {
  usePermission.setState({ state: await Notification.requestPermission() });
}
// One after the other: two at once would register the same device twice.
let turn = Promise.resolve();
export const connectPush = () =>
  (turn = turn.then(async () => {
    // The first answer of a push service can take a while.
    usePermission.setState({ connecting: true });
    // Some browsers block push services; the open portal still notifies.
    const push = await registerPush().catch(() => false);
    usePermission.setState({ push, connecting: false });
  }));
/** A push service that did not answer is asked again while the portal is open. */
export function keepPushConnected() {
  connectPush();
  const timer = setInterval(() => {
    const { push, connecting } = usePermission.getState();
    if (!push && !connecting) connectPush();
  }, 60000);
  return () => clearInterval(timer);
}
/** New jobs nobody has looked at yet. One that was answered or taken back is old news. */
export const freshJobs = (notices, jobs) =>
  (notices || []).filter(
    (n) =>
      isNewJob(n) &&
      !n.readAt &&
      jobs.some(
        (j) =>
          n.path === '/jobs/' + j._id &&
          j.status === 'Scheduled' &&
          (!j.duty || j.duty.state === 'Assigned'),
      ),
  );
/** Two short tones. Browsers stay silent until the page was touched once. */
function chime() {
  try {
    const audio = new AudioContext();
    [660, 880].forEach((pitch, i) => {
      const at = audio.currentTime + i * 0.18;
      const tone = audio.createOscillator();
      const volume = audio.createGain();
      tone.frequency.value = pitch;
      volume.gain.setValueAtTime(0.2, at);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 0.3);
      tone.connect(volume).connect(audio.destination);
      tone.start(at);
      tone.stop(at + 0.3);
    });
    setTimeout(() => audio.close(), 1000);
  } catch {
    // The banner is enough where sound is not available.
  }
}
/** A notification of the phone or computer, for when the portal is not in front. */
async function showOnDevice(notice, open) {
  const options = {
    body: notice.message,
    icon: '/agri/app-192.png',
    // Several open tabs show the same notification once.
    tag: notice._id,
    data: { path: notice.path },
  };
  // Phones only accept notifications that come from the service worker.
  const worker = await navigator.serviceWorker?.getRegistration(
    portals.Operator.base + '/',
  );
  if (worker?.active) return worker.showNotification(notice.title, options);
  const shown = new Notification(notice.title, options);
  shown.onclick = () => {
    window.focus();
    shown.close();
    open(notice.path);
  };
}
export function signalNewJob(notice, open) {
  const away = document.hidden || !document.hasFocus();
  if (away && supported() && Notification.permission === 'granted')
    showOnDevice(notice, open).catch(() => {});
  else chime();
  navigator.vibrate?.([200, 100, 200]);
}
