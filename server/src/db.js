import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';

export const TZ = process.env.TZ || 'Asia/Manila';
export const CURRENCY = process.env.CURRENCY || 'PHP';

const DATA_DIR = process.env.DATA_DIR || path.resolve('data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'grove.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS projects (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  emoji       TEXT NOT NULL DEFAULT '📁',
  color       TEXT NOT NULL DEFAULT '#6366f1',
  status      TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','completed','archived')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tasks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'todo',
  priority     TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high','urgent')),
  due_date     TEXT,
  labels       TEXT NOT NULL DEFAULT '[]',
  position     REAL NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id, status, position);

CREATE TABLE IF NOT EXISTS statuses (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key        TEXT NOT NULL,
  name       TEXT NOT NULL,
  category   TEXT NOT NULL DEFAULT 'active' CHECK (category IN ('todo','active','done')),
  position   REAL NOT NULL DEFAULT 0,
  UNIQUE (project_id, key)
);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due_date);

CREATE TABLE IF NOT EXISTS checklist_items (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id  INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  text     TEXT NOT NULL,
  done     INTEGER NOT NULL DEFAULT 0,
  position REAL NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_check_task ON checklist_items(task_id, position);

CREATE TABLE IF NOT EXISTS task_notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  task_id    INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  body       TEXT NOT NULL,
  author     TEXT NOT NULL DEFAULT 'dave',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notes_task ON task_notes(task_id);

CREATE TABLE IF NOT EXISTS accounts (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
  description TEXT NOT NULL DEFAULT '',
  archived    INTEGER NOT NULL DEFAULT 0,
  is_system   INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS journal_entries (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  date        TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  payee       TEXT NOT NULL DEFAULT '',
  reference   TEXT NOT NULL DEFAULT '',
  project_id  INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  voided      INTEGER NOT NULL DEFAULT 0,
  source      TEXT NOT NULL DEFAULT 'ui',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_entries_date ON journal_entries(date);

-- Amounts are integer centavos. Exactly one of debit/credit is non-zero per line.
CREATE TABLE IF NOT EXISTS journal_lines (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  entry_id   INTEGER NOT NULL REFERENCES journal_entries(id) ON DELETE CASCADE,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  debit      INTEGER NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit     INTEGER NOT NULL DEFAULT 0 CHECK (credit >= 0),
  memo       TEXT NOT NULL DEFAULT '',
  CHECK ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
);
CREATE INDEX IF NOT EXISTS idx_lines_entry ON journal_lines(entry_id);
CREATE INDEX IF NOT EXISTS idx_lines_account ON journal_lines(account_id);

CREATE TABLE IF NOT EXISTS budgets (
  account_id INTEGER PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL CHECK (amount >= 0)
);
`);

// ---- seed a sensible chart of accounts on first run -------------------------
const SEED_ACCOUNTS = [
  ['1000', 'Cash on Hand', 'asset'],
  ['1010', 'Bank Account', 'asset'],
  ['1020', 'E-Wallet (GCash/Maya)', 'asset'],
  ['1100', 'Receivables', 'asset'],
  ['2000', 'Credit Card', 'liability'],
  ['2100', 'Loans Payable', 'liability'],
  ['3000', 'Opening Balances', 'equity'],
  ['4000', 'Salary', 'income'],
  ['4100', 'Project / Freelance Income', 'income'],
  ['4900', 'Other Income', 'income'],
  ['5000', 'Food & Dining', 'expense'],
  ['5100', 'Transport', 'expense'],
  ['5200', 'Bills & Utilities', 'expense'],
  ['5300', 'Parts & Electronics', 'expense'],
  ['5400', 'Software & Subscriptions', 'expense'],
  ['5500', 'Tools & Equipment', 'expense'],
  ['5600', 'Health', 'expense'],
  ['5700', 'Entertainment', 'expense'],
  ['5800', 'Housing & Rent', 'expense'],
  ['5900', 'Miscellaneous', 'expense'],
];
const { n } = db.prepare('SELECT COUNT(*) AS n FROM accounts').get();
if (n === 0) {
  const ins = db.prepare('INSERT INTO accounts (code, name, type, is_system) VALUES (?, ?, ?, 1)');
  for (const a of SEED_ACCOUNTS) ins.run(...a);
}

// ---- helpers -----------------------------------------------------------------
/** Run fn inside a transaction; rolls back on throw. Re-entrant safe. */
let depth = 0;
export function tx(fn) {
  if (depth > 0) return fn();
  db.exec('BEGIN IMMEDIATE');
  depth++;
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  } finally {
    depth--;
  }
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const bad = (msg) => new HttpError(400, msg);
export const notFound = (what) => new HttpError(404, `${what} not found`);

export function today() {
  return new Date().toLocaleDateString('en-CA', { timeZone: TZ }); // YYYY-MM-DD
}

export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export const toMinor = (x) => {
  const v = typeof x === 'string' ? Number(x.replace(/,/g, '')) : x;
  if (!Number.isFinite(v)) throw bad(`Invalid amount: ${x}`);
  return Math.round(v * 100);
};
export const fromMinor = (m) => (m ?? 0) / 100;
