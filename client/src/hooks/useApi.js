import { useCallback, useEffect, useState } from 'react';
import { api } from '../services/api';
import { errorMessage } from '../utils/format';
export function useApi(path, params) {
  const [state, setState] = useState({
    data: null,
    loading: true,
    error: null,
  });
  const [version, setVersion] = useState(0);
  const serialized = JSON.stringify(params || {});
  const requestKey = `${path}:${serialized}:${version}`;
  useEffect(() => {
    const controller = new AbortController();
    // Fetch state belongs to this request; cancelled requests cannot overwrite newer results.
    api
      .get(path, { params: JSON.parse(serialized), signal: controller.signal })
      .then(({ data }) => {
        setState({
          key: requestKey,
          data: data.data,
          loading: false,
          error: null,
        });
      })
      .catch((error) => {
        if (error.code !== 'ERR_CANCELED')
          setState({
            key: requestKey,
            data: null,
            loading: false,
            error: errorMessage(error),
          });
      });
    return () => controller.abort();
  }, [path, serialized, version, requestKey]);
  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: null }));
    setVersion((v) => v + 1);
  }, []);
  return {
    ...(state.key === requestKey
      ? state
      : { data: null, loading: true, error: null }),
    reload,
  };
}
