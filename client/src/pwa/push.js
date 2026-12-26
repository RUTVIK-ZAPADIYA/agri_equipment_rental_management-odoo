import { api } from '../services/api';
const bytes = (text) =>
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
    c.charCodeAt(0),
  );
const same = (buffer, key) =>
  buffer && new Uint8Array(buffer).join() === key.join();
/**
 * Lets the office reach this device while the portal is closed. Repeated at
 * every visit, because browsers and sign-ins may end the earlier registration.
 */
export async function registerPush() {
  if (!('serviceWorker' in navigator) || typeof PushManager === 'undefined')
    return false;
  const { data } = await api.get('/push/key');
  if (!data.data.publicKey) return false;
  const applicationServerKey = bytes(data.data.publicKey);
  const { pushManager } = await navigator.serviceWorker.ready;
  let device = await pushManager.getSubscription();
  if (
    device &&
    !same(device.options.applicationServerKey, applicationServerKey)
  ) {
    await device.unsubscribe();
    device = null;
  }
  device ||= await pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey,
  });
  const { endpoint, keys } = device.toJSON();
  await api.post('/push/devices', { endpoint, keys });
  return true;
}
