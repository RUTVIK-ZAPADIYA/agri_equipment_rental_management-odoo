import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { List, Map as MapIcon, MapPin } from 'lucide-react';
import { mapPoints } from '../coverage';
const CoverageMap = lazy(() => import('./CoverageMap'));

export function Coverage({ data, status, enquire }) {
  const [view, setView] = useState('map');
  const [district, setDistrict] = useState('All');
  const [selected, setSelected] = useState(null);
  const [near, setNear] = useState(false);
  const root = useRef(null);
  useEffect(() => {
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && setNear(true),
      { rootMargin: '400px' },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  const villages = useMemo(() => data?.villages || [], [data]);
  const districts = [...new Set(villages.map((v) => v.district))];
  const shown = useMemo(
    () => villages.filter((v) => district === 'All' || v.district === district),
    [villages, district],
  );
  const points = useMemo(() => mapPoints(shown), [shown]);
  return (
    <section
      id="coverage"
      className="ag-section cv"
      ref={root}
      aria-label="Service coverage"
    >
      <div className="ag-shell">
        <div className="ag-heading">
          <h2>Where We Work</h2>
          <p>
            Villages in our service area. We never show farmers, field locations
            or jobs in progress here.
          </p>
        </div>
        <div className="cv-tools">
          <div role="group" aria-label="Coverage view">
            {[
              ['map', 'Map', MapIcon],
              ['list', 'List', List],
            ].map(([key, label, Icon]) => (
              <button
                key={key}
                aria-pressed={view === key}
                onClick={() => setView(key)}
              >
                <Icon size={16} /> {label}
              </button>
            ))}
          </div>
          {districts.length > 1 && (
            <label>
              District
              <select
                value={district}
                onChange={(event) => {
                  setDistrict(event.target.value);
                  setSelected(null);
                }}
              >
                {['All', ...districts].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </label>
          )}
        </div>
        <div className="cv-frame">
          {view === 'map' ? (
            <>
              {near && (
                <Suspense fallback={null}>
                  <CoverageMap points={points} onSelect={setSelected} />
                </Suspense>
              )}
              <aside aria-live="polite">
                {selected ? (
                  <>
                    <h3>{selected.name}</h3>
                    <p>{selected.detail}</p>
                  </>
                ) : villages.length ? (
                  <>
                    <h3>
                      {shown.length}{' '}
                      {shown.length === 1 ? 'village' : 'villages'}
                    </h3>
                    <p>
                      {points.length
                        ? 'Select a marker for details.'
                        : 'Map positions have not been added yet. See the list for names.'}
                    </p>
                  </>
                ) : (
                  <>
                    <h3>Is your village covered?</h3>
                    <p>
                      {status === 'loading'
                        ? 'Loading our service area…'
                        : 'Our village list is not published yet. Send us your village and we will confirm.'}
                    </p>
                  </>
                )}
                <button className="ag-btn ag-dark" onClick={() => enquire(0)}>
                  Ask about your village
                </button>
              </aside>
            </>
          ) : shown.length ? (
            <ul className="cv-list">
              {shown.map((village) => (
                <li key={village.id}>
                  <MapPin size={17} />
                  <b>{village.name}</b> {village.district}, {village.state}
                </li>
              ))}
            </ul>
          ) : (
            <p className="cv-empty">
              Our village list is not published yet. Send us your village and we
              will confirm whether we can reach it.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
