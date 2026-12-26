import { useLayoutEffect, useRef } from 'react';
const leaving = {
  fade: { opacity: 0 },
  shrink: { opacity: 0, transform: 'scale(0.98)' },
  slide: { transform: 'translateX(100%)' },
};
function play(copy, to) {
  document.body.append(copy);
  const done = () => copy.remove();
  copy
    .animate([{}, leaving[to]], {
      duration: to === 'slide' ? 240 : 170,
      easing: to === 'slide' ? 'cubic-bezier(0.4, 0, 0.7, 0.2)' : 'ease-out',
      fill: 'forwards',
    })
    .finished.then(done, done);
}
function snapshot(node) {
  const copy = node.cloneNode(true);
  const box = node.getBoundingClientRect();
  // A clone loses scroll positions and anything typed since the last render.
  const from = node.querySelectorAll('*');
  copy.querySelectorAll('*').forEach((el, i) => {
    el.removeAttribute('id');
    el.removeAttribute('name');
    el.removeAttribute('role');
    if ('value' in from[i] && from[i].type !== 'file') el.value = from[i].value;
  });
  for (const name of ['id', 'role', 'aria-live']) copy.removeAttribute(name);
  copy.inert = true;
  copy.setAttribute('aria-hidden', 'true');
  copy.dataset.leaving = '';
  Object.assign(copy.style, {
    position: 'fixed',
    inset: 'auto',
    left: box.left + 'px',
    top: box.top + 'px',
    width: box.width + 'px',
    height: box.height + 'px',
    maxWidth: 'none',
    margin: 0,
    translate: 'none',
    animation: 'none',
    pointerEvents: 'none',
  });
  return { copy, scrolled: [...from].map((el) => el.scrollTop) };
}
/**
 * Lets its parent element animate away after React removes it, so callers can
 * keep rendering panels conditionally. The copy is inert and removes itself.
 */
export function ExitGhost({ to = 'fade' }) {
  const marker = useRef(null);
  useLayoutEffect(() => {
    const node = marker.current.parentElement;
    return () => {
      if (
        !node.animate ||
        matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return;
      const { copy, scrolled } = snapshot(node);
      queueMicrotask(() => {
        // Still on the page: React only re-ran the effect.
        if (node.isConnected) return;
        play(copy, to);
        copy.querySelectorAll('*').forEach((el, i) => {
          if (scrolled[i]) el.scrollTop = scrolled[i];
        });
      });
    };
  }, [to]);
  return <span ref={marker} hidden />;
}
