import { TZ } from '../config/env.js';
import { db, tx } from '../db/index.js';
import { bad, notFound } from '../utils/errors.js';
import { isDate, today } from '../utils/date.js';
import { DONE_SQL, CATEGORY_SQL, firstStatus, getStatus, listStatuses, resolveStatus, seedStatuses } from './statuses.js';

const DONE_T = DONE_SQL; // predicate over alias `t` (tasks)
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const PROJECT_STATUSES = ['active', 'paused', 'completed', 'archived'];

const clip = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : s);

function parseLabels(v) {
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}
function cleanLabels(v) {
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  return [...new Set(arr.map((x) => String(x).trim().toLowerCase().slice(0, 30)).filter(Boolean))].slice(0, 12);
}

function taskRow(r) {
  if (!r) return r;
  return { ...r, labels: parseLabels(r.labels) };
}

// ---- projects ---------------------------------------------------------------
const PROJECT_STATS = `
  SELECT p.*,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id) AS task_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND ${DONE_T}) AS done_count,
    (SELECT COUNT(*) FROM tasks t WHERE t.project_id = p.id AND NOT ${DONE_T}
        AND t.due_date IS NOT NULL AND t.due_date < ?) AS overdue_count
  FROM projects p`;

export function listProjects({ status } = {}) {
  const rows = status
    ? db.prepare(`${PROJECT_STATS} WHERE p.status = ? ORDER BY p.name COLLATE NOCASE`).all(today(), status)
    : db.prepare(`${PROJECT_STATS} WHERE p.status != 'archived' ORDER BY p.name COLLATE NOCASE`).all(today());
  return rows;
}

export function getProjectRow(id) {
  const p = db.prepare(`${PROJECT_STATS} WHERE p.id = ?`).get(today(), id);
  if (!p) throw notFound('Project');
  return p;
}

export function getProject(id) {
  const p = getProjectRow(id);
  const tasks = db
    .prepare(
      `SELECT t.*, ss.name AS status_name, ss.category AS status_category,
        (SELECT COUNT(*) FROM checklist_items c WHERE c.task_id = t.id) AS checklist_total,
        (SELECT COUNT(*) FROM checklist_items c WHERE c.task_id = t.id AND c.done = 1) AS checklist_done,
        (SELECT COUNT(*) FROM task_notes n WHERE n.task_id = t.id) AS note_count
       FROM tasks t LEFT JOIN statuses ss ON ss.project_id = t.project_id AND ss.key = t.status
       WHERE t.project_id = ? ORDER BY t.position, t.id`,
    )
    .all(id)
    .map(taskRow);
  return { ...p, statuses: listStatuses(id), tasks };
}

export function createProject(input = {}) {
  const name = clip(input.name, 120);
  if (!name) throw bad('Project name is required');
  const status = input.status ?? 'active';
  if (!PROJECT_STATUSES.includes(status)) throw bad(`Invalid project status: ${status}`);
  return tx(() => {
    const r = db
      .prepare('INSERT INTO projects (name, description, emoji, color, status) VALUES (?, ?, ?, ?, ?)')
      .run(name, clip(input.description ?? '', 4000), clip(input.emoji || '📁', 8), clip(input.color || '#6366f1', 20), status);
    const id = Number(r.lastInsertRowid);
    seedStatuses(id);
    if (Array.isArray(input.tasks)) for (const t of input.tasks) createTask(id, t);
    return getProject(id);
  });
}

export function updateProject(id, patch = {}) {
  const cur = getProjectRow(id);
  const next = {
    name: patch.name !== undefined ? clip(patch.name, 120) : cur.name,
    description: patch.description !== undefined ? clip(patch.description, 4000) : cur.description,
    emoji: patch.emoji !== undefined ? clip(patch.emoji, 8) || '📁' : cur.emoji,
    color: patch.color !== undefined ? clip(patch.color, 20) : cur.color,
    status: patch.status !== undefined ? patch.status : cur.status,
  };
  if (!next.name) throw bad('Project name is required');
  if (!PROJECT_STATUSES.includes(next.status)) throw bad(`Invalid project status: ${next.status}`);
  db.prepare(
    `UPDATE projects SET name=?, description=?, emoji=?, color=?, status=?, updated_at=datetime('now') WHERE id=?`,
  ).run(next.name, next.description, next.emoji, next.color, next.status, id);
  return getProject(id);
}

