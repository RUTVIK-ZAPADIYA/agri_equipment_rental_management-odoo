import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ArrowUpRight } from 'lucide-react';
import { photo } from '../catalog';
gsap.registerPlugin(ScrollTrigger);

const stages = [
  {
    title: 'Soil Preparation',
    scene: 'hero',
    small: 'hero-small',
    inset: 'tilling',
    equipment: 'Tractor and rotavator',
    text: 'Every season starts below the surface. The rotavator opens hard ground, buries last season’s residue and leaves a fine, level bed.',
    service: 0,
  },
  {
    title: 'Sowing',
    scene: 'sow',
    small: 'sow-small',
    inset: 'seed-drill',
    equipment: 'Multi-row seed drill',
    text: 'With the bed ready, the drill sets each seed at the same depth and spacing, so the crop comes up evenly and is easier to manage.',
    service: 1,
  },
  {
    title: 'Crop Care',
    scene: 'field',
    small: 'field',
    inset: 'sprayer',
    equipment: 'Battery sprayers and water pumps',
    text: 'As the rows fill in, hire sprayers and pumps by the day to protect and water the crop only when it needs it.',
    service: 3,
  },
  {
    title: 'Harvesting',
    scene: 'combine',
    small: 'combine-small',
    inset: 'harvester',
    equipment: 'Combine harvester',
    text: 'When the grain is ready, the weather decides the schedule. A combine cuts, threshes and cleans in one pass to bring it in on time.',
    service: 2,
  },
];

export function Journey({ enquire, services }) {
  const root = useRef(null);
  const [active, setActive] = useState(0);
  useEffect(() => {
    const media = gsap.matchMedia();
    media.add(
      '(min-width: 861px) and (min-height: 560px) and (prefers-reduced-motion: no-preference)',
      () => {
        const node = root.current;
        node.classList.add('jr-pinned');
        ScrollTrigger.create({
          trigger: node,
          start: 'top top',
          end: 'bottom bottom',
          onUpdate: ({ progress }) =>
            setActive(
              Math.min(stages.length - 1, Math.floor(progress * stages.length)),
            ),
        });
        gsap.fromTo(
          '.jr-progress i',
          { scaleX: 0 },
          {
            scaleX: 1,
            ease: 'none',
            scrollTrigger: {
              trigger: node,
              start: 'top top',
              end: 'bottom bottom',
              scrub: true,
            },
          },
        );
        return () => node.classList.remove('jr-pinned');
      },
      root,
    );
    return () => media.revert();
  }, []);
  const go = (index) => {
    const node = root.current;
    const travel = node.offsetHeight - window.innerHeight;
    window.scrollTo({
      top: node.offsetTop + (travel * (index + 0.5)) / stages.length,
    });
  };
  return (
    <section
      id="journey"
      className="jr"
      ref={root}
      aria-label="The agricultural season, stage by stage"
    >
      <div className="jr-view">
        {stages.map((stage, i) => (
          <article
            key={stage.title}
            className="jr-stage"
            data-state={i === active ? 'active' : i < active ? 'past' : 'next'}
          >
            <picture>
              <source media="(max-width: 860px)" srcSet={photo(stage.small)} />
              <img loading="lazy" src={photo(stage.scene)} alt="" />
            </picture>
            <div className="ag-shell jr-copy">
              <h2>{stage.title}</h2>
              <p>{stage.text}</p>
              <button
                className="jr-equipment"
                onClick={() =>
                  enquire(services[stage.service] ? stage.service : 0)
                }
              >
                <img
                  loading="lazy"
                  src={photo(stage.inset)}
                  alt=""
                  width="501"
                  height="329"
                />
                <span>
                  <b>{stage.equipment}</b>
                  Request this service <ArrowUpRight size={16} />
                </span>
              </button>
            </div>
          </article>
        ))}
        <div className="ag-shell jr-nav">
          <ol>
            {stages.map((stage, i) => (
              <li key={stage.title}>
                <button
                  aria-current={active === i ? 'step' : undefined}
                  onClick={() => go(i)}
                >
                  {i + 1}. {stage.title}
                </button>
              </li>
            ))}
          </ol>
          <div className="jr-progress" aria-hidden="true">
            <i />
          </div>
        </div>
      </div>
    </section>
  );
}
