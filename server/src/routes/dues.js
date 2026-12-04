import { Router } from 'express';
import * as D from '../services/dues.js';
import * as N from '../services/notifications.js';
import { id } from './params.js';

const router = Router();

// notifications
router.get('/notifications', (_req, res) => res.json(N.listNotifications()));
router.post('/notifications/read', (req, res) => res.json(N.markRead(req.body)));
router.get('/agenda', (_req, res) => res.json(N.agenda()));

// scheduled payments, collections and reminders
router.get('/dues', (req, res) => res.json(D.listDues({ status: req.query.status, kind: req.query.kind, limit: req.query.limit })));
router.post('/dues', (req, res) => res.status(201).json(D.createDue(req.body)));
router.get('/dues/:id', (req, res) => res.json(D.getDue(id(req))));
router.patch('/dues/:id', (req, res) => res.json(D.updateDue(id(req), req.body)));
router.delete('/dues/:id', (req, res) => res.json(D.deleteDue(id(req))));
router.post('/dues/:id/settle', (req, res) => res.json(D.settleDue(id(req), req.body, 'ui')));
router.post('/dues/:id/reopen', (req, res) => res.json(D.reopenDue(id(req))));

export default router;
