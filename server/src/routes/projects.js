import { Router } from 'express';
import * as P from '../services/projects.js';
import * as S from '../services/statuses.js';
import { id } from './params.js';

const router = Router();

// projects
router.get('/projects', (req, res) => res.json(P.listProjects({ status: req.query.status })));
router.post('/projects', (req, res) => res.status(201).json(P.createProject(req.body)));
router.get('/projects/:id', (req, res) => res.json(P.getProject(id(req))));
router.patch('/projects/:id', (req, res) => res.json(P.updateProject(id(req), req.body)));
router.delete('/projects/:id', (req, res) => res.json(P.deleteProject(id(req))));
router.get('/projects/:id/statuses', (req, res) => { P.getProjectRow(id(req)); res.json(S.listStatuses(id(req))); });
router.post('/projects/:id/statuses', (req, res) => { P.getProjectRow(id(req)); res.status(201).json(S.createStatus(id(req), req.body)); });
router.put('/projects/:id/statuses/order', (req, res) => { P.getProjectRow(id(req)); res.json(S.reorderStatuses(id(req), req.body?.keys)); });
router.patch('/projects/:id/statuses/:key', (req, res) => { P.getProjectRow(id(req)); res.json(S.updateStatus(id(req), req.params.key, req.body)); });
router.delete('/projects/:id/statuses/:key', (req, res) => { P.getProjectRow(id(req)); res.json(S.deleteStatus(id(req), req.params.key, req.query.move_to)); });
router.post('/projects/:id/tasks', (req, res) => res.status(201).json(P.createTask(id(req), req.body)));

export default router;
