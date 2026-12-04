import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config/env.js';

const SECRETS_FILE = path.join(DATA_DIR, 'secrets.json');

// Secrets come from the environment; anything missing is generated once and persisted in the data volume.
function loadSecrets() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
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

export const eq = (a, b) => {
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

export function hasValidCookie(req) {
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

export const isAuthed = (req) => hasValidToken(req) || hasValidCookie(req);
export const checkPassword = (pw) => typeof pw === 'string' && eq(pw, S.APP_PASSWORD);
