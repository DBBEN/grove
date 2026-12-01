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

function Guide({ provider }) {
  if (provider === 'rkllama') {
    return (
      <details className="guide">
        <summary><Icon name="key" size={16} /> About the local model <Icon name="chevron" size={16} style={{ marginLeft: 'auto' }} /></summary>
        <div className="guide-body">
          <p>Runs <b>Qwen3.5 2B</b> on this Pi's NPU through the <code>rkllama</code> container (<code>apps/llm</code>). No account, no cost, and nothing leaves the device.</p>
          <ul>
            <li>Speed is about 9 tokens/s, so a full project plan can take a few minutes. Quick-add transactions take a few seconds.</li>
            <li>A 2B model is much less accurate than Claude. Check its suggestions before accepting them.</li>
            <li>The first request after idle loads the model (about 20 s).</li>
            <li>Needs the <code>rkllama</code> container running (<code>docker compose up -d rkllama</code> in <code>apps/llm</code>).</li>
          </ul>
        </div>
      </details>
    );
  }
  return (
    <details className="guide">
      <summary><Icon name="key" size={16} /> {provider === 'claude-code' ? 'How to get a setup-token (Claude subscription)' : 'How to get an Anthropic API key'} <Icon name="chevron" size={16} style={{ marginLeft: 'auto' }} /></summary>
      {provider === 'claude-code' ? (
        <div className="guide-body">
          <p>Uses your Claude <b>Pro/Max</b> plan, with no API billing. Grove runs Claude Code headlessly inside its container with your token.</p>
          <ol>
            <li>On any computer that has Claude Code installed (the Pi does), run <code>claude setup-token</code>.</li>
            <li>Open the URL it prints, sign in with your Claude account and approve. Paste the code it asks for back into the terminal.</li>
            <li>It prints a long-lived token starting with <code>sk-ant-oat01-</code>. Copy it right away; it's shown once.</li>
            <li>Paste it into <b>Subscription token</b> above, press <b>Save changes</b>, then <b>Test connection</b>.</li>
          </ol>
          <div className="notice warn">
            <Icon name="alert" />
            <div>
              Usage counts against your plan's limits, shared with the Claude app, Claude Code and OpenClaw. Treat the token like a password: anyone holding it can use your plan.
              Anthropic's rules for subscription use outside its own apps can change; if it stops working, switch the provider to an API key.
            </div>
          </div>
        </div>
      ) : (
        <div className="guide-body">
          <div className="notice warn">
            <Icon name="alert" />
            <div>A Claude Pro/Max subscription does <b>not</b> include API access. The API is billed separately, per token, from prepaid credits. To use your subscription instead, switch the provider to <b>Claude subscription</b>.</div>
          </div>
          <ol>
            <li>Sign in at <a href="https://console.anthropic.com" target="_blank" rel="noreferrer noopener">console.anthropic.com</a>.</li>
            <li>Open <b>Settings → Billing</b>, add a payment method and buy a small amount of prepaid credit.</li>
            <li>Open <b>Settings → API keys → Create key</b>, name it <code>grove</code> and copy the <code>sk-ant-api03-…</code> key (shown once).</li>
            <li>Optional: set a monthly spend limit under <b>Limits</b>.</li>
            <li>Paste the key above, press <b>Save changes</b>, then <b>Test connection</b>.</li>
          </ol>
        </div>
      )}
    </details>
  );
}

