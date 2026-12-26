import { useLayoutEffect, useRef } from 'react';
import gsap from 'gsap';
import { photo } from '../catalog';
import { START, FINISH } from './run';

/** Layered 2.5D version for phones, missing WebGL and reduced motion. */
export default function HarvestFlat({ run, active, still, onReady }) {
  const root = useRef(null);
  useLayoutEffect(() => {
    onReady();
  }, [onReady]);
  useLayoutEffect(() => {
    if (still || !active) return;
    const node = root.current;
    const [rig, cut, camera] = ['.hv-rig', '.hv-cut', '.hv-camera'].map((s) =>
      node.querySelector(s),
    );
    const [rear, front] = node.querySelectorAll('.hv-wheel');
    let size;
    const measure = () => {
      size = { view: node.clientWidth, rig: rig.clientWidth };
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    const tick = () => {
      const { x, wide, deck } = run.state;
      const progress = (x - START) / (FINISH - START);
      const from = -size.rig * 0.9;
      const to = size.view - size.rig * 1.02;
      const left = from + (to - from) * progress;
      const travelled = left - from;
      rig.style.transform = `translate3d(${left}px,0,0)`;
      const turn = (diameter) =>
        `rotate(${(travelled / (Math.PI * diameter * size.rig)) * 360}deg)`;
      rear.style.transform = turn(0.25);
      front.style.transform = turn(0.184);
      cut.style.setProperty(
        '--edge',
        deck > 0.5 ? `${left + size.rig * 0.24}px` : '-60px',
      );
      camera.style.transform = `scale(${1.1 - progress * 0.05 - wide * 0.05})`;
    };
    tick();
    gsap.ticker.add(tick);
    return () => {
      gsap.ticker.remove(tick);
      observer.disconnect();
    };
  }, [run, active, still]);
  return (
    <div className={'hv-flat' + (still ? ' hv-still' : '')} ref={root}>
      <div className="hv-camera">
        <img className="hv-land" src={photo('field')} alt="" />
        <div className="hv-cut">
          <img className="hv-land" src={photo('cut')} alt="" />
        </div>
        <div className="hv-rig">
          <img src={photo('mower')} width="1100" height="550" alt="" />
          <i className="hv-wheel hv-rear" />
          <i className="hv-wheel hv-front" />
        </div>
      </div>
    </div>
  );
}
