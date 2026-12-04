// Scheduled money and dates: payments to make, collections to receive, and plain reminders.
// A repeating item is a chain of rows: settling one closes it and creates the next occurrence.
import { db, tx } from '../db/index.js';
import { bad, notFound } from '../utils/errors.js';
import { addDays, addMonths, isCalendarDate, today } from '../utils/date.js';
import { toMinor, fromMinor } from '../utils/money.js';
import { postEntry, resolveAccount, voidEntry } from './finance.js';
import { getProjectRow } from './projects.js';

export const DUE_KINDS = ['payment', 'collection', 'reminder'];
export const REPEATS = ['none', 'weekly', 'monthly', 'yearly'];
// Which account types may be the "what is it for" side of each kind.
const CATEGORY_TYPES = { payment: ['expense', 'liability', 'asset'], collection: ['income', 'asset', 'liability'] };

const clip = (s, max) => String(s ?? '').trim().slice(0, max);

const SELECT = `
  SELECT d.*, p.name AS project_name, p.emoji AS project_emoji,
    c.name AS category_name, c.type AS category_type, a.name AS account_name
  FROM dues d
  LEFT JOIN projects p ON p.id = d.project_id
  LEFT JOIN accounts c ON c.id = d.category_id
  LEFT JOIN accounts a ON a.id = d.account_id`;

const out = ({ anchor_day: _anchor, amount, settled_amount, ...d }) => ({
  ...d,
  amount: amount == null ? null : fromMinor(amount),
  settled_amount: settled_amount == null ? null : fromMinor(settled_amount),
});

export function getDue(id) {
  const d = db.prepare(`${SELECT} WHERE d.id = ?`).get(id);
  if (!d) throw notFound('Scheduled item');
  return out(d);
}

const row = (id) => {
  const d = db.prepare('SELECT * FROM dues WHERE id = ?').get(id);
  if (!d) throw notFound('Scheduled item');
  return d;
};

/** status: open (default) | done | cancelled | closed (done + cancelled) | all */
export function listDues({ status = 'open', kind, due_before, limit } = {}) {
  const where = [];
  const args = [];
  if (status === 'closed') where.push(`d.status != 'open'`);
  else if (status !== 'all') { where.push('d.status = ?'); args.push(status); }
  if (kind) { where.push('d.kind = ?'); args.push(kind); }
  if (due_before) { where.push('d.due_date <= ?'); args.push(due_before); }
  const n = Math.min(Number(limit) || 200, 500);
  const order = status === 'open' ? 'd.due_date, d.id' : 'd.due_date DESC, d.id DESC';
  return db.prepare(`${SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order} LIMIT ${n}`).all(...args).map(out);
}

/** Validate input merged over the current row → column values. */
function prepare(input, cur) {
  const pick = (k, fallback) => (input[k] !== undefined ? input[k] : fallback);
  const kind = pick('kind', cur?.kind ?? 'payment');
  if (!DUE_KINDS.includes(kind)) throw bad(`kind must be one of ${DUE_KINDS.join(', ')}`);
  const title = clip(pick('title', cur?.title), 200);
  if (!title) throw bad('Title is required');
  const due_date = pick('due_date', cur?.due_date);
  if (!isCalendarDate(due_date)) throw bad('due_date must be a real date (YYYY-MM-DD)');
  const recurrence = pick('recurrence', cur?.recurrence ?? 'none') || 'none';
  if (!REPEATS.includes(recurrence)) throw bad(`recurrence must be one of ${REPEATS.join(', ')}`);

  let amount = cur?.amount ?? null;
  if (input.amount !== undefined) {
    amount = input.amount === null || input.amount === '' ? null : toMinor(input.amount);
    if (amount !== null && !(amount > 0)) throw bad('Amount must be greater than zero (leave it empty if unknown)');
  }

  let remind = cur?.remind_days ?? null;
  if (input.remind_days !== undefined) {
    remind = input.remind_days === null || input.remind_days === '' ? null : Number(input.remind_days);
    if (remind !== null && !(Number.isInteger(remind) && remind >= 0 && remind <= 365)) throw bad('remind_days must be between 0 and 365');
  }

  const money = kind !== 'reminder';
  const account = (key, ref, types) => {
    if (!money) return null;
    if (ref === undefined) return cur?.[key] ?? null;
    return ref === null || ref === '' ? null : resolveAccount(ref, { types }).id;
  };
  const category_id = account('category_id', input.category, CATEGORY_TYPES[kind]);
  const account_id = account('account_id', input.account, ['asset', 'liability']);
  // A category kept from before must still suit the (possibly changed) kind.
  if (category_id) resolveAccount(category_id, { types: CATEGORY_TYPES[kind], allowArchived: true });
  if (category_id && category_id === account_id) throw bad('Category and account must differ');

  const projectRef = pick('project_id', cur?.project_id);
  const project_id = projectRef ? Number(projectRef) : null;
  if (project_id) getProjectRow(project_id);

  // Remember the intended day of month so Jan 31 → Feb 28 → Mar 31 does not drift.
  const anchor_day = cur && due_date === cur.due_date ? cur.anchor_day : Number(due_date.slice(8));

  return {
    kind, title, party: clip(pick('party', cur?.party), 120), amount: money ? amount : null, due_date, recurrence, anchor_day,
    remind_days: remind, category_id, account_id, project_id, notes: clip(pick('notes', cur?.notes), 2000),
  };
}