function AiSettings({ data, onSaved }) {
  const toast = useToast();
  const { ai } = data;
  const [provider, setProvider] = useState(ai.provider);
  const modelsFor = (p) => (p === 'rkllama' ? data.local_models : data.models);
  const savedFor = (p) => (p === 'rkllama' ? ai.model_local : ai.model_claude);
  const isKnown = (p, id) => modelsFor(p).some((m) => m.id === id);
  const [model, setModel] = useState(isKnown(ai.provider, ai.model) ? ai.model : CUSTOM);
  const [custom, setCustom] = useState(isKnown(ai.provider, ai.model) ? '' : ai.model);
  const pickProvider = (p) => {
    setProvider(p);
    setResult(null);
    const id = savedFor(p);
    setModel(isKnown(p, id) ? id : CUSTOM);
    setCustom(isKnown(p, id) ? '' : id);
  };
  const [effort, setEffort] = useState(ai.effort);
  const [context, setContext] = useState(ai.context);
  const [token, setToken] = useState('');
  const [key, setKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);

  const local = provider === 'rkllama';
  const sub = provider === 'claude-code';
  const chosenModel = model === CUSTOM ? custom.trim() : model;
  const dirty = provider !== ai.provider || chosenModel !== savedFor(provider) || (!local && effort !== ai.effort) || context !== ai.context || token.trim() !== '' || key.trim() !== '';
  const credSet = local ? true : sub ? ai.token_set : ai.key_set;

  const save = async (extra = {}) => {
    setBusy(true);
    try {
      const body = { provider, model: chosenModel, effort, context, ...extra };
      if (token.trim()) body.oauth_token = token.trim();
      if (key.trim()) body.api_key = key.trim();
      await api.put('/settings', { ai: body });
      setToken('');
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
  const onRemove = async () => { if (await save(sub ? { clear_token: true } : { clear_key: true })) toast(sub ? 'Subscription token removed' : 'API key removed'); };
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

  const badge = local
    ? <Badge tone="income">Local · no key needed</Badge>
    : sub
    ? (ai.token_set ? <Badge tone="income">Token {ai.token_source === 'env' ? 'from .env' : 'saved'} · {ai.token_hint}</Badge> : <Badge tone="p-high">No token</Badge>)
    : (ai.key_set ? <Badge tone="income">Key {ai.key_source === 'env' ? 'from .env' : 'saved'} · {ai.key_hint}</Badge> : <Badge tone="p-high">No API key</Badge>);
  const removable = !local && (sub ? ai.token_source === 'settings' : ai.key_source === 'settings');

  return (
    <div className="card">
      <div className="card-head col">
        <div className="row" style={{ width: '100%' }}>
          <h3 style={{ fontSize: 16 }}>AI assistant</h3>
          <span className="spacer" />
          {badge}
        </div>
        <p className="card-desc">Powers “Plan with AI”, task suggestions and quick-add transactions.</p>
      </div>
      <div className="card-body">
        <div className="setting-row">
          <div className="lbl">Sign in with<small>How Grove reaches the AI</small></div>
          <div className="effort-opts">
            <Seg value={provider} onChange={pickProvider} options={data.providers.map((p) => ({ id: p.id, label: p.label }))} />
            <span className="field-hint">{data.providers.find((p) => p.id === provider)?.note}</span>
          </div>
        </div>

        {!local && <div className="setting-row">
          <div className="lbl">{sub ? 'Subscription token' : 'Anthropic API key'}<small>Stored in Grove's database on this device. Never sent back to the browser.</small></div>
          <div className="stack" style={{ gap: 8 }}>
            <div className="row">
              <input
                className="input" type={reveal ? 'text' : 'password'}
                value={sub ? token : key} onChange={(e) => (sub ? setToken : setKey)(e.target.value)}
                placeholder={credSet ? `Saved (${sub ? ai.token_hint : ai.key_hint}). Paste a new one to replace` : sub ? 'sk-ant-oat01-…  (from `claude setup-token`)' : 'sk-ant-api03-…'}
                autoComplete="off" spellCheck="false" aria-label={sub ? 'Subscription token' : 'Anthropic API key'}
              />
              <button type="button" className="btn sm" onClick={() => setReveal((r) => !r)}>{reveal ? 'Hide' : 'Show'}</button>
              {removable && <button type="button" className="btn sm danger" onClick={onRemove} disabled={busy}>Remove</button>}
            </div>
            {(sub ? ai.token_source : ai.key_source) === 'env' && (
              <span className="field-hint">Currently using <code>{sub ? 'CLAUDE_CODE_OAUTH_TOKEN' : 'ANTHROPIC_API_KEY'}</code> from the server's .env. Saving one here overrides it.</span>
            )}
          </div>
        </div>}

        <div className="setting-row">
          <div className="lbl">Model<small>{local ? 'Served by RKLLama on the NPU' : 'Default: Claude Sonnet 5.5'}</small></div>
          <div className="stack" style={{ gap: 8 }}>
            <select className="select" value={model} onChange={(e) => setModel(e.target.value)} aria-label="Model">
              {modelsFor(provider).map((m) => <option key={m.id} value={m.id}>{m.label}{m.id === (local ? data.defaults.model_local : data.defaults.model) ? ' (default)' : ''} · {m.note}</option>)}
              <option value={CUSTOM}>Custom model ID…</option>
            </select>
            {model === CUSTOM && <input className="input" value={custom} onChange={(e) => setCustom(e.target.value)} placeholder={local ? 'e.g. qwen3.5-npu:2b (as listed by rkllama)' : 'e.g. claude-sonnet-5-5'} aria-label="Custom model ID" spellCheck="false" />}
          </div>
        </div>

        {!local && <div className="setting-row">
          <div className="lbl">Effort<small>How hard the model works per request</small></div>
          <div className="effort-opts">
            <Seg value={effort} onChange={setEffort} options={data.efforts.map((e) => ({ id: e, label: e[0].toUpperCase() + e.slice(1) + (e === data.defaults.effort ? ' ·default' : '') }))} />
            <span className="field-hint">{EFFORT_HELP[effort]}</span>
          </div>
        </div>}

        <div className="setting-row">
          <div className="lbl">About you<small>Added to every AI prompt so suggestions fit your work</small></div>
          <textarea className="textarea" value={context} onChange={(e) => setContext(e.target.value)} maxLength={1000} aria-label="AI context" />
        </div>

        <div className="row wrap" style={{ marginTop: 4 }}>
          <button className="btn primary" onClick={onSave} disabled={busy || !dirty || !chosenModel}>{busy ? 'Saving…' : 'Save changes'}</button>
          <button className="btn" onClick={onTest} disabled={testing || busy || (!credSet && !(sub ? token : key).trim())}>
            {testing ? <Spinner /> : <Icon name="sparkles" size={16} />} Test connection
          </button>
          {dirty && !busy && <span className="muted">Unsaved changes</span>}
          {testing && <span className="muted">{local ? 'Waiting for the NPU (first run loads the model)…' : sub ? 'Starting Claude Code…' : 'Contacting Anthropic…'}</span>}
        </div>
        {result && (
          <div className={`notice mt ${result.ok ? 'info' : 'danger'}`} role="status">
            <Icon name={result.ok ? 'checkCircle' : 'alert'} />
            <div>{result.ok ? <>Connected via {result.provider === 'rkllama' ? 'the local NPU' : result.provider === 'claude-code' ? 'your Claude subscription' : 'the API'}: <b>{result.model}</b>{result.effort ? <> at <b>{result.effort}</b> effort</> : null} replied in {(result.ms / 1000).toFixed(1)}s.</> : result.error}</div>
          </div>
        )}
        <div className="mt"><Guide provider={provider} /></div>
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
