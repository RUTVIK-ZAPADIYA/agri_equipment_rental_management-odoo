import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import { recall, remember } from '../services/cache';
import { collect } from '../services/collect';
import { errorMessage } from '../utils/format';
const blank = { key: null, data: null, error: null, version: -1 };
// `key` identifies the request; the loader may change on every render.
// Raise `revision` after saving a change to load the same request again.
// `fresh` waits for the server, for forms that must start from the saved values.
export function useAsync(
  key,
  loader,
  { keep = false, revision = 0, fresh = false } = {},
) {
  const [state, setState] = useState(blank);
  const [reloads, setReloads] = useState(0);
  const version = reloads + revision;
  const load = useRef(loader);
  useEffect(() => {
    load.current = loader;
  });
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    load
      .current(controller.signal)
      .then((data) => {
        // Fetch state belongs to this request; cancelled requests cannot overwrite newer results.
        if (controller.signal.aborted) return;
        remember(key, data);
        setState({ key, version, data, error: null });
      })
      .catch((error) => {
        if (!controller.signal.aborted && error.code !== 'ERR_CANCELED')
          setState((old) => ({
            key,
            version,
            data: old.key === key ? old.data : null,
            error: errorMessage(error),
          }));
      });
    return () => controller.abort();
  }, [key, version]);
  const reload = useCallback(() => setReloads((v) => v + 1), []);
  const current = state.key === key;
  // What this visit already knows is shown while the server is asked again.
  const known = fresh || key === null ? undefined : recall(key);
  return {
    // A reload keeps what is on screen instead of flashing a skeleton.
    data:
      key === null
        ? null
        : current
          ? state.data
          : (known ?? (keep ? state.data : null)),
    error: current ? state.error : null,
    loading: key !== null && (!current || state.version !== version),
    reload,
  };
}
// Pass a null path to skip the request, for example without permission.
export function useApi(path, params, options) {
  return useAsync(
    path && path + ':' + JSON.stringify(params || {}),
    (signal) => api.get(path, { params, signal }).then(({ data }) => data.data),
    options,
  );
}
// A report with the dates it was made for. The last one stays on screen while
// the next loads, so its figures and labels always belong together.
export function useReport(params) {
  const { data, ...rest } = useAsync(
    params && 'report:' + JSON.stringify(params),
    (signal) =>
      api
        .get('/operations/reports', { params, signal })
        .then(({ data }) => ({ rows: data.data, params })),
    { keep: true },
  );
  return { ...rest, data: data?.rows, params: data?.params || params };
}
// Every record of a paged endpoint, up to a safe limit.
export function useCollection(path, params, options) {
  return useAsync(
    path && 'all:' + path + ':' + JSON.stringify(params || {}),
    (signal) => collect(path, params, { signal, max: options?.max }),
    options,
  );
}
