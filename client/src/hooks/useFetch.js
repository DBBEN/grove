import { useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useData } from '../context/AppProviders.jsx';

// ---- fetch hook ----------------------------------------------------------------
export function useFetch(path) {
  const { version } = useData();
  const [state, setState] = useState({ path: null, data: null, error: null });
  const seq = useRef(0);
  useEffect(() => {
    if (path == null) return;
    const my = ++seq.current;
    api
      .get(path)
      .then((data) => my === seq.current && setState({ path, data, error: null }))
      .catch((error) => my === seq.current && setState((s) => ({ path, data: s.path === path ? s.data : null, error })));
  }, [path, version]);
  const fresh = state.path === path;
  return {
    data: fresh ? state.data : null,
    error: fresh ? state.error : null,
    loading: path != null && (!fresh || (state.data === null && !state.error)),
  };
}
