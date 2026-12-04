import { Router } from 'express';
import * as AI from '../services/ai.js';
import { id } from './params.js';

const router = Router();

router.get('/ai/status', (_req, res) => res.json(AI.aiStatus()));
router.post('/ai/suggest-project', async (req, res) => res.json(await AI.suggestProject(req.body?.goal)));
router.post('/projects/:id/ai/suggest-tasks', async (req, res) => res.json(await AI.suggestTasks(id(req), req.body?.instruction)));
router.post('/ai/parse-transaction', async (req, res) => res.json(await AI.parseTransaction(req.body?.text)));

export default router;
