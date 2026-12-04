import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-test-'));
const F = await import('../src/services/finance.js');
const P = await import('../src/services/projects.js');

const bal = (code) => F.listAccounts().find((a) => a.code === code).balance;

test('seeded chart of accounts', () => {
  assert.ok(F.listAccounts().length >= 15);
  assert.equal(bal('1000'), 0);
});

test('opening balance, expense, income, transfer keep the books balanced', () => {
  F.postEntry({ type: 'opening', account: '1010', amount: 10000, date: '2026-11-01' });
  F.postEntry({ type: 'expense', amount: 1250.5, category: 'Food & Dining', account: '1010', date: '2026-11-05', description: 'Groceries' });
  F.postEntry({ type: 'income', amount: 5000, category: '4100', account: '1010', date: '2026-11-06' });
  F.postEntry({ type: 'transfer', amount: 2000, account: '1010', to_account: '1000', date: '2026-11-07' });
  assert.equal(bal('1010'), 10000 - 1250.5 + 5000 - 2000);
  assert.equal(bal('1000'), 2000);
  assert.equal(bal('5000'), 1250.5);
  const tb = F.trialBalance();
  assert.equal(tb.balanced, true);
  assert.equal(tb.total_debit, tb.total_credit);
  const bs = F.balanceSheet();
  assert.equal(bs.balanced, true);
  assert.equal(bs.total_assets, 13749.5);
  assert.equal(bs.retained_earnings, 5000 - 1250.5);
});

test('unbalanced and malformed entries are rejected', () => {
  assert.throws(() => F.postEntry({ lines: [{ account: '1000', debit: 100 }, { account: '5000', credit: 99.99 }] }), /unbalanced/);
  assert.throws(() => F.postEntry({ lines: [{ account: '1000', debit: 100 }] }), /at least two/);
  assert.throws(() => F.postEntry({ lines: [{ account: '1000', debit: 100, credit: 100 }, { account: '5000', credit: 0 }] }), /either a debit or a credit/);
  assert.throws(() => F.postEntry({ type: 'expense', amount: -5, category: '5000' }), /greater than zero/);
  assert.throws(() => F.postEntry({ type: 'expense', amount: 5, category: '4000' }), /expected expense/);
  assert.throws(() => F.postEntry({ type: 'expense', amount: 5, category: 'nope' }), /Unknown account/);
});

test('split journal entry', () => {
  F.postEntry({
    date: '2026-11-10', description: 'Dinner + taxi',
    lines: [
      { account: '5000', debit: 800 },
      { account: '5100', debit: 200 },
      { account: '2000', credit: 1000 },
    ],
  });
  assert.equal(bal('2000'), 1000);
  assert.equal(F.balanceSheet().balanced, true);
});

test('ledger running balance and opening balance', () => {
  const l = F.ledger('1010', { from: '2026-11-06' });
  assert.equal(l.opening_balance, 10000 - 1250.5);
  assert.equal(l.rows.length, 2);
  assert.equal(l.closing_balance, bal('1010'));
});

test('void excludes from balances but keeps the entry', () => {
  const e = F.postEntry({ type: 'expense', amount: 300, category: '5100', account: '1000', date: '2026-11-11' });
  assert.equal(bal('5100'), 500);
  F.voidEntry(e.id);
  assert.equal(bal('5100'), 200);
  assert.equal(F.listEntries({}).entries.some((x) => x.id === e.id), false);
  assert.equal(F.listEntries({ include_voided: true }).entries.some((x) => x.id === e.id), true);
});

test('update entry replaces lines atomically', () => {
  const e = F.postEntry({ type: 'expense', amount: 100, category: '5900', account: '1000', date: '2026-11-12' });
  const u = F.updateEntry(e.id, { type: 'expense', amount: 150, category: '5600', account: '1000' });
  assert.equal(u.amount, 150);
  assert.equal(bal('5600'), 150);
  assert.equal(bal('5900'), 0);
  assert.throws(() => F.updateEntry(e.id, { lines: [{ account: '1000', debit: 5 }, { account: '5900', credit: 4 }] }), /unbalanced/);
  assert.equal(F.getEntry(e.id).amount, 150); // failed update left it untouched
});

test('reports: income statement, spending, trend, budgets', () => {
  const is = F.incomeStatement({ from: '2026-11-01', to: '2026-11-30' });
  assert.equal(is.total_income, 5000);
  assert.equal(is.net_income, is.total_income - is.total_expenses);
  F.setBudget('5000', 1500);
  const b = F.budgetStatus('2026-11');
  const food = b.rows.find((r) => r.code === '5000');
  assert.equal(food.budget, 1500);
  assert.equal(food.spent, 2050.5); // 1250.50 groceries + 800 split dinner
  assert.equal(food.pct, 137);
  assert.equal(F.monthlyTrend(3).length, 3);
  assert.ok(F.spendingByCategory({ from: '2026-11-01', to: '2026-11-30' })[0].amount > 0);
});

test('projects, tasks, checklist, notes, ordering and project-linked spending', () => {
  const p = P.createProject({ name: 'Test', tasks: [{ title: 'a' }, { title: 'b' }, { title: 'c', status: 'done' }] });
  assert.equal(p.task_count, 3);
  assert.equal(p.done_count, 1);
  const a = p.tasks.find((t) => t.title === 'a');
  const b = p.tasks.find((t) => t.title === 'b');
  P.moveTask(b.id, { status: 'in_progress', index: 0 });
  P.moveTask(a.id, { status: 'in_progress', index: 0 });
  const cols = P.getProject(p.id).tasks.filter((t) => t.status === 'in_progress').map((t) => t.title);
  assert.deepEqual(cols, ['a', 'b']);
  const t = P.addChecklistItem(a.id, 'step 1');
  assert.equal(t.checklist.length, 1);
  P.updateChecklistItem(t.checklist[0].id, { done: true });
  assert.equal(P.getTask(a.id).checklist[0].done, true);
  assert.equal(P.addNote(a.id, 'hello', 'openclaw').notes[0].author, 'openclaw');
  assert.throws(() => P.createTask(p.id, { title: 'x', due_date: 'tomorrow' }), /YYYY-MM-DD/);
  assert.throws(() => P.createTask(p.id, { title: 'x', status: 'nope' }), /Invalid status/);

  const e = F.postEntry({ type: 'expense', amount: 99, category: '5300', account: '1000', project_id: p.id });
  assert.equal(e.project_name, 'Test');
  assert.equal(F.listEntries({ project_id: p.id }).total, 1);
  P.deleteProject(p.id);
  assert.equal(F.getEntry(e.id).project_id, null); // entry survives, link cleared
});
