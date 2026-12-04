import fs from 'node:fs';
import path from 'node:path';
import { db, tx } from '../db/index.js';
import { bad, notFound } from '../utils/errors.js';

// Task statuses are per project. Every project starts with To Do / In Progress / Done and can add more.
// `category` tells the app what a status *means* (not started / underway / finished) regardless of its name.
export const CATEGORIES = ['todo', 'active', 'done'];
export const DEFAULT_STATUSES = [
  { key: 'todo', name: 'To Do', category: 'todo' },
  { key: 'in_progress', name: 'In Progress', category: 'active' },
  { key: 'done', name: 'Done', category: 'done' },
];
const LEGACY = { backlog: { name: 'Backlog', category: 'todo', position: 0.5 }, review: { name: 'Review', category: 'active', position: 2.5 } };

/** SQL predicate: is task `t` in a status of the "done" category? */
export const DONE_SQL = `EXISTS (SELECT 1 FROM statuses s WHERE s.project_id = t.project_id AND s.key = t.status AND s.category = 'done')`;
export const CATEGORY_SQL = (c) => `EXISTS (SELECT 1 FROM statuses s WHERE s.project_id = t.project_id AND s.key = t.status AND s.category = '${c}')`;

const slug = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'status';

// ---- one-time migration from the old fixed 5-status workflow ----------------------------------------------
function migrate() {
  const sql = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='tasks'`).get()?.sql ?? '';
  if (/status[^,]*CHECK\s*\(\s*status\s+IN/i.test(sql)) {
    // The old schema hard-coded the allowed statuses. Snapshot the DB, then rebuild `tasks` without that CHECK.
    const dir = path.dirname(db.prepare('PRAGMA database_list').all().find((r) => r.name === 'main').file);
    const snap = path.join(dir, 'grove.db.pre-statuses.bak');
    if (!fs.existsSync(snap)) db.exec(`VACUUM INTO '${snap.replace(/'/g, "''")}'`);
    db.exec('PRAGMA foreign_keys = OFF');
    try {
      db.exec('BEGIN');
      db.exec(`
        CREATE TABLE tasks_new (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'todo',
          priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
          due_date TEXT,
          labels TEXT NOT NULL DEFAULT '[]',
          position REAL NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          completed_at TEXT
        );
        INSERT INTO tasks_new SELECT id, project_id, title, description, status, priority, due_date, labels, position, created_at, updated_at, completed_at FROM tasks;
        DROP TABLE tasks;
        ALTER TABLE tasks_new RENAME TO tasks;
        CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id, status, position);
        CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);
      `);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    } finally {
      db.exec('PRAGMA foreign_keys = ON');
    }
  }
  // Seed statuses for projects that have none; keep legacy Backlog/Review only where tasks actually use them.
  for (const { id } of db.prepare('SELECT id FROM projects p WHERE NOT EXISTS (SELECT 1 FROM statuses s WHERE s.project_id = p.id)').all()) {
    seedStatuses(id);
    for (const [key, meta] of Object.entries(LEGACY)) {
      if (db.prepare('SELECT 1 FROM tasks WHERE project_id = ? AND status = ?').get(id, key)) {
        db.prepare('INSERT INTO statuses (project_id, key, name, category, position) VALUES (?, ?, ?, ?, ?)').run(id, key, meta.name, meta.category, meta.position);
      }
    }
  }
}

export function seedStatuses(projectId) {
  DEFAULT_STATUSES.forEach((s, i) =>
    db.prepare('INSERT OR IGNORE INTO statuses (project_id, key, name, category, position) VALUES (?, ?, ?, ?, ?)').run(projectId, s.key, s.name, s.category, i + 1));
}

// ---- reads ---------------------------------------------------------------------------------------------------
export const listStatuses = (projectId) =>
  db.prepare(`SELECT s.key, s.name, s.category, s.position,
      (SELECT COUNT(*) FROM tasks t WHERE t.project_id = s.project_id AND t.status = s.key) AS task_count
    FROM statuses s WHERE s.project_id = ? ORDER BY s.position, s.id`).all(projectId);

export function getStatus(projectId, key) {
  const s = db.prepare('SELECT * FROM statuses WHERE project_id = ? AND key = ?').get(projectId, key);
  if (!s) throw notFound('Status');
  return s;
}

/** First status of a category in a project (falls back to the first status overall). */
export function firstStatus(projectId, category = 'todo') {
  return (
    db.prepare('SELECT * FROM statuses WHERE project_id = ? AND category = ? ORDER BY position, id LIMIT 1').get(projectId, category) ??
    db.prepare('SELECT * FROM statuses WHERE project_id = ? ORDER BY position, id LIMIT 1').get(projectId)
  );
}

/** Resolve user/AI/MCP input (a key, a display name, or nothing) to a status row of this project. */
export function resolveStatus(projectId, input) {
  if (input == null || input === '') return firstStatus(projectId, 'todo');
  const v = String(input).trim();
  const all = db.prepare('SELECT * FROM statuses WHERE project_id = ?').all(projectId);
  const hit = all.find((s) => s.key === v) ?? all.find((s) => s.key === slug(v)) ?? all.find((s) => s.name.toLowerCase() === v.toLowerCase());
  if (!hit) throw bad(`Invalid status: ${v}. This project's statuses: ${all.sort((a, b) => a.position - b.position).map((s) => `${s.key} (${s.name})`).join(', ')}`);
  return hit;
}

