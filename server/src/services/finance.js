import { db, tx } from '../db/index.js';
import { bad, notFound } from '../utils/errors.js';
import { isDate, today } from '../utils/date.js';
import { toMinor, fromMinor } from '../utils/money.js';
import { CURRENCY } from '../config/env.js';
import { getProjectRow } from './projects.js';

export const ACCOUNT_TYPES = ['asset', 'liability', 'equity', 'income', 'expense'];
const DEBIT_NORMAL = new Set(['asset', 'expense']);
const natural = (type, debit, credit) => (DEBIT_NORMAL.has(type) ? debit - credit : credit - debit);
const clip = (s, max) => (typeof s === 'string' ? s.trim().slice(0, max) : s);

// ---- accounts ---------------------------------------------------------------
const ACCOUNT_SELECT = `
  SELECT a.*,
    COALESCE(SUM(l.debit), 0) AS debit_total,
    COALESCE(SUM(l.credit), 0) AS credit_total
  FROM accounts a
  LEFT JOIN (
    SELECT jl.* FROM journal_lines jl JOIN journal_entries e ON e.id = jl.entry_id WHERE e.voided = 0
  ) l ON l.account_id = a.id`;

function accountOut(r) {
  const { debit_total, credit_total, ...a } = r;
  return {
    ...a,
    archived: !!a.archived,
    is_system: !!a.is_system,
    balance: fromMinor(natural(a.type, debit_total, credit_total)),
  };
}

export function listAccounts({ includeArchived = false, type } = {}) {
  const where = [];
  const args = [];
  if (!includeArchived) where.push('a.archived = 0');
  if (type) { where.push('a.type = ?'); args.push(type); }
  const rows = db
    .prepare(`${ACCOUNT_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} GROUP BY a.id ORDER BY a.code`)
    .all(...args);
  return rows.map(accountOut);
}

export function getAccount(id) {
  const r = db.prepare(`${ACCOUNT_SELECT} WHERE a.id = ? GROUP BY a.id`).get(id);
  if (!r) throw notFound('Account');
  return accountOut(r);
}

/** Resolve id | code | name (case-insensitive, unique substring allowed) to an account row. */
export function resolveAccount(ref, { types, allowArchived = false } = {}) {
  if (ref === undefined || ref === null || ref === '') throw bad('Account is required');
  let acc;
  if (typeof ref === 'number') acc = db.prepare('SELECT * FROM accounts WHERE id = ?').get(ref);
  else {
    const s = String(ref).trim();
    acc = db.prepare('SELECT * FROM accounts WHERE code = ?').get(s);
    if (!acc && /^\d+$/.test(s)) acc = db.prepare('SELECT * FROM accounts WHERE id = ?').get(Number(s));
    if (!acc) acc = db.prepare('SELECT * FROM accounts WHERE lower(name) = lower(?)').get(s);
    if (!acc) {
      const like = db.prepare('SELECT * FROM accounts WHERE lower(name) LIKE lower(?) AND archived = 0').all(`%${s}%`);
      if (like.length === 1) acc = like[0];
      else if (like.length > 1) throw bad(`Account "${s}" is ambiguous: ${like.map((a) => `${a.code} ${a.name}`).join(', ')}`);
    }
  }
  if (!acc) throw bad(`Unknown account: ${ref}`);
  if (acc.archived && !allowArchived) throw bad(`Account "${acc.name}" is archived`);
  if (types && !types.includes(acc.type)) throw bad(`Account "${acc.name}" is a ${acc.type} account; expected ${types.join(' or ')}`);
  return acc;
}

