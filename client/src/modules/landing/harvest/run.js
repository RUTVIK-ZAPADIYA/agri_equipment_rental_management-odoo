import gsap from 'gsap';

/**
 * The autonomous tractor run. GSAP moves plain numbers along a fixed clock and
 * the renderers (3D and flat) only read them, so scrolling can never move the
 * tractor. Distances are metres along the crop row.
 */
const SPEED = 4.4;
const ACCELERATE = 2.6;
const CRUISE = 7.4;
const SLOW = 3.6;
export const START = -13;
// With power1 easing, each ramp covers half of speed × time, which keeps the
// speed continuous where the ramps meet the constant-speed section.
const RAMP_UP = START + (SPEED * ACCELERATE) / 2;
const RAMP_DOWN = RAMP_UP + SPEED * CRUISE;
export const FINISH = RAMP_DOWN + (SPEED * SLOW) / 2;
export const DURATION = ACCELERATE + CRUISE + SLOW;

export const chapters = [
  'Entering the field',
  'Harvesting',
  'From Preparation to Harvest. We Power Every Step.',
];

// Survives leaving for /login and coming back, but not a full page reload.
let savedTime = 0;

export function createRun({ onChapter, onTick }) {
  const state = {
    x: START, // tractor position
    follow: 0, // 0: camera waits in the field, 1: camera tracks the tractor
    deck: 0, // 0: mower raised, 1: lowered and cutting
    wide: 0, // 1: closing wide shot
    speed: 0, // 0–1, drives chaff and vibration
  };
  let chapter = -1;
  const report = () => {
    const time = timeline.time();
    savedTime = time;
    const next = time >= DURATION - 0.6 ? 2 : time > 1.9 ? 1 : 0;
    if (next !== chapter) {
      chapter = next;
      onChapter(next);
    }
    onTick(time / DURATION);
  };
  const timeline = gsap.timeline({ paused: true, onUpdate: report });
  timeline
    .to(state, { x: RAMP_UP, duration: ACCELERATE, ease: 'power1.in' }, 0)
    .to(state, { x: RAMP_DOWN, duration: CRUISE, ease: 'none' })
    .to(state, { x: FINISH, duration: SLOW, ease: 'power1.out' })
    .to(state, { speed: 1, duration: ACCELERATE, ease: 'none' }, 0)
    .to(state, { deck: 1, duration: 1.1, ease: 'power2.inOut' }, 0.5)
    .to(state, { follow: 1, duration: 6.2, ease: 'sine.inOut' }, 0)
    .to(
      state,
      { wide: 1, duration: SLOW + 0.8, ease: 'sine.inOut' },
      DURATION - SLOW - 0.8,
    )
    .to(state, { speed: 0, duration: SLOW, ease: 'none' }, DURATION - SLOW);
  timeline.time(savedTime, true);
  report();
  return {
    state,
    play: () => timeline.play(),
    pause: () => timeline.pause(),
    replay: () => timeline.restart(),
    finish: () => timeline.time(DURATION).pause(),
    destroy: () => timeline.kill(),
  };
}
