import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-test-'));
const P = await import('../src/services/projects.js');
const S = await import('../src/services/statuses.js');

const keys = (id) => S.listStatuses(id).map((s) => s.key);

test('new projects get To Do / In Progress / Done by default', () => {
  const p = P.createProject({ name: 'Alpha' });
  assert.deepEqual(p.statuses.map((s) => [s.key, s.name, s.category]), [
    ['todo', 'To Do', 'todo'], ['in_progress', 'In Progress', 'active'], ['done', 'Done', 'done'],
  ]);
  const t = P.createTask(p.id, { title: 'x' });
  assert.equal(t.status, 'todo');
  assert.equal(t.status_name, 'To Do');
});

test('custom status is inserted before Done; duplicates rejected; names resolve', () => {
  const p = P.createProject({ name: 'Beta' });
  S.createStatus(p.id, { name: 'In Review', category: 'active' });
  assert.deepEqual(keys(p.id), ['todo', 'in_progress', 'in_review', 'done']);
  assert.throws(() => S.createStatus(p.id, { name: 'in review' }), /already exists/);
  const t = P.createTask(p.id, { title: 'a', status: 'In Review' }); // by display name
  assert.equal(t.status, 'in_review');
  assert.throws(() => P.createTask(p.id, { title: 'b', status: 'nope' }), /Invalid status.*todo/);
  S.createStatus(p.id, { name: 'Shipped', category: 'done' });
  assert.equal(keys(p.id).at(-1), 'shipped');
});

test('completion follows the status category, not a hard-coded "done"', () => {
  const p = P.createProject({ name: 'Gamma' });
  S.createStatus(p.id, { name: 'Shipped', category: 'done' });
  const t = P.createTask(p.id, { title: 'ship it' });
  assert.equal(P.getProject(p.id).done_count, 0);
  const moved = P.updateTask(t.id, { status: 'shipped' });
  assert.ok(moved.completed_at);
  assert.equal(P.getProject(p.id).done_count, 1);
  assert.equal(P.listTasks({ project_id: p.id, open: true }).length, 0);
  assert.equal(P.moveTask(t.id, { status: 'todo', index: 0 }).completed_at, null);
  assert.equal(P.taskOverview().open >= 1, true);
});

test('rename, recategorise and guard rails', () => {
  const p = P.createProject({ name: 'Delta' });
  S.updateStatus(p.id, 'in_progress', { name: 'Doing' });
  assert.equal(S.listStatuses(p.id)[1].name, 'Doing');
  assert.throws(() => S.updateStatus(p.id, 'done', { category: 'active' }), /at least one "Done"/);
  assert.throws(() => S.deleteStatus(p.id, 'done'), /at least one "Done"/);
  // flipping the category re-syncs completed_at for tasks already in that status
  S.createStatus(p.id, { name: 'Parked', category: 'active' });
  const t = P.createTask(p.id, { title: 'p', status: 'parked' });
  assert.equal(t.completed_at, null);
  S.updateStatus(p.id, 'parked', { category: 'done' });
  assert.ok(P.getTask(t.id).completed_at);
});

test('delete moves tasks (default: same category, or chosen target)', () => {
  const p = P.createProject({ name: 'Eps' });
  S.createStatus(p.id, { name: 'QA', category: 'active' });
  const a = P.createTask(p.id, { title: 'a', status: 'qa' });
  const b = P.createTask(p.id, { title: 'b', status: 'qa' });
  const r = S.deleteStatus(p.id, 'qa', 'todo');
  assert.equal(r.moved, 2);
  assert.equal(P.getTask(a.id).status, 'todo');
  assert.equal(P.getTask(b.id).status, 'todo');
  assert.deepEqual(keys(p.id), ['todo', 'in_progress', 'done']);
  const c = P.createTask(p.id, { title: 'c', status: 'in_progress' });
  const r2 = S.deleteStatus(p.id, 'in_progress'); // no target → another status
  assert.equal(r2.moved, 1);
  assert.ok(['todo', 'done'].includes(P.getTask(c.id).status));
});

