import { db, bad } from './db.js';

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
export const EFFORTS = ['low', 'medium', 'high'];

const DEFAULT_CONTEXT = 'The user is a hardware / embedded-systems developer who also does mechanical and electronics design.';
const DEFAULTS = { ai_model: 'claude-sonnet-5-5', ai_effort: 'medium', ai_context: DEFAULT_CONTEXT };

const get = (key) => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value;
const put = (key, value) =>
  db.prepare(`INSERT INTO settings (key, value) VALUES (?, ?)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`).run(key, value);
const del = (key) => db.prepare('DELETE FROM settings WHERE key = ?').run(key);

/** Effective AI config: a value saved in Settings wins over the .env value, which wins over the default. */
export function aiConfig() {
  const dbKey = get('anthropic_api_key');
  const envKey = process.env.ANTHROPIC_API_KEY || '';
  return {
    apiKey: dbKey || envKey,
    keySource: dbKey ? 'settings' : envKey ? 'env' : null,
    model: get('ai_model') || process.env.ANTHROPIC_MODEL || DEFAULTS.ai_model,
    effort: get('ai_effort') || DEFAULTS.ai_effort,
    context: get('ai_context') ?? (process.env.AI_CONTEXT || DEFAULTS.ai_context),
    base: (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, ''),
  };
}

/** Safe-to-send view: never includes the key itself. */
export function publicSettings() {
  const c = aiConfig();
  return {
    ai: {
      model: c.model,
      effort: c.effort,
      context: c.context,
      key_set: !!c.apiKey,
      key_hint: c.apiKey ? `…${c.apiKey.slice(-4)}` : '',
      key_source: c.keySource,
    },
    models: MODELS,
    efforts: EFFORTS,
    defaults: { model: DEFAULTS.ai_model, effort: DEFAULTS.ai_effort, context: DEFAULT_CONTEXT },
  };
}

export function updateSettings(body = {}) {
  const ai = body.ai ?? {};
  if (ai.model !== undefined) {
    const m = String(ai.model).trim();
    if (!/^[a-z0-9][a-z0-9._:/-]{2,100}$/i.test(m)) throw bad('Model ID looks invalid');
    put('ai_model', m);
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
  if (ai.clear_key) del('anthropic_api_key');
  else if (ai.api_key !== undefined && String(ai.api_key).trim() !== '') {
    const k = String(ai.api_key).trim();
    if (k.startsWith('sk-ant-oat')) {
      throw bad('That is a Claude subscription (OAuth) token, which the API does not accept. Create an API key in the Anthropic Console (sk-ant-api…).');
    }
    if (!/^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(k)) throw bad('That does not look like an Anthropic API key (expected sk-ant-api…)');
    put('anthropic_api_key', k);
  }
  return publicSettings();
}
