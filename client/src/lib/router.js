import { useEffect, useState } from 'react';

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
