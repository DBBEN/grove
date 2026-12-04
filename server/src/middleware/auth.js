import { hasValidCookie, hasValidToken } from '../services/auth.js';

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
