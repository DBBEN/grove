import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
const SECRETS_FILE = path.join(DATA_DIR, 'secrets.json');

// Secrets come from the environment; anything missing is generated once and persisted in the data volume.
function loadSecrets() {
  let stored = {};
  try { stored = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf8')); } catch { /* first run */ }
  const out = {
    APP_PASSWORD: process.env.APP_PASSWORD || stored.APP_PASSWORD,
    API_TOKEN: process.env.API_TOKEN || stored.API_TOKEN,
    SESSION_SECRET: process.env.SESSION_SECRET || stored.SESSION_SECRET,
  };
  let changed = false;
  for (const [k, bytes] of [['APP_PASSWORD', 9], ['API_TOKEN', 24], ['SESSION_SECRET', 32]]) {
    if (!out[k]) {
      out[k] = crypto.randomBytes(bytes).toString('base64url');
      stored[k] = out[k];
      changed = true;
      console.warn(`[auth] ${k} not set; generated one and saved it to ${SECRETS_FILE}`);
    }
  }
  if (changed) fs.writeFileSync(SECRETS_FILE, JSON.stringify(stored, null, 2), { mode: 0o600 });
  return out;
}
const S = loadSecrets();

const eq = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a)).digest();
  const y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
const sign = (v) => crypto.createHmac('sha256', S.SESSION_SECRET).update(v).digest('base64url');

const COOKIE = 'grove_session';
const MAX_AGE = 30 * 24 * 3600;

export function makeSessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const v = `${exp}.${sign(String(exp))}`;
  return `${COOKIE}=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}`;
}
export const clearSessionCookie = () => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;

function parseCookies(h = '') {
  return Object.fromEntries(
    h.split(';').map((p) => p.trim().split('=')).filter((p) => p.length >= 2).map(([k, ...v]) => [k, v.join('=')]),
  );
}

function hasValidCookie(req) {
  const v = parseCookies(req.headers.cookie)[COOKIE];
  if (!v) return false;
  const [exp, sig] = v.split('.');
  if (!exp || !sig || !eq(sig, sign(exp))) return false;
  return Number(exp) > Date.now() / 1000;
}

function bearer(req) {
  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization || '');
  return m ? m[1].trim() : null;
}
export const hasValidToken = (req) => {
  const t = bearer(req);
  return !!t && eq(t, S.API_TOKEN);
};

/** Accept either a browser session cookie or the API bearer token. */
export function requireAuth(req, res, next) {
  if (hasValidToken(req)) return next();
  if (hasValidCookie(req)) {
    // CSRF guard for cookie-authenticated writes: Origin (when sent) must match Host.
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const origin = req.headers.origin;
      if (origin) {
        let host = '';
        try { host = new URL(origin).host; } catch { /* invalid */ }
        if (host !== req.headers.host) return res.status(403).json({ error: 'Cross-origin request blocked' });
      }
    }
    return next();
  }
  return res.status(401).json({ error: 'Unauthorized' });
}

/** MCP endpoint: bearer token only (no cookies). */
export function requireToken(req, res, next) {
  if (hasValidToken(req)) return next();
  res.set('WWW-Authenticate', 'Bearer realm="grove"');
  return res.status(401).json({ error: 'Unauthorized' });
}

// ---- login with simple per-IP throttling -------------------------------------
const attempts = new Map();
export function login(req, res) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const rec = (attempts.get(ip) ?? []).filter((t) => now - t < 15 * 60_000);
  if (rec.length >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const pw = req.body?.password;
  if (typeof pw !== 'string' || !eq(pw, S.APP_PASSWORD)) {
    rec.push(now);
    attempts.set(ip, rec);
    return res.status(401).json({ error: 'Incorrect password' });
  }
  attempts.delete(ip);
  res.set('Set-Cookie', makeSessionCookie());
  res.json({ ok: true });
}
export function logout(_req, res) {
  res.set('Set-Cookie', clearSessionCookie());
  res.json({ ok: true });
}
export const isAuthed = (req) => hasValidToken(req) || hasValidCookie(req);