export function createAccount(input = {}) {
  const name = clip(input.name, 80);
  if (!name) throw bad('Account name is required');
  if (!ACCOUNT_TYPES.includes(input.type)) throw bad(`type must be one of ${ACCOUNT_TYPES.join(', ')}`);
  let code = clip(String(input.code ?? ''), 12);
  if (!code) {
    const base = ACCOUNT_TYPES.indexOf(input.type) + 1;
    const r = db.prepare('SELECT MAX(CAST(code AS INTEGER)) AS m FROM accounts WHERE type = ?').get(input.type);
    code = String(r.m ? r.m + 10 : base * 1000);
    while (db.prepare('SELECT 1 FROM accounts WHERE code = ?').get(code)) code = String(Number(code) + 1);
  }
  if (db.prepare('SELECT 1 FROM accounts WHERE code = ?').get(code)) throw bad(`Account code ${code} already exists`);
  if (db.prepare('SELECT 1 FROM accounts WHERE lower(name) = lower(?)').get(name)) throw bad(`Account "${name}" already exists`);
  const r = db
    .prepare('INSERT INTO accounts (code, name, type, description) VALUES (?, ?, ?, ?)')
    .run(code, name, input.type, clip(input.description ?? '', 300));
  return getAccount(Number(r.lastInsertRowid));
}

export function updateAccount(id, patch = {}) {
  const cur = getAccount(id);
  const name = patch.name !== undefined ? clip(patch.name, 80) : cur.name;
  const code = patch.code !== undefined ? clip(String(patch.code), 12) : cur.code;
  const description = patch.description !== undefined ? clip(patch.description, 300) : cur.description;
  const archived = patch.archived !== undefined ? !!patch.archived : cur.archived;
  if (!name || !code) throw bad('Name and code are required');
  if (code !== cur.code && db.prepare('SELECT 1 FROM accounts WHERE code = ? AND id != ?').get(code, id)) throw bad(`Account code ${code} already exists`);
  if (archived && !cur.archived && Math.abs(cur.balance) > 0.004) throw bad('Cannot archive an account with a non-zero balance');
  db.prepare('UPDATE accounts SET name=?, code=?, description=?, archived=? WHERE id=?').run(name, code, description, archived ? 1 : 0, id);
  return getAccount(id);
}

// ---- journal entries --------------------------------------------------------
function entryOut(e, lines) {
  const ls = lines.map((l) => ({
    id: l.id,
    account_id: l.account_id,
    account_code: l.account_code,
    account_name: l.account_name,
    account_type: l.account_type,
    debit: fromMinor(l.debit),
    credit: fromMinor(l.credit),
    memo: l.memo,
  }));
  const amount = fromMinor(lines.reduce((s, l) => s + l.debit, 0));
  return { ...e, voided: !!e.voided, lines: ls, amount };
}

const ENTRY_SELECT = `SELECT e.*, p.name AS project_name FROM journal_entries e LEFT JOIN projects p ON p.id = e.project_id`;
const LINES_SELECT = `SELECT l.*, a.code AS account_code, a.name AS account_name, a.type AS account_type
  FROM journal_lines l JOIN accounts a ON a.id = l.account_id`;

function attachLines(entries) {
  if (!entries.length) return [];
  const ids = entries.map((e) => e.id);
  const lines = db.prepare(`${LINES_SELECT} WHERE l.entry_id IN (${ids.map(() => '?').join(',')}) ORDER BY l.id`).all(...ids);
  const by = new Map();
  for (const l of lines) (by.get(l.entry_id) ?? by.set(l.entry_id, []).get(l.entry_id)).push(l);
  return entries.map((e) => entryOut(e, by.get(e.id) ?? []));
}

export function getEntry(id) {
  const e = db.prepare(`${ENTRY_SELECT} WHERE e.id = ?`).get(id);
  if (!e) throw notFound('Journal entry');
  return attachLines([e])[0];
}

export function listEntries(f = {}) {
  const where = [];
  const args = [];
  if (!f.include_voided) where.push('e.voided = 0');
  if (f.from) { where.push('e.date >= ?'); args.push(f.from); }
  if (f.to) { where.push('e.date <= ?'); args.push(f.to); }
  if (f.project_id) { where.push('e.project_id = ?'); args.push(Number(f.project_id)); }
  if (f.account) {
    const a = resolveAccount(f.account, { allowArchived: true });
    where.push('EXISTS (SELECT 1 FROM journal_lines x WHERE x.entry_id = e.id AND x.account_id = ?)');
    args.push(a.id);
  }
  if (f.q) {
    where.push(`(e.description LIKE ? OR e.payee LIKE ? OR e.reference LIKE ? OR EXISTS (
      SELECT 1 FROM journal_lines x JOIN accounts ax ON ax.id = x.account_id WHERE x.entry_id = e.id AND (x.memo LIKE ? OR ax.name LIKE ?)))`);
    const q = `%${f.q}%`;
    args.push(q, q, q, q, q);
  }
  const W = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const total = db.prepare(`SELECT COUNT(*) AS n FROM journal_entries e ${W}`).get(...args).n;
  const limit = Math.min(Number(f.limit) || 50, 500);
  const offset = Math.max(Number(f.offset) || 0, 0);
  const rows = db.prepare(`${ENTRY_SELECT} ${W} ORDER BY e.date DESC, e.id DESC LIMIT ${limit} OFFSET ${offset}`).all(...args);
  return { total, entries: attachLines(rows) };
}