function insert(v) {
  const cols = Object.keys(v);
  const r = db.prepare(`INSERT INTO dues (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`).run(...cols.map((c) => v[c]));
  return Number(r.lastInsertRowid);
}

export function createDue(input = {}) {
  return getDue(insert(prepare(input)));
}

export function updateDue(id, patch = {}) {
  const cur = row(id);
  if (cur.status === 'done') throw bad('This item is already settled. Undo it before editing.');
  const v = prepare(patch, cur);
  const status = patch.status ?? cur.status;
  if (!['open', 'cancelled'].includes(status)) throw bad('status must be open or cancelled (use settle to mark it done)');
  const cols = Object.keys(v);
  db.prepare(`UPDATE dues SET ${cols.map((c) => `${c} = ?`).join(', ')}, status = ?, updated_at = datetime('now') WHERE id = ?`)
    .run(...cols.map((c) => v[c]), status, id);
  return getDue(id);
}

/** Removes the schedule item only; any ledger entry it posted stays in the books. */
export function deleteDue(id) {
  row(id);
  db.prepare('DELETE FROM dues WHERE id = ?').run(id);
  return { ok: true };
}

export function nextDate(date, recurrence, anchorDay) {
  if (recurrence === 'weekly') return addDays(date, 7);
  if (recurrence === 'monthly') return addMonths(date, 1, anchorDay);
  if (recurrence === 'yearly') return addMonths(date, 12, anchorDay);
  return null;
}

function ledgerRequest(d, { amount, date, category, account }) {
  const types = CATEGORY_TYPES[d.kind];
  const cat = resolveAccount(category || d.category_id || (d.kind === 'payment' ? '5900' : '4900'), { types });
  const acc = resolveAccount(account || d.account_id || '1000', { types: ['asset', 'liability'] });
  const base = { amount, date, description: d.title, payee: d.party, project_id: d.project_id };
  if (d.kind === 'payment') {
    return cat.type === 'expense'
      ? { ...base, type: 'expense', category: cat.id, account: acc.id }
      : { ...base, type: 'transfer', account: acc.id, to_account: cat.id }; // e.g. paying a credit card or loan
  }
  return cat.type === 'income'
    ? { ...base, type: 'income', category: cat.id, account: acc.id }
    : { ...base, type: 'transfer', account: cat.id, to_account: acc.id }; // e.g. collecting a receivable
}

/**
 * Mark an item paid / received / done. With `record`, also post the matching ledger entry.
 * Repeating items get their next occurrence created.
 */
export function settleDue(id, input = {}, source = 'ui') {
  return tx(() => {
    const d = row(id);
    if (d.status !== 'open') throw bad(`This item is already ${d.status}`);
    const date = input.date || today();
    if (!isCalendarDate(date)) throw bad('date must be YYYY-MM-DD');
    const given = input.amount !== undefined && input.amount !== null && input.amount !== '';
    const paid = d.kind === 'reminder' ? null : given ? toMinor(input.amount) : d.amount;
    if (paid !== null && !(paid > 0)) throw bad('Amount must be greater than zero');

    let entryId = null;
    if (input.record) {
      if (d.kind === 'reminder') throw bad('A reminder has no money to record');
      if (paid === null) throw bad('Enter the amount to record it in the ledger');
      entryId = postEntry(ledgerRequest(d, { amount: fromMinor(paid), date, category: input.category, account: input.account }), source).id;
    }

    let nextId = null;
    const next = nextDate(d.due_date, d.recurrence, d.anchor_day);
    if (next) {
      const { kind, title, party, amount, recurrence, anchor_day, remind_days, category_id, account_id, project_id, notes } = d;
      nextId = insert({ kind, title, party, amount, due_date: next, recurrence, anchor_day, remind_days, category_id, account_id, project_id, notes });
    }
    db.prepare(`UPDATE dues SET status = 'done', settled_on = ?, settled_amount = ?, entry_id = ?, next_id = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(date, paid, entryId, nextId, id);
    return { ...getDue(id), next: nextId ? getDue(nextId) : null };
  });
}

/** Undo a settlement (voiding the ledger entry it posted and removing the follow-up occurrence), or restore a cancelled item. */
export function reopenDue(id) {
  return tx(() => {
    const d = row(id);
    if (d.status === 'open') throw bad('This item is already open');
    if (d.next_id) {
      if (row(d.next_id).status === 'done') throw bad('A later occurrence is already settled. Undo that one first.');
      db.prepare('DELETE FROM dues WHERE id = ?').run(d.next_id);
    }
    if (d.entry_id) voidEntry(d.entry_id, true);
    db.prepare(`UPDATE dues SET status = 'open', settled_on = NULL, settled_amount = NULL, entry_id = NULL, next_id = NULL, updated_at = datetime('now') WHERE id = ?`).run(id);
    return getDue(id);
  });
}
