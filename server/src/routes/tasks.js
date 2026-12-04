import { Router } from 'express';
import * as P from '../services/projects.js';
import { id } from './params.js';

const router = Router();

// tasks
router.get('/tasks', (req, res) => res.json(P.listTasks({ ...req.query, open: req.query.open === '1', overdue: req.query.overdue === '1' })));
router.get('/tasks/:id', (req, res) => res.json(P.getTask(id(req))));
router.patch('/tasks/:id', (req, res) => res.json(P.updateTask(id(req), req.body)));
router.delete('/tasks/:id', (req, res) => res.json(P.deleteTask(id(req))));
router.post('/tasks/:id/move', (req, res) => res.json(P.moveTask(id(req), req.body ?? {})));
router.post('/tasks/:id/checklist', (req, res) => res.status(201).json(P.addChecklistItem(id(req), req.body?.text)));
router.post('/tasks/:id/notes', (req, res) => res.status(201).json(P.addNote(id(req), req.body?.body, 'dave')));
router.patch('/checklist/:id', (req, res) => res.json(P.updateChecklistItem(id(req), req.body)));
router.delete('/checklist/:id', (req, res) => res.json(P.deleteChecklistItem(id(req))));
router.delete('/notes/:id', (req, res) => res.json(P.deleteNote(id(req))));

export default router;
