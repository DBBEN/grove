import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

// ---- data version: bump() makes every useFetch refetch --------------------------
const DataCtx = createContext({ version: 0, bump: () => {} });
export const useData = () => useContext(DataCtx);

// ---- toasts --------------------------------------------------------------------
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function Providers({ children }) {
  const [version, setVersion] = useState(0);
  const bump = useCallback(() => setVersion((v) => v + 1), []);
  const [toasts, setToasts] = useState([]);
  const push = useCallback((message, kind = 'ok') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'err' ? 6000 : 3000);
  }, []);
  return (
    <DataCtx.Provider value={{ version, bump }}>
      <ToastCtx.Provider value={push}>
        {children}
        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((t) => (
            <div key={t.id} className={`toast ${t.kind}`}>{t.message}</div>
          ))}
        </div>
      </ToastCtx.Provider>
    </DataCtx.Provider>
  );
}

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

// ---- config ----------------------------------------------------------------------
const ConfigCtx = createContext({ currency: 'PHP', today: '', ai: { enabled: false } });
export const useConfig = () => useContext(ConfigCtx);
export const ConfigProvider = ConfigCtx.Provider;

// ---- hash router -------------------------------------------------------------------
function parseHash() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [p, q = ''] = raw.split('?');
  return { path: p.split('/').filter(Boolean), query: new URLSearchParams(q), raw };
}
export function useRoute() {
  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
export const navigate = (to) => {
  window.location.hash = to;
};
/** Update query params on the current route without losing the path. */
export function setQuery(patch) {
  const { path, query } = parseHash();
  const q = new URLSearchParams(query);
  for (const [k, v] of Object.entries(patch)) (v === null || v === undefined || v === '' ? q.delete(k) : q.set(k, v));
  const s = q.toString();
  window.location.hash = `/${path.join('/')}${s ? `?${s}` : ''}`;
}

// ---- global actions (modals owned by the app shell) ---------------------------------
const ActionsCtx = createContext({ newProject: () => {}, newTransaction: () => {}, editTransaction: () => {} });
export const useActions = () => useContext(ActionsCtx);
export const ActionsProvider = ActionsCtx.Provider;
