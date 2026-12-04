import { Router } from 'express';
import { checkPassword, clearSessionCookie, isAuthed, makeSessionCookie } from '../services/auth.js';

// ---- login with simple per-IP throttling -------------------------------------
const attempts = new Map();
function login(req, res) {
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const rec = (attempts.get(ip) ?? []).filter((t) => now - t < 15 * 60_000);
  if (rec.length >= 10) return res.status(429).json({ error: 'Too many attempts. Try again in a few minutes.' });
  const pw = req.body?.password;
  if (!checkPassword(pw)) {
    rec.push(now);
    attempts.set(ip, rec);
    return res.status(401).json({ error: 'Incorrect password' });
  }
  attempts.delete(ip);
  res.set('Set-Cookie', makeSessionCookie());
  res.json({ ok: true });
}
function logout(_req, res) {
  res.set('Set-Cookie', clearSessionCookie());
  res.json({ ok: true });
}

const router = Router();
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', (req, res) => res.json({ authenticated: isAuthed(req) }));
export default router;
