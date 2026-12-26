import { useEffect, useRef } from 'react';
import gsap from 'gsap';

/** Draws its child slightly towards a mouse pointer. Inert on touch. */
export function Magnetic({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add(
      '(pointer: fine) and (prefers-reduced-motion: no-preference)',
      () => {
        const node = ref.current;
        const options = { duration: 0.45, ease: 'power3' };
        const x = gsap.quickTo(node, 'x', options);
        const y = gsap.quickTo(node, 'y', options);
        const move = (event) => {
          const box = node.getBoundingClientRect();
          x((event.clientX - box.left - box.width / 2) * 0.18);
          y((event.clientY - box.top - box.height / 2) * 0.24);
        };
        const leave = () => {
          x(0);
          y(0);
        };
        node.addEventListener('pointermove', move);
        node.addEventListener('pointerleave', leave);
        return () => {
          node.removeEventListener('pointermove', move);
          node.removeEventListener('pointerleave', leave);
        };
      },
    );
    return () => media.revert();
  }, []);
  return (
    <span className="ag-magnetic" ref={ref}>
      {children}
    </span>
  );
}
