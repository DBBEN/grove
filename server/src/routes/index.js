import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import overview from './overview.js';
import projects from './projects.js';
import tasks from './tasks.js';
import finance from './finance.js';
import settings from './settings.js';
import ai from './ai.js';
import dues from './dues.js';

/** REST API mounted at /api. Everything here needs a session cookie or the bearer token. */
const api = Router();
api.use(requireAuth);
api.use(overview, projects, tasks, dues, settings, ai);
api.use('/finance', finance);
api.use((_req, res) => res.status(404).json({ error: 'Not found' }));

export default api;
