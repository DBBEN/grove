import { Router } from 'express';
import { CURRENCY, TZ } from '../config/env.js';
import { today } from '../utils/date.js';
import * as P from '../services/projects.js';
import * as F from '../services/finance.js';
import * as AI from '../services/ai.js';

const router = Router();

router.get('/config', (_req, res) => res.json({ currency: CURRENCY, timezone: TZ, today: today(), ai: AI.aiStatus() }));

router.get('/overview', (_req, res) =>
  res.json({
    today: today(),
    tasks: P.taskOverview(),
    projects: P.listProjects(),
    finance: F.financeSummary(),
    trend: F.monthlyTrend(6),
  }),
);

export default router;
