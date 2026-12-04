import express from 'express';
import { PUBLIC_DIR } from './config/env.js';
import { db } from './db/index.js';
import { securityHeaders } from './middleware/security.js';
import { errorHandler } from './middleware/errors.js';
import { serveClient } from './middleware/spa.js';
import auth from './routes/auth.js';
import mcp from './routes/mcp.js';
import api from './routes/index.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  app.use(securityHeaders);
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req, res) => {
    db.prepare('SELECT 1').get();
    res.json({ ok: true });
  });
  app.use('/api/auth', auth);
  app.use('/mcp', mcp);
  app.use('/api', api);
  serveClient(app, PUBLIC_DIR);
  app.use(errorHandler);
  return app;
}
