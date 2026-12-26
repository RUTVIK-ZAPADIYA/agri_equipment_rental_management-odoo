/* Service worker of the operator portal. Built by pwa/plugin.js, which fills in the file list. */
/* global __PRECACHE__ */
import {
  cachedWork,
  session,
  synchronize,
} from '../portals/operator/engine.js';
const { version, files } = __PRECACHE__;
const name = 'agridesk-operator-' + version;
const shell = '/operator/';
async function store(cache, url, from = url) {
  const response = await fetch(from, { cache: 'reload' });
  const html = response.headers.get('content-type')?.includes('text/html');
  // During a deployment a missing script is answered with the start page; never keep that.
  if (!response.ok || Boolean(html) !== (url === shell))
    throw new Error('Unexpected reply for ' + from);
  await cache.put(url, response);
}
self.addEventListener('install', (event) =>
  event.waitUntil(
    caches
      .open(name)
      .then((cache) =>
        Promise.all([
          store(cache, shell),
          ...files.map((file) => store(cache, file)),
        ]),
      ),
  ),
);
self.addEventListener('activate', (event) =>
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('agridesk-operator-') && k !== name)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  ),
);
async function page(request) {
  const cached = async () =>
    (await (await caches.open(name)).match(shell)) || Response.error();
  try {
    const response = await fetch(request, {
      signal: AbortSignal.timeout(5000),
    });
    return response.status >= 500 ? await cached() : response;
  } catch {
    return cached();
  }
}
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Answers from the API are never cached here; the portal stores jobs itself.
  if (url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (files.includes(url.pathname))
    event.respondWith(
      caches
        .open(name)
        .then((cache) => cache.match(url.pathname))
        .then((hit) => hit || fetch(request)),
    );
});
self.addEventListener('sync', (event) => {
  if (event.tag !== 'agridesk-outbox') return;
  event.waitUntil(
    (async () => {
      const user = (await session.get())?.user._id;
      if (!user || !(await cachedWork(user))) return;
      const { state } = await synchronize(user);
      for (const client of await self.clients.matchAll())
        client.postMessage('agridesk-outbox');
      // Failing tells the browser to try again later.
      if (state === 'offline') throw new Error('Still offline.');
    })(),
  );
});
