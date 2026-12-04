import { Router } from 'express';
import { publicSettings, updateSettings } from '../services/settings.js';
import * as AI from '../services/ai.js';

const router = Router();

// Settings
router.get('/settings', (_req, res) => res.json(publicSettings()));
router.put('/settings', (req, res) => res.json(updateSettings(req.body)));
router.post('/settings/ai/test', async (_req, res) => res.json(await AI.testConnection()));

export default router;