/** Normalise + validate lines → [{account_id, debit, credit, memo}] in centavos. */
function prepareLines(lines) {
  if (!Array.isArray(lines) || lines.length < 2) throw bad('A journal entry needs at least two lines');
  const out = lines.map((l, i) => {
    const acc = resolveAccount(l.account ?? l.account_id);
    const debit = l.debit ? toMinor(l.debit) : 0;
    const credit = l.credit ? toMinor(l.credit) : 0;
    if (debit < 0 || credit < 0) throw bad(`Line ${i + 1}: amounts must be positive`);
    if ((debit > 0) === (credit > 0)) throw bad(`Line ${i + 1}: enter either a debit or a credit (not both, not neither)`);
    return { account_id: acc.id, debit, credit, memo: clip(l.memo ?? '', 200) };
  });
  const d = out.reduce((s, l) => s + l.debit, 0);
  const c = out.reduce((s, l) => s + l.credit, 0);
  if (d !== c) throw bad(`Entry is unbalanced: debits ${fromMinor(d).toFixed(2)} ≠ credits ${fromMinor(c).toFixed(2)}`);
  return out;
}

/** Turn a simple expense/income/transfer/opening request into journal lines. */
export function buildQuickLines(q) {
  const amount = toMinor(q.amount);
  if (!(amount > 0)) throw bad('Amount must be greater than zero');
  const a = amount / 100;
  const memo = '';
  switch (q.type) {
    case 'expense': {
      const cat = resolveAccount(q.category ?? '5900', { types: ['expense'] });
      const from = resolveAccount(q.account ?? '1000', { types: ['asset', 'liability'] });
      return [
        { account: cat.id, debit: a, memo },
        { account: from.id, credit: a, memo },
      ];
    }
    case 'income': {
      const cat = resolveAccount(q.category ?? '4900', { types: ['income'] });
      const to = resolveAccount(q.account ?? '1000', { types: ['asset', 'liability'] });
      return [
        { account: to.id, debit: a, memo },
        { account: cat.id, credit: a, memo },
      ];
    }
    case 'transfer': {
      const from = resolveAccount(q.account, { types: ['asset', 'liability'] });
      const to = resolveAccount(q.to_account, { types: ['asset', 'liability'] });
      if (from.id === to.id) throw bad('Transfer accounts must differ');
      return [
        { account: to.id, debit: a, memo },
        { account: from.id, credit: a, memo },
      ];
    }
    case 'opening': {
      const acc = resolveAccount(q.account, { types: ['asset', 'liability'] });
      const eq = resolveAccount('3000');
      return acc.type === 'asset'
        ? [{ account: acc.id, debit: a }, { account: eq.id, credit: a }]
        : [{ account: eq.id, debit: a }, { account: acc.id, credit: a }];
    }
    default:
      throw bad('type must be expense, income, transfer or opening');
  }
}

function insertEntry(input, source) {
  const date = input.date || today();
  if (!isDate(date)) throw bad('date must be YYYY-MM-DD');
  const lines = prepareLines(input.lines ?? buildQuickLines(input));
  const projectId = input.project_id ? Number(input.project_id) : null;
  if (projectId) getProjectRow(projectId);
  return tx(() => {
    const r = db
      .prepare('INSERT INTO journal_entries (date, description, payee, reference, project_id, source) VALUES (?, ?, ?, ?, ?, ?)')
      .run(date, clip(input.description ?? '', 300), clip(input.payee ?? '', 120), clip(input.reference ?? '', 80), projectId, source);
    const id = Number(r.lastInsertRowid);
    const ins = db.prepare('INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo) VALUES (?, ?, ?, ?, ?)');
    for (const l of lines) ins.run(id, l.account_id, l.debit, l.credit, l.memo);
    return getEntry(id);
  });
}

