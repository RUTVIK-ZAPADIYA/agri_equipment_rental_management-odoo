import { useState } from 'react';
import { Tractor } from 'lucide-react';
import { machines, photo, serviceProfiles } from '../modules/landing/catalog';
import { date, money } from '../utils/format';
import { Badge } from './common';

/** The photograph for a service: by its name, else by its first known equipment. */
export function servicePhoto(service) {
  const known =
    serviceProfiles.find((p) => p.match.test(service.name)) ||
    (service.categories || [])
      .map((c) => machines.find((m) => m.category === c.name))
      .find(Boolean);
  return known ? photo(known.image) : null;
}
/** Equipment photograph that zooms in a little under the pointer. */
export function ServicePhoto({ service }) {
  const src = servicePhoto(service);
  const [failed, setFailed] = useState(null);
  return (
    <div className="service-photo">
      {src && failed !== src ? (
        <img
          src={src}
          alt={service.name}
          loading="lazy"
          onError={() => setFailed(src)}
        />
      ) : (
        <Tractor size={44} strokeWidth={1.3} aria-hidden="true" />
      )}
    </div>
  );
}
/** One rental service: photograph on top, every detail below it. */
export function ServiceCard({ row, onOpen, check, menu }) {
  const details = [
    [
      'Equipment',
      (row.categories || []).map((c) => c.name).join(', ') || 'Not set',
    ],
    ['Operator', row.withOperator === false ? 'Not included' : 'Included'],
    ['Rate version', row.rateVersion ?? '—'],
    ['Last updated', date(row.updatedAt)],
  ];
  return (
    <>
      <div className="service-media" onClick={() => onOpen(row)}>
        <ServicePhoto service={row} />
      </div>
      <div className="service-check">{check}</div>
      <div className="service-body">
        <div className="service-title">
          <h3>
            <button type="button" onClick={() => onOpen(row)}>
              {row.name}
            </button>
          </h3>
          <Badge>{row.active ? 'Active' : 'Inactive'}</Badge>
        </div>
        <p className="service-rate">
          <strong>{money(row.currentRatePaise)}</strong> /{' '}
          {(row.unit || 'Hour').toLowerCase()}
        </p>
        {row.description && <p className="service-about">{row.description}</p>}
        <dl>
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {menu}
      </div>
    </>
  );
}
