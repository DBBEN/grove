import { useEffect, useState } from 'react';
import { useData } from '../context/AppProviders.jsx';
import { useConfig } from '../context/config.js';
import { useFetch } from '../hooks/useFetch.js';
import { NotificationSettings } from '../components/settings/NotificationSettings.jsx';
import { AiSettings } from '../components/settings/AiSettings.jsx';
import { Loading, Seg } from '../components/ui/index.js';

export default function Settings({ theme, setTheme, reloadConfig }) {
  const { bump } = useData();
  const cfg = useConfig();
  const { data, error } = useFetch('/settings');
  const [origin, setOrigin] = useState('');
  useEffect(() => setOrigin(window.location.origin), []);
  if (!data) return <Loading error={error} />;

  const onSaved = async () => { bump(); await reloadConfig(); };

  return (
    <>
      <div className="page-head">
        <div className="titles">
          <h1>Settings</h1>
          <p className="sub">AI, appearance and connection details.</p>
        </div>
      </div>
      <div className="settings">
        <NotificationSettings value={data.notifications} />

        <AiSettings data={data} onSaved={onSaved} />

        <div className="card">
          <div className="card-head col"><h3 style={{ fontSize: 16 }}>Appearance</h3><p className="card-desc">Stored in this browser.</p></div>
          <div className="card-body">
            <Seg value={theme} onChange={setTheme} options={[{ id: 'light', label: 'Light', icon: 'sun' }, { id: 'dark', label: 'Dark', icon: 'moon' }]} />
          </div>
        </div>

        <div className="card">
          <div className="card-head col"><h3 style={{ fontSize: 16 }}>Connection</h3><p className="card-desc">Read-only. Change these in Grove's <code>.env</code> and restart the container.</p></div>
          <div className="card-body">
            <dl className="kv" style={{ margin: 0 }}>
              <dt>MCP endpoint</dt><dd><code>{origin}/mcp</code> <span className="muted">(bearer token from <code>API_TOKEN</code>)</span></dd>
              <dt>Currency</dt><dd>{cfg.currency}</dd>
              <dt>Time zone</dt><dd>{cfg.timezone}</dd>
            </dl>
          </div>
        </div>
      </div>
    </>
  );
}
