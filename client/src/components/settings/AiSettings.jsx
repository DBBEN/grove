import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { AiGuide } from './AiGuide.jsx';
import { Badge, Icon, Seg, Spinner } from '../ui/index.js';

const EFFORT_HELP = {
  low: 'Fastest and cheapest. Shorter plans, fewer tasks.',
  medium: 'Balanced speed, cost and quality (default).',
  high: 'Most thorough. Slower and uses more tokens.',
};
const CUSTOM = '__custom__';

export function AiSettings({ data, onSaved }) {
  const toast = useToast();
  const { ai } = data;
  const known = data.models.some((m) => m.id === ai.model);
  const [provider, setProvider] = useState(ai.provider);
  const [model, setModel] = useState(known ? ai.model : CUSTOM);
  const [custom, setCustom] = useState(known ? '' : ai.model);
  const [effort, setEffort] = useState(ai.effort);
  const [context, setContext] = useState(ai.context);
  const [token, setToken] = useState('');
  const [key, setKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);

  const sub = provider === 'claude-code';
  const chosenModel = model === CUSTOM ? custom.trim() : model;
  const dirty = provider !== ai.provider || chosenModel !== ai.model || effort !== ai.effort || context !== ai.context || token.trim() !== '' || key.trim() !== '';
  const credSet = sub ? ai.token_set : ai.key_set;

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

  const badge = sub
    ? (ai.token_set ? <Badge tone="income">Token {ai.token_source === 'env' ? 'from .env' : 'saved'} · {ai.token_hint}</Badge> : <Badge tone="p-high">No token</Badge>)
    : (ai.key_set ? <Badge tone="income">Key {ai.key_source === 'env' ? 'from .env' : 'saved'} · {ai.key_hint}</Badge> : <Badge tone="p-high">No API key</Badge>);
  const removable = sub ? ai.token_source === 'settings' : ai.key_source === 'settings';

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
          <div className="lbl">Sign in with<small>How Grove reaches Claude</small></div>
          <div className="effort-opts">
            <Seg value={provider} onChange={(p) => { setProvider(p); setResult(null); }} options={data.providers.map((p) => ({ id: p.id, label: p.label }))} />
            <span className="field-hint">{data.providers.find((p) => p.id === provider)?.note}</span>
          </div>
        </div>

        <div className="setting-row">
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
          <button className="btn" onClick={onTest} disabled={testing || busy || (!credSet && !(sub ? token : key).trim())}>
            {testing ? <Spinner /> : <Icon name="sparkles" size={16} />} Test connection
          </button>
          {dirty && !busy && <span className="muted">Unsaved changes</span>}
          {testing && <span className="muted">{sub ? 'Starting Claude Code…' : 'Contacting Anthropic…'}</span>}
        </div>
        {result && (
          <div className={`notice mt ${result.ok ? 'info' : 'danger'}`} role="status">
            <Icon name={result.ok ? 'checkCircle' : 'alert'} />
            <div>{result.ok ? <>Connected via {result.provider === 'claude-code' ? 'your Claude subscription' : 'the API'}: <b>{result.model}</b> at <b>{result.effort}</b> effort replied in {(result.ms / 1000).toFixed(1)}s.</> : result.error}</div>
          </div>
        )}
        <div className="mt"><AiGuide provider={provider} /></div>
      </div>
    </div>
  );
}