/** Create an entry from either explicit `lines` or a quick `type` request. */
export function postEntry(input = {}, source = 'ui') {
  if (!input.lines && !input.type) throw bad('Provide either lines (journal entry) or type (expense/income/transfer)');
  return insertEntry(input, source);
}

export function updateEntry(id, input = {}) {
  const cur = getEntry(id);
  const merged = {
    date: input.date ?? cur.date,
    description: input.description ?? cur.description,
    payee: input.payee ?? cur.payee,
    reference: input.reference ?? cur.reference,
    project_id: input.project_id !== undefined ? input.project_id : cur.project_id,
    lines: input.lines,
    type: input.type,
    amount: input.amount, category: input.category, account: input.account, to_account: input.to_account,
  };
  const date = merged.date;
  if (!isDate(date)) throw bad('date must be YYYY-MM-DD');
  const lines = merged.lines || merged.type ? prepareLines(merged.lines ?? buildQuickLines(merged)) : null;
  const projectId = merged.project_id ? Number(merged.project_id) : null;
  if (projectId) getProjectRow(projectId);
  return tx(() => {
    db.prepare(
      `UPDATE journal_entries SET date=?, description=?, payee=?, reference=?, project_id=?, updated_at=datetime('now') WHERE id=?`,
    ).run(date, clip(merged.description, 300), clip(merged.payee, 120), clip(merged.reference, 80), projectId, id);
    if (lines) {
      db.prepare('DELETE FROM journal_lines WHERE entry_id = ?').run(id);
      const ins = db.prepare('INSERT INTO journal_lines (entry_id, account_id, debit, credit, memo) VALUES (?, ?, ?, ?, ?)');
      for (const l of lines) ins.run(id, l.account_id, l.debit, l.credit, l.memo);
    }
    return getEntry(id);
  });
}

export function voidEntry(id, voided = true) {
  getEntry(id);
  db.prepare(`UPDATE journal_entries SET voided = ?, updated_at = datetime('now') WHERE id = ?`).run(voided ? 1 : 0, id);
  return getEntry(id);
}

export function deleteEntry(id) {
  const r = db.prepare('DELETE FROM journal_entries WHERE id = ?').run(id);
  if (!r.changes) throw notFound('Journal entry');
  return { ok: true };
}

// ---- ledger & reports -------------------------------------------------------
export function ledger(accountRef, { from, to } = {}) {
  const acc = resolveAccount(accountRef, { allowArchived: true });
  if (from && !isDate(from)) throw bad('from must be YYYY-MM-DD');
  if (to && !isDate(to)) throw bad('to must be YYYY-MM-DD');
  let opening = 0;
  if (from) {
    const o = db
      .prepare(
        `SELECT COALESCE(SUM(l.debit),0) AS d, COALESCE(SUM(l.credit),0) AS c FROM journal_lines l
         JOIN journal_entries e ON e.id = l.entry_id WHERE l.account_id = ? AND e.voided = 0 AND e.date < ?`,
      )
      .get(acc.id, from);
    opening = natural(acc.type, o.d, o.c);
  }
  const where = ['l.account_id = ?', 'e.voided = 0'];
  const args = [acc.id];
  if (from) { where.push('e.date >= ?'); args.push(from); }
  if (to) { where.push('e.date <= ?'); args.push(to); }
  const rows = db
    .prepare(
      `SELECT e.id AS entry_id, e.date, e.description, e.payee, e.reference, l.debit, l.credit, l.memo,
        (SELECT GROUP_CONCAT(a2.name, ', ') FROM journal_lines l2 JOIN accounts a2 ON a2.id = l2.account_id
          WHERE l2.entry_id = e.id AND l2.account_id != l.account_id) AS counter_accounts
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
       WHERE ${where.join(' AND ')} ORDER BY e.date, e.id, l.id`,
    )
    .all(...args);
  let running = opening;
  let td = 0, tc = 0;
  const out = rows.map((r) => {
    running += natural(acc.type, r.debit, r.credit);
    td += r.debit; tc += r.credit;
    return { ...r, debit: fromMinor(r.debit), credit: fromMinor(r.credit), balance: fromMinor(running) };
  });
  return {
    account: { id: acc.id, code: acc.code, name: acc.name, type: acc.type },
    from: from ?? null,
    to: to ?? null,
    opening_balance: fromMinor(opening),
    total_debit: fromMinor(td),
    total_credit: fromMinor(tc),
    closing_balance: fromMinor(running),
    rows: out,
  };
}