test('reorder statuses', () => {
  const p = P.createProject({ name: 'Zeta' });
  S.reorderStatuses(p.id, ['done', 'in_progress', 'todo']);
  assert.deepEqual(keys(p.id), ['done', 'in_progress', 'todo']);
  assert.throws(() => S.reorderStatuses(p.id, ['todo']), /every status/);
});

test('moving a task to another project maps its status by category', () => {
  const a = P.createProject({ name: 'Src' });
  const b = P.createProject({ name: 'Dst' });
  S.createStatus(a.id, { name: 'QA', category: 'active' });
  S.deleteStatus(b.id, 'in_progress');
  S.createStatus(b.id, { name: 'Building', category: 'active' });
  const t = P.createTask(a.id, { title: 'mv', status: 'qa' });
  const moved = P.updateTask(t.id, { project_id: b.id });
  assert.equal(moved.status, 'building');
  const d = P.createTask(a.id, { title: 'fin', status: 'done' });
  assert.equal(P.updateTask(d.id, { project_id: b.id }).status, 'done');
});

test('migrates a legacy DB: drops the status CHECK, keeps data, adds Backlog/Review only where used', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-legacy-'));
  const db = new DatabaseSync(path.join(dir, 'grove.db'));
  db.exec(`
    CREATE TABLE projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', emoji TEXT NOT NULL DEFAULT '📁', color TEXT NOT NULL DEFAULT '#6366f1',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed','archived')), created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE tasks (id INTEGER PRIMARY KEY AUTOINCREMENT, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('backlog','todo','in_progress','review','done')), priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
      due_date TEXT, labels TEXT NOT NULL DEFAULT '[]', position REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')), completed_at TEXT);
    CREATE TABLE checklist_items (id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE, text TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0, position REAL NOT NULL DEFAULT 0);
    INSERT INTO projects (name) VALUES ('Old1'), ('Old2');
    INSERT INTO tasks (project_id, title, status) VALUES (1,'a','todo'), (1,'b','review'), (1,'c','done'), (2,'d','backlog');
    INSERT INTO checklist_items (task_id, text) VALUES (2, 'step');
  `);
  db.close();
  const script = `
    const P = await import('${pathToFileURL(path.resolve('src/services/projects.js')).href}');
    const { db } = await import('${pathToFileURL(path.resolve('src/db/index.js')).href}');
    const out = {
      p1: P.getProject(1).statuses.map((s) => s.key), p2: P.getProject(2).statuses.map((s) => s.key),
      tasks: P.listTasks({}).map((t) => [t.title, t.status, t.status_name]),
      check: db.prepare('SELECT COUNT(*) c FROM checklist_items').get().c,
      fk: db.prepare('PRAGMA foreign_key_check').all().length,
      sql: db.prepare("SELECT sql FROM sqlite_master WHERE name='tasks'").get().sql.includes("'backlog'"),
    };
    P.createTask(1, { title: 'custom', status: 'todo' });
    console.log(JSON.stringify(out));`;
  const out = JSON.parse(execFileSync('node', ['--no-warnings', '--input-type=module', '-e', script], { env: { ...process.env, DATA_DIR: dir }, encoding: 'utf8' }).trim());
  assert.deepEqual(out.p1, ['todo', 'review', 'in_progress', 'done'].sort((x, y) => ['todo', 'in_progress', 'review', 'done'].indexOf(x) - ['todo', 'in_progress', 'review', 'done'].indexOf(y)));
  assert.deepEqual(out.p2, ['backlog', 'todo', 'in_progress', 'done']);
  assert.equal(out.tasks.length, 4);
  assert.deepEqual(out.tasks.find((t) => t[0] === 'b'), ['b', 'review', 'Review']);
  assert.equal(out.check, 1);
  assert.equal(out.fk, 0);
  assert.equal(out.sql, false, 'CHECK constraint removed');
  assert.ok(fs.existsSync(path.join(dir, 'grove.db.pre-statuses.bak')), 'pre-migration snapshot written');
});
