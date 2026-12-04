import { useCallback, useEffect, useState } from 'react';
import Login from './pages/LoginPage.jsx';
import { api } from './api/client.js';
import { ConfigProvider } from './context/config.js';
import { setCurrency } from './lib/format.js';
import { AppShell } from './components/layout/AppShell.jsx';
import { Loading } from './components/ui/index.js';

export default function App() {
  const [authed, setAuthed] = useState(null);
  const [config, setConfig] = useState(null);

  const loadConfig = useCallback(async () => {
    const c = await api.get('/config');
    setCurrency(c.currency);
    setConfig(c);
  }, []);

  useEffect(() => {
    api.get('/auth/me').then((r) => setAuthed(r.authenticated)).catch(() => setAuthed(false));
    const off = () => setAuthed(false);
    window.addEventListener('grove:unauthorized', off);
    return () => window.removeEventListener('grove:unauthorized', off);
  }, []);

  useEffect(() => {
    if (authed) loadConfig().catch(() => setAuthed(false));
    else setConfig(null);
  }, [authed, loadConfig]);

  if (authed === null) return <Loading />;
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;
  if (!config) return <Loading />;
  return (
    <ConfigProvider value={config}>
      <AppShell reloadConfig={loadConfig} />
    </ConfigProvider>
  );
}
