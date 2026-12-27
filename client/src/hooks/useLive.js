import { useEffect, useRef } from 'react';
const name = 'agridesk-live';
const base = import.meta.env.VITE_API_URL || '/api/v1';
/** Tells this tab about a notification, or null when anything may have changed. */
export const announce = (detail) =>
  window.dispatchEvent(new CustomEvent(name, { detail }));
/**
 * Keeps one connection for new notifications, however many tabs are open: the
 * tab holding the lock listens and passes everything on to the others.
 */
export function useLiveConnection() {
  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const channel =
      typeof BroadcastChannel === 'undefined'
        ? null
        : new BroadcastChannel(name);
    if (channel) channel.onmessage = (event) => announce(event.data);
    const stop = new AbortController();
    const share = (detail) => {
      // An event may still be on its way when the page is left.
      if (stop.signal.aborted) return;
      announce(detail);
      channel?.postMessage(detail);
    };
    const listen = () =>
      new Promise((resolve) => {
        // The turn can arrive just after leaving; keeping it would silence every tab.
        if (stop.signal.aborted) return resolve();
        let source;
        let timer;
        let opened = false;
        const connect = () => {
          source = new EventSource(base + '/automation/stream', {
            withCredentials: true,
          });
          // After an interruption, whatever arrived meanwhile is loaded again.
          source.addEventListener('ready', () => {
            if (opened) share(null);
            opened = true;
          });
          source.addEventListener('notification', (event) =>
            share(JSON.parse(event.data)),
          );
          source.onerror = () => {
            // The browser retries by itself unless the server refused.
            if (source.readyState !== EventSource.CLOSED) return;
            clearTimeout(timer);
            timer = setTimeout(connect, 120000);
          };
        };
        connect();
        stop.signal.addEventListener('abort', () => {
          clearTimeout(timer);
          source.close();
          resolve();
        });
      });
    if (navigator.locks)
      navigator.locks
        .request(name, { signal: stop.signal }, listen)
        .catch(() => {});
    else listen();
    return () => {
      stop.abort();
      channel?.close();
    };
  }, []);
}
/** Calls back with each new notification, or null when anything may have changed. */
export function useLive(callback) {
  const latest = useRef(callback);
  useEffect(() => {
    latest.current = callback;
  });
  useEffect(() => {
    const heard = (event) => latest.current(event.detail);
    window.addEventListener(name, heard);
    return () => window.removeEventListener(name, heard);
  }, []);
}
