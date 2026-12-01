import { db, tx, bad } from './db.js';

db.exec(`
CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

export const MODELS = [
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', note: 'Balanced: recommended default' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', note: 'Most capable, slower and pricier' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5', note: 'Fastest and cheapest' },
];
// Local models served by RKLLama on the NPU (apps/llm). Any other model ID can be typed in as a custom one.
export const LOCAL_MODELS = [
  { id: 'qwen3.5-npu:2b', label: 'Qwen3.5 2B (NPU)', note: 'Runs on this Pi, free and private, ~9 tok/s' },
];
export const EFFORTS = ['low', 'medium', 'high'];
export const PROVIDERS = [
  { id: 'claude-code', label: 'Claude subscription', note: 'Uses your Pro/Max plan via a setup-token' },
  { id: 'api', label: 'Anthropic API key', note: 'Pay-per-token from the Anthropic Console' },
  { id: 'rkllama', label: 'Local (NPU)', note: 'Qwen3.5 on this Pi via RKLLama: free and private, but slow and less accurate' },
];

const DEFAULT_CONTEXT = 'The user is a hardware / embedded-systems developer who also does mechanical and electronics design.';
const DEFAULTS = { ai_provider: 'claude-code', ai_model: 'claude-sonnet-5-5', ai_model_local: 'qwen3.5-npu:2b', ai_effort: 'medium', ai_context: DEFAULT_CONTEXT };

const get = (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value;
const put = (key, value) =>
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`).run(key, value);
const del = (key) => db.prepare('DELETE FROM settings WHERE key = ?').run(key);

/** Effective AI config: a value saved in Settings wins over the .env value, which wins over the default. */
export function aiConfig() {
  const dbKey = get('anthropic_api_key');
  const envKey = process.env.ANTHROPIC_API_KEY || '';
  const dbTok = get('claude_oauth_token');
  const envTok = process.env.CLAUDE_CODE_OAUTH_TOKEN || '';
  const apiKey = dbKey || envKey;
  const oauthToken = dbTok || envTok;
  // Explicit choice wins; otherwise use whichever credential exists (subscription first).
  const provider = get('ai_provider') || (oauthToken ? 'claude-code' : apiKey ? 'api' : DEFAULTS.ai_provider);
  const modelClaude = get('ai_model') || process.env.ANTHROPIC_MODEL || DEFAULTS.ai_model;
  const modelLocal = get('ai_model_local') || DEFAULTS.ai_model_local;
  return {
    provider,
    apiKey,
    keySource: dbKey ? 'settings' : envKey ? 'env' : null,
    oauthToken,
    tokenSource: dbTok ? 'settings' : envTok ? 'env' : null,
    model: provider === 'rkllama' ? modelLocal : modelClaude,
    modelClaude,
    modelLocal,
    localBase: (process.env.RKLLAMA_URL || 'http://rkllama:8080').replace(/\/$/, ''),
    effort: get('ai_effort') || DEFAULTS.ai_effort,
    context: get('ai_context') ?? (process.env.AI_CONTEXT || DEFAULTS.ai_context),
    base: (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  };
}

// The local provider needs no credential.
export const hasCredential = (c = aiConfig()) => (c.provider === 'rkllama' ? true : c.provider === 'claude-code' ? !!c.oauthToken : !!c.apiKey);

/** Safe-to-send view: never includes the key itself. */
export function publicSettings() {
  const c = aiConfig();
  return {
    ai: {
      provider: c.provider,
      model: c.model,
      model_claude: c.modelClaude,
      model_local: c.modelLocal,
      effort: c.effort,
      context: c.context,
      key_set: !!c.apiKey,
      key_hint: c.apiKey ? `…${c.apiKey.slice(-4)}` : '',
      key_source: c.keySource,
      token_set: !!c.oauthToken,
      token_hint: c.oauthToken ? `…${c.oauthToken.slice(-4)}` : '',
      token_source: c.tokenSource,
    },
    providers: PROVIDERS,
    models: MODELS,
    local_models: LOCAL_MODELS,
    efforts: EFFORTS,
    defaults: { provider: DEFAULTS.ai_provider, model: DEFAULTS.ai_model, model_local: DEFAULTS.ai_model_local, effort: DEFAULTS.ai_effort, context: DEFAULT_CONTEXT },
  };
}

export function updateSettings(body = {}) {
  // All-or-nothing: a rejected value (e.g. a malformed token) must not leave earlier fields half-saved.
  return tx(() => applyUpdate(body));
}

function applyUpdate(body) {
  const ai = body.ai ?? {};
  if (ai.provider !== undefined) {
    if (!PROVIDERS.some((p) => p.id === ai.provider)) throw bad('Unknown AI provider');
    put('ai_provider', ai.provider);
  }
  if (ai.model !== undefined) {
    const m = String(ai.model).trim();
    if (!/^[a-z0-9][a-z0-9._:/-]{2,100}$/i.test(m)) throw bad('Model ID looks invalid');
    // The model is stored per provider so switching to the local model and back keeps both choices.
    put((ai.provider ?? aiConfig().provider) === 'rkllama' ? 'ai_model_local' : 'ai_model', m);
  }
  if (ai.effort !== undefined) {
    if (!EFFORTS.includes(ai.effort)) throw bad(`Effort must be one of: ${EFFORTS.join(', ')}`);
    put('ai_effort', ai.effort);
  }
  if (ai.context !== undefined) {
    const c = String(ai.context).trim();
    if (c.length > 1000) throw bad('Context is too long (max 1000 characters)');
    put('ai_context', c);
  }
  if (ai.clear_token) del('claude_oauth_token');
  else if (ai.oauth_token !== undefined && String(ai.oauth_token).trim() !== '') {
    const t = String(ai.oauth_token).trim();
    if (t.startsWith('sk-ant-api')) throw bad('That is an API key. Paste it in the API key field, or run `claude setup-token` to get a subscription token (sk-ant-oat01-…).');
    if (!/^sk-ant-oat[0-9]*-[A-Za-z0-9_-]{20,500}$/.test(t)) throw bad('That does not look like a Claude setup-token (expected sk-ant-oat01-…)');
    put('claude_oauth_token', t);
  }
  if (ai.clear_key) del('anthropic_api_key');
  else if (ai.api_key !== undefined && String(ai.api_key).trim() !== '') {
    const k = String(ai.api_key).trim();
    if (k.startsWith('sk-ant-oat')) {
      throw bad('That is a Claude subscription (setup-token) token. Paste it in the Subscription token field; the API key field needs an sk-ant-api… key.');
    }
    if (!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(k)) throw bad('That does not look like an Anthropic API key (expected sk-ant-api…)');
    put('anthropic_api_key', k);
  }
  return publicSettings();
}