function totalsByAccount({ from, to, types } = {}) {
  const where = ['e.voided = 0'];
  const args = [];
  if (from) { where.push('e.date >= ?'); args.push(from); }
  if (to) { where.push('e.date <= ?'); args.push(to); }
  if (types) { where.push(`a.type IN (${types.map(() => '?').join(',')})`); args.push(...types); }
  return db
    .prepare(
      `SELECT a.id, a.code, a.name, a.type, COALESCE(SUM(l.debit),0) AS d, COALESCE(SUM(l.credit),0) AS c
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
       WHERE ${where.join(' AND ')} GROUP BY a.id ORDER BY a.code`,
    )
    .all(...args);
}

export function trialBalance({ asOf } = {}) {
  const rows = totalsByAccount({ to: asOf });
  let td = 0, tc = 0;
  const out = rows.map((r) => {
    const net = r.d - r.c;
    const debit = net > 0 ? net : 0;
    const credit = net < 0 ? -net : 0;
    td += debit; tc += credit;
    return { id: r.id, code: r.code, name: r.name, type: r.type, debit: fromMinor(debit), credit: fromMinor(credit) };
  });
  return { as_of: asOf ?? today(), rows: out, total_debit: fromMinor(td), total_credit: fromMinor(tc), balanced: td === tc };
}

export function incomeStatement({ from, to } = {}) {
  const rows = totalsByAccount({ from, to, types: ['income', 'expense'] });
  const mk = (type) =>
    rows.filter((r) => r.type === type).map((r) => ({ id: r.id, code: r.code, name: r.name, amount: fromMinor(natural(type, r.d, r.c)) }));
  const income = mk('income');
  const expenses = mk('expense');
  const ti = income.reduce((s, r) => s + Math.round(r.amount * 100), 0);
  const te = expenses.reduce((s, r) => s + Math.round(r.amount * 100), 0);
  return {
    from: from ?? null, to: to ?? null, currency: CURRENCY,
    income, expenses,
    total_income: fromMinor(ti), total_expenses: fromMinor(te), net_income: fromMinor(ti - te),
  };
}

export function balanceSheet({ asOf } = {}) {
  const rows = totalsByAccount({ to: asOf });
  const mk = (type) =>
    rows.filter((r) => r.type === type).map((r) => ({ id: r.id, code: r.code, name: r.name, amount: fromMinor(natural(type, r.d, r.c)) }));
  const sum = (arr) => arr.reduce((s, r) => s + Math.round(r.amount * 100), 0);
  const assets = mk('asset');
  const liabilities = mk('liability');
  const equity = mk('equity');
  const inc = sum(mk('income'));
  const exp = sum(mk('expense'));
  const retained = inc - exp;
  const ta = sum(assets), tl = sum(liabilities), te = sum(equity) + retained;
  return {
    as_of: asOf ?? today(), currency: CURRENCY,
    assets, liabilities, equity,
    retained_earnings: fromMinor(retained),
    total_assets: fromMinor(ta), total_liabilities: fromMinor(tl), total_equity: fromMinor(te),
    net_worth: fromMinor(ta - tl),
    balanced: ta === tl + te,
  };
}

