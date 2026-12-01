import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import { db, HttpError, bad, today, CURRENCY, TZ } from './db.js';
import { requireAuth, requireToken, login, logout, isAuthed } from './auth.js';
import * as P from './projects.js';
import * as S from './statuses.js';
import * as F from './finance.js';
import * as AI from './ai.js';
import { publicSettings, updateSettings } from './settings.js';
import { buildMcpServer } from './mcp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = process.env.PUBLIC_DIR || path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 8088;

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', false);

app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  });
  next();
});
app.use(express.json({ limit: '1mb' }));

app.get('/healthz', (_req, res) => {
  db.prepare('SELECT 1').get();
  res.json({ ok: true });
});

// ---- auth -------------------------------------------------------------------
app.post('/api/auth/login', login);
app.post('/api/auth/logout', logout);
app.get('/api/auth/me', (req, res) => res.json({ authenticated: isAuthed(req) }));

// ---- MCP (streamable HTTP, stateless, bearer token) ---------------------------
app.post('/mcp', requireToken, async (req, res) => {
  const server = buildMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on('close', () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error('[mcp]', e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal server error' }, id: null });
  }
});
const noSse = (_req, res) =>
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed (stateless server)' }, id: null });
app.get('/mcp', requireToken, noSse);
app.delete('/mcp', requireToken, noSse);

// ---- REST API ---------------------------------------------------------------
const api = express.Router();
api.use(requireAuth);

const id = (req, name = 'id') => {
  const n = Number(req.params[name]);
  if (!Number.isInteger(n) || n <= 0) throw bad('Invalid id');
  return n;
};

api.get('/config', (_req, res) => res.json({ currency: CURRENCY, timezone: TZ, today: today(), ai: AI.aiStatus() }));

api.get('/overview', (_req, res) =>
  res.json({
    today: today(),
    tasks: P.taskOverview(),
    projects: P.listProjects(),
    finance: F.financeSummary(),
    trend: F.monthlyTrend(6),
  }),
);

// projects
api.get('/projects', (req, res) => res.json(P.listProjects({ status: req.query.status })));
api.post('/projects', (req, res) => res.status(201).json(P.createProject(req.body)));
api.get('/projects/:id', (req, res) => res.json(P.getProject(id(req))));
api.patch('/projects/:id', (req, res) => res.json(P.updateProject(id(req), req.body)));
api.delete('/projects/:id', (req, res) => res.json(P.deleteProject(id(req))));
api.get('/projects/:id/statuses', (req, res) => { P.getProjectRow(id(req)); res.json(S.listStatuses(id(req))); });
api.post('/projects/:id/statuses', (req, res) => { P.getProjectRow(id(req)); res.status(201).json(S.createStatus(id(req), req.body)); });
api.put('/projects/:id/statuses/order', (req, res) => { P.getProjectRow(id(req)); res.json(S.reorderStatuses(id(req), req.body?.keys)); });
api.patch('/projects/:id/statuses/:key', (req, res) => { P.getProjectRow(id(req)); res.json(S.updateStatus(id(req), req.params.key, req.body)); });
api.delete('/projects/:id/statuses/:key', (req, res) => { P.getProjectRow(id(req)); res.json(S.deleteStatus(id(req), req.params.key, req.query.move_to)); });
api.post('/projects/:id/tasks', (req, res) => res.status(201).json(P.createTask(id(req), req.body)));

// tasks
api.get('/tasks', (req, res) => res.json(P.listTasks({ ...req.query, open: req.query.open === '1', overdue: req.query.overdue === '1' })));
api.get('/tasks/:id', (req, res) => res.json(P.getTask(id(req))));
api.patch('/tasks/:id', (req, res) => res.json(P.updateTask(id(req), req.body)));
api.delete('/tasks/:id', (req, res) => res.json(P.deleteTask(id(req))));
api.post('/tasks/:id/move', (req, res) => res.json(P.moveTask(id(req), req.body ?? {})));
api.post('/tasks/:id/checklist', (req, res) => res.status(201).json(P.addChecklistItem(id(req), req.body?.text)));
api.post('/tasks/:id/notes', (req, res) => res.status(201).json(P.addNote(id(req), req.body?.body, 'dave')));
api.patch('/checklist/:id', (req, res) => res.json(P.updateChecklistItem(id(req), req.body)));
api.delete('/checklist/:id', (req, res) => res.json(P.deleteChecklistItem(id(req))));
api.delete('/notes/:id', (req, res) => res.json(P.deleteNote(id(req))));

// finance
const fin = express.Router();
fin.get('/summary', (req, res) => res.json(F.financeSummary(req.query.month)));
fin.get('/accounts', (req, res) => res.json(F.listAccounts({ includeArchived: req.query.all === '1', type: req.query.type })));
fin.post('/accounts', (req, res) => res.status(201).json(F.createAccount(req.body)));
fin.patch('/accounts/:id', (req, res) => res.json(F.updateAccount(id(req), req.body)));
fin.get('/entries', (req, res) => res.json(F.listEntries({ ...req.query, include_voided: req.query.include_voided === '1' })));
fin.post('/entries', (req, res) => res.status(201).json(F.postEntry(req.body, 'ui')));
fin.get('/entries/:id', (req, res) => res.json(F.getEntry(id(req))));
fin.patch('/entries/:id', (req, res) => res.json(F.updateEntry(id(req), req.body)));
fin.post('/entries/:id/void', (req, res) => res.json(F.voidEntry(id(req), req.body?.voided !== false)));
fin.delete('/entries/:id', (req, res) => res.json(F.deleteEntry(id(req))));
fin.get('/ledger/:id', (req, res) => res.json(F.ledger(id(req), { from: req.query.from, to: req.query.to })));
fin.get('/reports/trial-balance', (req, res) => res.json(F.trialBalance({ asOf: req.query.as_of })));
fin.get('/reports/income-statement', (req, res) => {
  const r = F.monthRange();
  res.json(F.incomeStatement({ from: req.query.from ?? r.from, to: req.query.to ?? r.to }));
});
fin.get('/reports/balance-sheet', (req, res) => res.json(F.balanceSheet({ asOf: req.query.as_of })));
fin.get('/reports/spending', (req, res) => {
  const r = F.monthRange();
  res.json(F.spendingByCategory({ from: req.query.from ?? r.from, to: req.query.to ?? r.to }));
});
fin.get('/reports/trend', (req, res) => res.json(F.monthlyTrend(req.query.months)));
fin.get('/budgets', (req, res) => res.json(F.budgetStatus(req.query.month)));
fin.put('/budgets/:id', (req, res) => res.json(F.setBudget(id(req), req.body?.amount)));
api.use('/finance', fin);

// AI
// Settings
api.get('/settings', (_req, res) => res.json(publicSettings()));
api.put('/settings', (req, res) => res.json(updateSettings(req.body)));
api.post('/settings/ai/test', async (_req, res) => res.json(await AI.testConnection()));

api.get('/ai/status', (_req, res) => res.json(AI.aiStatus()));
api.post('/ai/suggest-project', async (req, res) => res.json(await AI.suggestProject(req.body?.goal)));
api.post('/projects/:id/ai/suggest-tasks', async (req, res) => res.json(await AI.suggestTasks(id(req), req.body?.instruction)));
api.post('/ai/parse-transaction', async (req, res) => res.json(await AI.parseTransaction(req.body?.text)));

api.use((_req, res) => res.status(404).json({ error: 'Not found' }));
app.use('/api', api);

// ---- static SPA ---------------------------------------------------------------
if (fs.existsSync(PUBLIC)) {
  app.use('/assets', express.static(path.join(PUBLIC, 'assets'), { maxAge: '1y', immutable: true }));
  app.use(express.static(PUBLIC, { maxAge: 0, index: false }));
  app.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api') || req.path.startsWith('/mcp')) return next();
    res.set('Cache-Control', 'no-cache');
    res.sendFile(path.join(PUBLIC, 'index.html'));
  });
}

// ---- errors -------------------------------------------------------------------
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
  if (/constraint/i.test(err?.message ?? '')) return res.status(400).json({ error: err.message });
  console.error('[error]', err);
  res.status(500).json({ error: 'Internal server error' });
});

const server = app.listen(PORT, '0.0.0.0', () => console.log(`Grove listening on :${PORT} (tz ${TZ}, ${CURRENCY})`));
const stop = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
