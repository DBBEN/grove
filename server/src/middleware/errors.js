import { HttpError } from '../utils/errors.js';

export function errorHandler(err, _req, res, _next) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (/constraint/i.test(err?.message ?? '')) return res.status(400).json({ error: err.message });
  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
}
