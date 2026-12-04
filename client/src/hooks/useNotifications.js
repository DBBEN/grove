import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api/client.js';
import { useData } from '../context/AppProviders.jsx';

const REFRESH_MS = 60_000;

/** The notification feed: refetched after any change, every minute, and when the tab is shown again. */
export function useNotifications() {
  const { version } = useData();
  const [data, setData] = useState(null);
  const seq = useRef(0);

  const load = useCallback(() => {
    const my = ++seq.current;
    api.get('/notifications').then((d) => my === seq.current && setData(d)).catch(() => {});
  }, []);

  useEffect(() => { load(); }, [load, version]);
  useEffect(() => {
    const timer = setInterval(load, REFRESH_MS);
    const shown = () => document.visibilityState === 'visible' && load();
    document.addEventListener('visibilitychange', shown);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', shown); };
  }, [load]);

  const unread = data?.unread ?? 0;
  useEffect(() => {
    document.title = unread ? `(${unread}) Grove` : 'Grove';
    return () => { document.title = 'Grove'; };
  }, [unread]);

  const markRead = useCallback((body) => {
    const my = ++seq.current;
    api.post('/notifications/read', body).then((d) => my === seq.current && setData(d)).catch(() => {});
  }, []);

  return { data, reload: load, markRead };
}
