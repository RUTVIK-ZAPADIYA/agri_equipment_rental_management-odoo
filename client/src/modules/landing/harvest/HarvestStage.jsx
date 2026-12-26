import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Pause, Play, RotateCcw, ArrowDown } from 'lucide-react';
import HarvestFlat from './HarvestFlat';
import { chapters, createRun, DURATION } from './run';
gsap.registerPlugin(ScrollTrigger);
const HarvestScene = lazy(() => import('./HarvestScene'));

function chooseMode() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return 'still';
  if (matchMedia('(max-width: 760px)').matches) return 'flat';
  if (navigator.connection?.saveData) return 'flat';
  try {
    const context = document.createElement('canvas').getContext('webgl2', {
      failIfMajorPerformanceCaveat: true,
    });
    if (!context) return 'flat';
    context.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    return 'flat';
  }
  const light =
    matchMedia('(max-width: 1100px)').matches ||
    navigator.hardwareConcurrency <= 4;
  return light ? 'light' : 'full';
}

class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Sticky stage behind the hero. Scrolling only reveals or pauses it; the run
 * plays on its own clock (see run.js).
 */
export function HarvestStage({ children }) {
  const section = useRef(null);
  const bar = useRef(null);
  const [mode, setMode] = useState(chooseMode);
  const [run, setRun] = useState(null);
  const [chapter, setChapter] = useState(0);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(true);
  const [held, setHeld] = useState(false);
  const still = mode === 'still';
  const done = chapter === chapters.length - 1;

  useEffect(() => {
    const next = createRun({
      onChapter: setChapter,
      onTick: (progress) => {
        if (bar.current) bar.current.style.transform = `scaleX(${progress})`;
      },
    });
    setRun(next);
    return () => next.destroy();
  }, []);
  useEffect(() => {
    if (!run) return;
    if (still) run.finish();
    else if (ready && visible && !held) run.play();
    else run.pause();
  }, [run, still, ready, visible, held]);
  useEffect(() => {
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      setReady(false);
      setMode(chooseMode());
    };
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  useEffect(() => {
    const context = gsap.context(() => {
      ScrollTrigger.create({
        trigger: section.current,
        start: 'top bottom',
        end: 'bottom top+=80',
        onToggle: (self) => setVisible(self.isActive),
      });
      if (still) return;
      gsap.to('.hv-intro', {
        autoAlpha: 0,
        y: -70,
        ease: 'none',
        scrollTrigger: {
          trigger: section.current,
          start: 'top top',
          end: '+=48%',
          scrub: true,
        },
      });
      gsap.fromTo(
        '.hv-shade',
        { opacity: 1 },
        {
          opacity: 0.25,
          ease: 'none',
          scrollTrigger: {
            trigger: section.current,
            start: 'top top',
            end: '+=60%',
            scrub: true,
          },
        },
      );
      gsap.fromTo(
        '.hv-message',
        { autoAlpha: 0 },
        {
          autoAlpha: 1,
          ease: 'none',
          scrollTrigger: {
            trigger: section.current,
            start: () => window.innerHeight * 0.28,
            end: () => window.innerHeight * 0.5,
            invalidateOnRefresh: true,
            scrub: true,
          },
        },
      );
    }, section);
    return () => context.revert();
  }, [still]);

  const onReady = useCallback(() => setReady(true), []);
  const fallBack = useCallback(() => setMode('flat'), []);
  const flat = mode === 'flat' || still;
  return (
    <section
      id="home"
      ref={section}
      className={'hv-stage' + (still ? ' hv-stage-still' : '')}
      aria-label="Agricultural equipment rental"
    >
      <div className="hv-pin">
        <div
          className={'hv-scene' + (ready ? ' hv-ready' : '')}
          role="img"
          aria-label="A green tractor drives through a field, cutting the crop and leaving golden stubble behind it."
          data-mode={mode}
        >
          {run &&
            (flat ? (
              <HarvestFlat
                run={run}
                active={visible}
                still={still}
                onReady={onReady}
              />
            ) : (
              <SceneBoundary onFail={fallBack}>
                <Suspense fallback={null}>
                  <HarvestScene
                    run={run}
                    active={visible && !held}
                    light={mode === 'light'}
                    onReady={onReady}
                    onLost={fallBack}
                  />
                </Suspense>
              </SceneBoundary>
            ))}
        </div>
        <div className="hv-shade" />
        <div className="hv-intro">{children}</div>
        {!still && (
          <div className={'hv-message' + (done ? ' hv-done' : '')} aria-hidden>
            <p>
              From Preparation to Harvest.
              <br />
              We Power Every Step.
            </p>
          </div>
        )}
        <div className="ag-shell hv-status">
          {!still && (
            <div className="hv-controls">
              <button
                aria-label={
                  done
                    ? 'Replay harvest animation'
                    : held
                      ? 'Play harvest animation'
                      : 'Pause harvest animation'
                }
                onClick={() => {
                  if (done) run.replay();
                  setHeld(done ? false : !held);
                }}
              >
                {done ? <RotateCcw /> : held ? <Play /> : <Pause />}
              </button>
              <div>
                <span role="status">{chapters[chapter]}</span>
                <span
                  className="hv-track"
                  aria-hidden="true"
                  title={Math.round(DURATION) + ' second sequence'}
                >
                  <i ref={bar} />
                </span>
              </div>
            </div>
          )}
          <a href="#journey" className="hv-skip">
            Continue <ArrowDown size={17} />
          </a>
        </div>
      </div>
    </section>
  );
}