// ---- writes --------------------------------------------------------------------------------------------------
const cleanName = (n) => {
  const v = String(n ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!v) throw bad('Status name is required');
  return v;
};

export function createStatus(projectId, { name, category = 'active' } = {}) {
  const nm = cleanName(name);
  if (!CATEGORIES.includes(category)) throw bad(`category must be one of: ${CATEGORIES.join(', ')}`);
  return tx(() => {
    const all = db.prepare('SELECT * FROM statuses WHERE project_id = ? ORDER BY position, id').all(projectId);
    if (!all.length) seedStatuses(projectId);
    if (all.some((s) => s.name.toLowerCase() === nm.toLowerCase())) throw bad(`A status named "${nm}" already exists`);
    let key = slug(nm);
    for (let i = 2; all.some((s) => s.key === key); i++) key = `${slug(nm)}_${i}`;
    // New statuses slot in before the first "done" status so Done stays last (unless the new one is itself a done status).
    const firstDone = all.find((s) => s.category === 'done');
    let position;
    if (category !== 'done' && firstDone) {
      const prev = all.filter((s) => s.position < firstDone.position).pop();
      position = prev ? (prev.position + firstDone.position) / 2 : firstDone.position - 1;
    } else {
      position = (all.at(-1)?.position ?? 0) + 1;
    }
    db.prepare('INSERT INTO statuses (project_id, key, name, category, position) VALUES (?, ?, ?, ?, ?)').run(projectId, key, nm, category, position);
    return listStatuses(projectId);
  });
}

/** Keep completed_at consistent with a status's category for every task in it. */
function syncCompletion(projectId, key) {
  const st = getStatus(projectId, key);
  if (st.category === 'done') {
    db.prepare(`UPDATE tasks SET completed_at = ? WHERE project_id = ? AND status = ? AND completed_at IS NULL`).run(new Date().toISOString(), projectId, key);
  } else {
    db.prepare(`UPDATE tasks SET completed_at = NULL WHERE project_id = ? AND status = ?`).run(projectId, key);
  }
}

function assertWorkflow(projectId) {
  const rows = db.prepare('SELECT category FROM statuses WHERE project_id = ?').all(projectId);
  if (!rows.some((r) => r.category === 'done')) throw bad('A project needs at least one "Done" status');
  if (!rows.some((r) => r.category !== 'done')) throw bad('A project needs at least one status that is not "Done"');
}

export function updateStatus(projectId, key, patch = {}) {
  return tx(() => {
    const cur = getStatus(projectId, key);
    const name = patch.name !== undefined ? cleanName(patch.name) : cur.name;
    const category = patch.category ?? cur.category;
    if (!CATEGORIES.includes(category)) throw bad(`category must be one of: ${CATEGORIES.join(', ')}`);
    const dup = db.prepare('SELECT 1 FROM statuses WHERE project_id = ? AND key != ? AND lower(name) = lower(?)').get(projectId, key, name);
    if (dup) throw bad(`A status named "${name}" already exists`);
    db.prepare('UPDATE statuses SET name = ?, category = ? WHERE project_id = ? AND key = ?').run(name, category, projectId, key);
    assertWorkflow(projectId);
    if (category !== cur.category) syncCompletion(projectId, key);
    return listStatuses(projectId);
  });
}

export function reorderStatuses(projectId, keys) {
  const all = db.prepare('SELECT key FROM statuses WHERE project_id = ?').all(projectId).map((s) => s.key);
  if (!Array.isArray(keys) || keys.length !== all.length || !all.every((k) => keys.includes(k))) throw bad('keys must list every status exactly once');
  tx(() => keys.forEach((k, i) => db.prepare('UPDATE statuses SET position = ? WHERE project_id = ? AND key = ?').run(i + 1, projectId, k)));
  return listStatuses(projectId);
}

/** Move all tasks from one status to another (appended at the end of the target column). */
export function moveTasksBetween(projectId, fromKey, toKey) {
  const base = db.prepare('SELECT COALESCE(MAX(position), 0) AS p FROM tasks WHERE project_id = ? AND status = ?').get(projectId, toKey).p;
  const ids = db.prepare('SELECT id FROM tasks WHERE project_id = ? AND status = ? ORDER BY position, id').all(projectId, fromKey);
  ids.forEach(({ id }, i) => db.prepare(`UPDATE tasks SET status = ?, position = ?, updated_at = datetime('now') WHERE id = ?`).run(toKey, base + i + 1, id));
  syncCompletion(projectId, toKey);
  return ids.length;
}

export function deleteStatus(projectId, key, moveTo) {
  return tx(() => {
    const cur = getStatus(projectId, key);
    const others = db.prepare('SELECT * FROM statuses WHERE project_id = ? AND key != ? ORDER BY position, id').all(projectId, key);
    if (!others.length) throw bad('A project needs at least one status');
    const count = db.prepare('SELECT COUNT(*) AS c FROM tasks WHERE project_id = ? AND status = ?').get(projectId, key).c;
    let target = null;
    if (count > 0) {
      target = moveTo ? others.find((s) => s.key === moveTo) : others.find((s) => s.category === cur.category) ?? others[0];
      if (!target) throw bad('Choose a status to move this status\'s tasks to');
    }
    if (target) moveTasksBetween(projectId, key, target.key);
    db.prepare('DELETE FROM statuses WHERE project_id = ? AND key = ?').run(projectId, key);
    assertWorkflow(projectId);
    return { statuses: listStatuses(projectId), moved: count, moved_to: target?.key ?? null };
  });
}

migrate();
