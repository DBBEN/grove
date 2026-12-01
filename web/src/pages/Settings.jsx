import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useConfig, useData, useFetch, useToast } from '../store.jsx';
import { Badge, Field, Icon, Loading, Seg, Spinner } from '../ui.jsx';

const EFFORT_HELP = {
  low: 'Fastest and cheapest. Shorter plans, fewer tasks.',
  medium: 'Balanced speed, cost and quality (default).',
  high: 'Most thorough. Slower and uses more tokens.',
};
const CUSTOM = '__custom__';

function KeyGuide() {
  return (
    <details className="guide">
      <summary><Icon name="key" size={16} /> How to get an Anthropic API key <Icon name="chevron" size={16} className="spacer-icon" style={{ marginLeft: 'auto' }} /></summary>
      <div className="guide-body">
        <div className="notice warn">
          <Icon name="alert" />
          <div>
            A Claude <b>Pro/Max subscription does not include API access</b>. The API is billed separately, per token, from prepaid credits.
            Subscription logins (<code>claude setup-token</code>, <code>sk-ant-oat…</code>) are not valid API keys. Grove rejects them.
          </div>
        </div>
        <ol>
          <li>Sign in at <a href="https://console.anthropic.com" target="_blank" rel="noreferrer noopener">console.anthropic.com</a> with the same email as your Claude account (this creates a separate Console organization).</li>
          <li>Open <b>Settings → Billing</b> and add a payment method, then buy a small amount of prepaid credit (a few dollars goes a long way for planning prompts).</li>
          <li>Open <b>Settings → API keys → Create key</b>. Name it <code>grove</code> and copy the key (<code>sk-ant-api03-…</code>). It's shown once.</li>
          <li>Optional: under <b>Limits</b> set a monthly spend cap so a mistake can't run up a bill.</li>
          <li>Paste the key above and press <b>Save</b>, then <b>Test connection</b>.</li>
        </ol>
        <p className="muted">
          No key? You can still ask Claurange in chat to plan a project. It runs on your Claude subscription and creates the project and tasks in Grove directly through MCP.
        </p>
      </div>
    </details>
  );
}

function AiSettings({ data, onSaved }) {
  const toast = useToast();
  const { ai } = data;
  const known = data.models.some((m) => m.id === ai.model);
  const [model, setModel] = useState(known ? ai.model : CUSTOM);
  const [custom, setCustom] = useState(known ? '' : ai.model);
  const [effort, setEffort] = useState(ai.effort);
  const [context, setContext] = useState(ai.context);
  const [key, setKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);

  const chosenModel = model === CUSTOM ? custom.trim() : model;
  const dirty = chosenModel !== ai.model || effort !== ai.effort || context !== ai.context || key.trim() !== '';

  const save = async (extra = {}) => {
    setBusy(true);
    try {
      const body = { model: chosenModel, effort, context, ...extra };
      if (key.trim()) body.api_key = key.trim();
      await api.put('/settings', { ai: body });
      setKey('');
      await onSaved();
      return true;
    } catch (e) {
      toast(e.message, 'err');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const onSave = async () => { if (await save()) toast('Settings saved'); };
  const onRemoveKey = async () => { if (await save({ clear_key: true })) toast('API key removed'); };
  const onTest = async () => {
    if (dirty && !(await save())) return;
    setTesting(true);
    setResult(null);
    try {
      setResult({ ok: true, ...(await api.post('/settings/ai/test')) });
    } catch (e) {
      setResult({ ok: false, error: e.message });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="card">
      <div className="card-head col">
        <div className="row" style={{ width: '100%' }}>
          <h3 style={{ fontSize: 16 }}>AI assistant</h3>
          <span className="spacer" />
          {ai.key_set ? <Badge tone="income">Key {ai.key_source === 'env' ? 'from .env' : 'saved'} · {ai.key_hint}</Badge> : <Badge tone="p-high">No API key</Badge>}
        </div>
        <p className="card-desc">Powers “Plan with AI”, task suggestions and quick-add transactions.</p>
      </div>
      <div className="card-body">
        <div className="setting-row">
          <div className="lbl">Anthropic API key<small>Stored in Grove's database on this device. Never sent back to the browser.</small></div>
          <div className="stack" style={{ gap: 8 }}>
            <div className="row">
              <input
                className="input" type={reveal ? 'text' : 'password'} value={key} onChange={(e) => setKey(e.target.value)}
                placeholder={ai.key_set ? `Saved (${ai.key_hint}). Paste a new key to replace` : 'sk-ant-api03-…'}
                autoComplete="off" spellCheck="false" aria-label="Anthropic API key"
              />
              <button type="button" className="btn sm" onClick={() => setReveal((r) => !r)}>{reveal ? 'Hide' : 'Show'}</button>
              {ai.key_source === 'settings' && <button type="button" className="btn sm danger" onClick={onRemoveKey} disabled={busy}>Remove</button>}
            </div>
            {ai.key_source === 'env' && <span className="field-hint">Currently using <code>ANTHROPIC_API_KEY</code> from the server's .env. Saving a key here overrides it.</span>}
          </div>
        </div>

        <div className="setting-row">
          <div className="lbl">Model<small>Default: Claude Sonnet 5.5</small></div>
          <div className="stack" style={{ gap: 8 }}>
            <select className="select" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
              {data.models.map((m) => <option key={m.id} value={m.id}>{m.label}{m.id === data.defaults.model ? ' (default)' : ''} · {m.note}</option>)}
              <option value={CUSTOM}>Custom model ID…</option>
            </select>
            {model === CUSTOM && <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. claude-sonnet-5-5" aria-label="Custom model ID" spellCheck="false" />}
          </div>
        </div>

        <div className="setting-row">
          <div className="lbl">Effort<small>How hard the model works per request</small></div>
          <div className="effort-opts">
            <Seg value={effort} onChange={setEffort} options={data.efforts.map((e) => ({ id: e, label: e[0].toUpperCase() + e.slice(1) + (e === data.defaults.effort ? ' ·default' : '') }))} />
            <span className="field-hint">{EFFORT_HELP[effort]}</span>
          </div>
        </div>

        <div className="setting-row">
          <div className="lbl">About you<small>Added to every AI prompt so suggestions fit your work</small></div>
          <textarea className="textarea" value={context} onChange={(e) => setContext(e.target.value)} maxLength={1000} aria-label="AI context" />
        </div>

        <div className="row wrap" style={{ marginTop: 4 }}>
          <button className="btn primary" onClick={onSave} disabled={busy || !dirty || !chosenModel}>{busy ? 'Saving…' : 'Save changes'}</button>
          <button className="btn" onClick={onTest} disabled={testing || busy || (!ai.key_set && !key.trim())}>
            {testing ? <Spinner /> : <Icon name="sparkles" size={16} />} Test connection
          </button>
          {dirty && !busy && <span className="muted">Unsaved changes</span>}
        </div>
        {result && (
          <div className={`notice mt ${result.ok ? 'info' : 'danger'}`} role="status">
            <Icon name={result.ok ? 'checkCircle' : 'alert'} />
            <div>{result.ok ? <>Connected: <b>{result.model}</b> at <b>{result.effort}</b> effort replied in {(result.ms / 1000).toFixed(1)}s.</> : result.error}</div>
          </div>
        )}
        <div className="mt"><KeyGuide /></div>
      </div>
    </div>
  );
}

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
