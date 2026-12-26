import { useEffect, useState } from 'react';
import { FieldInput } from './common';
import { ReferenceSelect } from './ReferenceSelect';

let directory;
function loadDirectory() {
  return (directory ??= fetch(import.meta.env.BASE_URL + 'locations.json')
    .then((response) => {
      if (!response.ok) throw new Error();
      return response.json();
    })
    .catch((error) => {
      directory = null;
      throw error;
    }));
}

function Choice({ label, value = '', options, onChange, error }) {
  const [manual, setManual] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = options.filter((item) =>
    item.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <FieldInput label={label} required error={error}>
      {manual || !options.length ? (
        <input
          required
          aria-label={label}
          aria-invalid={Boolean(error) || undefined}
          maxLength={500}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <>
          {options.length > 50 && (
            <input
              aria-label={'Search ' + label}
              placeholder="Type to filter options"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <select
            required
            aria-label={label}
            aria-invalid={Boolean(error) || undefined}
            value={value}
            onChange={(e) => {
              const custom = e.target.value === '__manual';
              setManual(custom);
              setSearch('');
              onChange(custom ? '' : e.target.value);
            }}
          >
            <option value="">Select {label.toLowerCase()}</option>
            {value && !filtered.includes(value) && <option>{value}</option>}
            {filtered.map((item) => (
              <option key={item}>{item}</option>
            ))}
            <option value="__manual">Other — enter manually</option>
          </select>
        </>
      )}
      {manual && options.length > 0 && (
        <button
          type="button"
          className="text-link justify-self-start text-left"
          onClick={() => {
            setManual(false);
            onChange('');
          }}
        >
          Choose from list
        </button>
      )}
    </FieldInput>
  );
}

export function LocationFields({ location, onChange, errors = {} }) {
  const [places, setPlaces] = useState(null);
  useEffect(() => {
    let active = true;
    loadDirectory().then(
      (data) => {
        if (active) setPlaces(data);
      },
      () => {
        if (active) setPlaces({});
      },
    );
    return () => {
      active = false;
    };
  }, []);
  const { state, district, name } = location;
  const districts = places?.[state] || {};
  const names = districts[district];
  return (
    <>
      {!places && <small role="status">Loading locations…</small>}
      {places && !Object.keys(places).length && (
        <small>Directory unavailable. Enter the location manually.</small>
      )}
      <Choice
        label="State / Union territory"
        options={Object.keys(places || {}).sort()}
        value={state}
        error={errors.state}
        onChange={(state) => onChange({ state, district: '', name: '' })}
      />
      {state && (
        <Choice
          key={'district' + state}
          label="District"
          options={Object.keys(districts).sort()}
          value={district}
          error={errors.district}
          onChange={(district) => onChange({ state, district, name: '' })}
        />
      )}
      {state && district && (
        <Choice
          key={state + '|' + district}
          label="Village / City"
          options={Array.isArray(names) ? names : []}
          value={name}
          error={errors.name}
          onChange={(name) => onChange({ state, district, name })}
        />
      )}
    </>
  );
}

export function VillagePicker({ value, initial, onChange, error }) {
  const choosing = typeof value === 'object' && value !== null;
  return (
    <>
      {!choosing && (
        <FieldInput label="Village / City" required error={error}>
          <ReferenceSelect
            resource="villages"
            label="Village"
            invalid={Boolean(error)}
            value={value}
            initial={initial}
            onChange={onChange}
          />
        </FieldInput>
      )}
      <div className="form-field wide">
        <button
          type="button"
          className="text-link justify-self-start text-left"
          onClick={() =>
            onChange(
              choosing
                ? initial?._id || ''
                : { state: '', district: '', name: '' },
            )
          }
        >
          {choosing ? 'Use a saved village' : 'Choose by state and district'}
        </button>
        {choosing && <small>New locations will be saved to Villages.</small>}
        {choosing && error && <small className="field-error">{error}</small>}
      </div>
      {choosing && <LocationFields location={value} onChange={onChange} />}
    </>
  );
}
