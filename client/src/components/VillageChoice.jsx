import { useEffect, useState } from 'react';
import { FieldInput } from './common';
import { api } from '../services/api';
const other = 'other';
/** The villages on the website, or a typed name for a place that is not there yet. */
export function VillageChoice({ value, onChange }) {
  // Null while the list is on its way, so no text box flashes up first.
  const [list, setList] = useState(null);
  const villages = list || [];
  useEffect(() => {
    let active = true;
    api.get('/public/catalog').then(
      ({ data }) => active && setList(data.data.villages),
      // Without the list the village is typed.
      () => active && setList([]),
    );
    return () => {
      active = false;
    };
  }, []);
  const typing = value.villageName !== undefined || list?.length === 0;
  const districts = [...new Set(villages.map((v) => v.district))].map(
    (district) => [district, villages.filter((v) => v.district === district)],
  );
  return (
    <>
      {list?.length !== 0 && (
        <FieldInput label="Village" required>
          <select
            required
            disabled={!list}
            value={typing ? other : value.village || ''}
            onChange={(e) =>
              onChange(
                e.target.value === other
                  ? { villageName: '' }
                  : { village: e.target.value },
              )
            }
          >
            <option value="">
              {list ? 'Choose your village' : 'Loading villages…'}
            </option>
            {districts.map(([district, places]) => (
              <optgroup key={district} label={district}>
                {places.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </optgroup>
            ))}
            <option value={other}>My village is not listed</option>
          </select>
        </FieldInput>
      )}
      {typing && (
        <FieldInput label="Village and district" required>
          <input
            required
            minLength={2}
            maxLength={100}
            value={value.villageName || ''}
            onChange={(e) => onChange({ villageName: e.target.value })}
          />
        </FieldInput>
      )}
    </>
  );
}
