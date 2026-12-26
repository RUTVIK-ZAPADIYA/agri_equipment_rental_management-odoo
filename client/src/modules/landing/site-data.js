import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { serviceProfiles } from './catalog';

const fallbackImage = 'tools';

/** Joins ERP services to their website copy; unknown services still appear. */
export function presentServices(live) {
  if (!live?.length)
    return serviceProfiles.map((profile) => ({ ...profile, live: false }));
  return live.map((service) => {
    const profile = serviceProfiles.find((p) => p.match.test(service.name));
    return {
      image: fallbackImage,
      tip: 'Tell us about your field and the date you have in mind.',
      equipment: service.categories.join(', '),
      ...profile,
      id: service.id,
      name: profile?.name || service.name,
      description: service.description || profile?.description || '',
      ratePaise: service.ratePaise,
      unit: service.unit,
      live: true,
    };
  });
}

export function useSiteData() {
  const [data, setData] = useState(null);
  const [status, setStatus] = useState('loading');
  useEffect(() => {
    const request = new AbortController();
    api
      .get('/public/catalog', { signal: request.signal })
      .then((response) => {
        setData(response.data.data);
        setStatus('ready');
      })
      .catch(() => {
        if (!request.signal.aborted) setStatus('unavailable');
      });
    return () => request.abort();
  }, []);
  return { data, status };
}