export function spendingByCategory({ from, to } = {}) {
  return totalsByAccount({ from, to, types: ['expense'] })
    .map((r) => ({ id: r.id, code: r.code, name: r.name, amount: fromMinor(r.d - r.c) }))
    .filter((r) => r.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

export function monthlyTrend(months = 6) {
  const n = Math.max(1, Math.min(Number(months) || 6, 36));
  const [y, m] = today().split('-').map(Number);
  const keys = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  const rows = db
    .prepare(
      `SELECT substr(e.date,1,7) AS month, a.type,
        COALESCE(SUM(l.debit),0) AS d, COALESCE(SUM(l.credit),0) AS c
       FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id JOIN accounts a ON a.id = l.account_id
       WHERE e.voided = 0 AND a.type IN ('income','expense') AND e.date >= ? GROUP BY month, a.type`,
    )
    .all(`${keys[0]}-01`);
  return keys.map((k) => {
    const inc = rows.find((r) => r.month === k && r.type === 'income');
    const exp = rows.find((r) => r.month === k && r.type === 'expense');
    const income = inc ? inc.c - inc.d : 0;
    const expenses = exp ? exp.d - exp.c : 0;
    return { month: k, income: fromMinor(income), expenses: fromMinor(expenses), net: fromMinor(income - expenses) };
  });
}

// ---- budgets ----------------------------------------------------------------
export function monthRange(month) {
  const mth = month && /^\d{4}-\d{2}$/.test(month) ? month : today().slice(0, 7);
  const [y, m] = mth.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { month: mth, from: `${mth}-01`, to: `${mth}-${String(last).padStart(2, '0')}` };
}

export function budgetStatus(month) {
  const { month: mth, from, to } = monthRange(month);
  const spent = new Map(totalsByAccount({ from, to, types: ['expense'] }).map((r) => [r.id, r.d - r.c]));
  const budgets = new Map(db.prepare('SELECT * FROM budgets').all().map((b) => [b.account_id, b.amount]));
  const rows = db
    .prepare(`SELECT id, code, name FROM accounts WHERE type = 'expense' AND (archived = 0 OR id IN (SELECT account_id FROM budgets)) ORDER BY code`)
    .all()
    .map((a) => {
      const budget = budgets.get(a.id) ?? 0;
      const sp = spent.get(a.id) ?? 0;
      return {
        account_id: a.id, code: a.code, name: a.name,
        budget: fromMinor(budget), spent: fromMinor(sp), remaining: fromMinor(budget - sp),
        pct: budget > 0 ? Math.round((sp / budget) * 100) : null,
      };
    });
  const budgeted = rows.filter((r) => r.budget > 0);
  const tb = budgeted.reduce((s, r) => s + Math.round(r.budget * 100), 0);
  const ts = budgeted.reduce((s, r) => s + Math.round(r.spent * 100), 0);
  const un = rows.filter((r) => !(r.budget > 0)).reduce((s, r) => s + Math.round(r.spent * 100), 0);
  // totals compare budgeted categories only; unbudgeted spending is reported separately
  return { month: mth, rows, total_budget: fromMinor(tb), total_spent: fromMinor(ts), unbudgeted_spent: fromMinor(un) };
}

export function setBudget(accountRef, amount) {
  const acc = resolveAccount(accountRef, { types: ['expense'], allowArchived: true });
  const a = toMinor(amount ?? 0);
  if (a < 0) throw bad('Budget cannot be negative');
  if (a === 0) db.prepare('DELETE FROM budgets WHERE account_id = ?').run(acc.id);
  else db.prepare('INSERT INTO budgets (account_id, amount) VALUES (?, ?) ON CONFLICT(account_id) DO UPDATE SET amount = excluded.amount').run(acc.id, a);
  return { account_id: acc.id, name: acc.name, budget: fromMinor(a) };
}

// ---- dashboard summary ------------------------------------------------------
export function financeSummary(month) {
  const { month: mth, from, to } = monthRange(month);
  const is = incomeStatement({ from, to });
  const bs = balanceSheet();
  const accounts = listAccounts().filter((a) => a.type === 'asset' || a.type === 'liability');
  const bud = budgetStatus(mth);
  return {
    month: mth, currency: CURRENCY,
    income: is.total_income, expenses: is.total_expenses, net: is.net_income,
    net_worth: bs.net_worth, total_assets: bs.total_assets, total_liabilities: bs.total_liabilities,
    accounts,
    top_spending: spendingByCategory({ from, to }).slice(0, 6),
    budget: { total_budget: bud.total_budget, total_spent: bud.total_spent },
    recent: listEntries({ limit: 8 }).entries,
  };
}