export function deleteProject(id) {
  getProjectRow(id);
  db.prepare('DELETE FROM projects WHERE id = ?').run(id);
  return { ok: true };
}

// ---- tasks ------------------------------------------------------------------
function nextPosition(projectId, status) {
  const r = db.prepare('SELECT COALESCE(MAX(position), 0) + 1 AS p FROM tasks WHERE project_id = ? AND status = ?').get(projectId, status);
  return r.p;
}

export function createTask(projectId, input = {}) {
  getProjectRow(projectId);
  const title = clip(input.title, 200);
  if (!title) throw bad('Task title is required');
  const st = resolveStatus(projectId, input.status);
  const status = st.key;
  const priority = input.priority ?? 'medium';
  if (!PRIORITIES.includes(priority)) throw bad(`Invalid priority: ${priority}`);
  const due = input.due_date || null;
  if (due && !isDate(due)) throw bad('due_date must be YYYY-MM-DD');
  return tx(() => {
    const r = db
      .prepare(
        `INSERT INTO tasks (project_id, title, description, status, priority, due_date, labels, position, completed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        projectId,
        title,
        clip(input.description ?? '', 10000),
        status,
        priority,
        due,
        JSON.stringify(cleanLabels(input.labels)),
        nextPosition(projectId, status),
        st.category === 'done' ? new Date().toISOString() : null,
      );
    const id = Number(r.lastInsertRowid);
    if (Array.isArray(input.checklist)) {
      for (const item of input.checklist) addChecklistItem(id, typeof item === 'string' ? item : item?.text, !!item?.done);
    }
    return getTask(id);
  });
}

export function getTask(id) {
  const t = db
    .prepare(
      `SELECT t.*, p.name AS project_name, p.emoji AS project_emoji, p.color AS project_color,
        ss.name AS status_name, ss.category AS status_category
       FROM tasks t JOIN projects p ON p.id = t.project_id
       LEFT JOIN statuses ss ON ss.project_id = t.project_id AND ss.key = t.status
       WHERE t.id = ?`,
    )
    .get(id);
  if (!t) throw notFound('Task');
  const checklist = db.prepare('SELECT * FROM checklist_items WHERE task_id = ? ORDER BY position, id').all(id).map((c) => ({ ...c, done: !!c.done }));
  const notes = db.prepare('SELECT * FROM task_notes WHERE task_id = ? ORDER BY id DESC').all(id);
  return { ...taskRow(t), checklist, notes };
}

export function listTasks(f = {}) {
  const where = [];
  const args = [];
  if (f.project_id) { where.push('t.project_id = ?'); args.push(Number(f.project_id)); }
  if (f.status) {
    const sts = String(f.status).split(',');
    where.push(`t.status IN (${sts.map(() => '?').join(',')})`);
    args.push(...sts);
  }
  if (f.priority) { where.push('t.priority = ?'); args.push(f.priority); }
  if (f.overdue) { where.push(`NOT ${DONE_T} AND t.due_date IS NOT NULL AND t.due_date < ?`); args.push(today()); }
  if (f.due_before) { where.push('t.due_date IS NOT NULL AND t.due_date <= ?'); args.push(f.due_before); }
  if (f.open) where.push(`NOT ${DONE_T}`);
  if (f.q) { where.push('(t.title LIKE ? OR t.description LIKE ?)'); args.push(`%${f.q}%`, `%${f.q}%`); }
  const limit = Math.min(Number(f.limit) || 200, 500);
  const rows = db
    .prepare(
      `SELECT t.*, p.name AS project_name, p.emoji AS project_emoji, p.color AS project_color,
        ss.name AS status_name, ss.category AS status_category,
        (SELECT COUNT(*) FROM checklist_items c WHERE c.task_id = t.id) AS checklist_total,
        (SELECT COUNT(*) FROM checklist_items c WHERE c.task_id = t.id AND c.done = 1) AS checklist_done
       FROM tasks t JOIN projects p ON p.id = t.project_id
       LEFT JOIN statuses ss ON ss.project_id = t.project_id AND ss.key = t.status
       ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
       ORDER BY (t.due_date IS NULL), t.due_date, t.position LIMIT ${limit}`,
    )
    .all(...args);
  return rows.map(taskRow);
}

export function updateTask(id, patch = {}) {
  const cur = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!cur) throw notFound('Task');
  const next = {
    title: patch.title !== undefined ? clip(patch.title, 200) : cur.title,
    description: patch.description !== undefined ? clip(patch.description, 10000) : cur.description,
    status: cur.status,
    priority: patch.priority ?? cur.priority,
    due_date: patch.due_date !== undefined ? patch.due_date || null : cur.due_date,
    labels: patch.labels !== undefined ? JSON.stringify(cleanLabels(patch.labels)) : cur.labels,
    project_id: patch.project_id ?? cur.project_id,
  };
  if (!next.title) throw bad('Task title is required');
  if (!PRIORITIES.includes(next.priority)) throw bad(`Invalid priority: ${next.priority}`);
  if (next.due_date && !isDate(next.due_date)) throw bad('due_date must be YYYY-MM-DD');
  if (next.project_id !== cur.project_id) getProjectRow(next.project_id);
  // Statuses belong to a project. An explicit status is resolved in the destination project; when a task changes
  // project without one, it lands in the destination's first status of the same category.
  let st;
  if (patch.status != null && patch.status !== '') st = resolveStatus(next.project_id, patch.status);
  else if (next.project_id !== cur.project_id) {
    const was = db.prepare('SELECT category FROM statuses WHERE project_id = ? AND key = ?').get(cur.project_id, cur.status);
    st = firstStatus(next.project_id, was?.category ?? 'todo');
  } else st = getStatus(cur.project_id, cur.status);
  next.status = st.key;
  const wasDone = !!db.prepare(`SELECT 1 FROM statuses WHERE project_id = ? AND key = ? AND category = 'done'`).get(cur.project_id, cur.status);
  const moved = next.status !== cur.status || next.project_id !== cur.project_id;
  const completed = st.category === 'done' ? (wasDone && cur.completed_at ? cur.completed_at : new Date().toISOString()) : null;
  db.prepare(
    `UPDATE tasks SET title=?, description=?, status=?, priority=?, due_date=?, labels=?, project_id=?,
       position=?, completed_at=?, updated_at=datetime('now') WHERE id=?`,
  ).run(
    next.title, next.description, next.status, next.priority, next.due_date, next.labels, next.project_id,
    moved ? nextPosition(next.project_id, next.status) : cur.position,
    completed, id,
  );
  return getTask(id);
}

/** Move task to a status column at a given index (drag & drop). */
export function moveTask(id, { status, index }) {
  const cur = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!cur) throw notFound('Task');
  const stRow = resolveStatus(cur.project_id, status ?? cur.status);
  const st = stRow.key;
  const wasDone = !!db.prepare(`SELECT 1 FROM statuses WHERE project_id = ? AND key = ? AND category = 'done'`).get(cur.project_id, cur.status);
  return tx(() => {
    const col = db
      .prepare('SELECT id FROM tasks WHERE project_id = ? AND status = ? AND id != ? ORDER BY position, id')
      .all(cur.project_id, st, id)
      .map((r) => r.id);
    const at = Math.max(0, Math.min(Number.isInteger(index) ? index : col.length, col.length));
    col.splice(at, 0, id);
    const upd = db.prepare('UPDATE tasks SET position = ? WHERE id = ?');
    col.forEach((tid, i) => upd.run(i + 1, tid));
    const completed = stRow.category === 'done' ? (wasDone && cur.completed_at ? cur.completed_at : new Date().toISOString()) : null;
    db.prepare(`UPDATE tasks SET status = ?, completed_at = ?, updated_at = datetime('now') WHERE id = ?`).run(st, completed, id);
    return getTask(id);
  });
}

export function deleteTask(id) {
  const r = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (!r.changes) throw notFound('Task');
  return { ok: true };
}

// ---- checklist & notes -------------------------------------------------------
export function addChecklistItem(taskId, text, done = false) {
  const t = clip(text, 300);
  if (!t) throw bad('Checklist text is required');
  if (!db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(taskId)) throw notFound('Task');
  const pos = db.prepare('SELECT COALESCE(MAX(position),0)+1 AS p FROM checklist_items WHERE task_id = ?').get(taskId).p;
  db.prepare('INSERT INTO checklist_items (task_id, text, done, position) VALUES (?, ?, ?, ?)').run(taskId, t, done ? 1 : 0, pos);
  db.prepare(`UPDATE tasks SET updated_at = datetime('now') WHERE id = ?`).run(taskId);
  return getTask(taskId);
}

export function updateChecklistItem(id, patch = {}) {
  const c = db.prepare('SELECT * FROM checklist_items WHERE id = ?').get(id);
  if (!c) throw notFound('Checklist item');
  const text = patch.text !== undefined ? clip(patch.text, 300) : c.text;
  if (!text) throw bad('Checklist text is required');
  const done = patch.done !== undefined ? (patch.done ? 1 : 0) : c.done;
  db.prepare('UPDATE checklist_items SET text = ?, done = ? WHERE id = ?').run(text, done, id);
  db.prepare(`UPDATE tasks SET updated_at = datetime('now') WHERE id = ?`).run(c.task_id);
  return getTask(c.task_id);
}

export function deleteChecklistItem(id) {
  const c = db.prepare('SELECT * FROM checklist_items WHERE id = ?').get(id);
  if (!c) throw notFound('Checklist item');
  db.prepare('DELETE FROM checklist_items WHERE id = ?').run(id);
  return getTask(c.task_id);
}

export function addNote(taskId, body, author = 'dave') {
  const b = clip(body, 10000);
  if (!b) throw bad('Note body is required');
  if (!db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(taskId)) throw notFound('Task');
  db.prepare('INSERT INTO task_notes (task_id, body, author) VALUES (?, ?, ?)').run(taskId, b, clip(author, 40) || 'dave');
  db.prepare(`UPDATE tasks SET updated_at = datetime('now') WHERE id = ?`).run(taskId);
  return getTask(taskId);
}

export function deleteNote(id) {
  const n = db.prepare('SELECT * FROM task_notes WHERE id = ?').get(id);
  if (!n) throw notFound('Note');
  db.prepare('DELETE FROM task_notes WHERE id = ?').run(id);
  return getTask(n.task_id);
}

// ---- overview ---------------------------------------------------------------
export function taskOverview() {
  const t = today();
  const counts = db
    .prepare(
      `SELECT
        SUM(NOT ${DONE_T}) AS open,
        SUM(${CATEGORY_SQL('active')}) AS in_progress,
        SUM(NOT ${DONE_T} AND t.due_date IS NOT NULL AND t.due_date < ?) AS overdue,
        SUM(${DONE_T} AND t.completed_at >= strftime('%Y-%m-%dT%H:%M:%fZ','now','-7 days')) AS done_week
       FROM tasks t JOIN projects p ON p.id = t.project_id WHERE p.status != 'archived'`,
    )
    .get(t);
  const soon = new Date(Date.now() + 7 * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const upcoming = listTasks({ open: true, due_before: soon, limit: 12 });
  return {
    open: counts.open ?? 0,
    in_progress: counts.in_progress ?? 0,
    overdue: counts.overdue ?? 0,
    done_week: counts.done_week ?? 0,
    upcoming,
  };
}
