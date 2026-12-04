import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-test-'));
const D = await import('../src/services/dues.js');
const N = await import('../src/services/notifications.js');
const F = await import('../src/services/finance.js');
const P = await import('../src/services/projects.js');
const S = await import('../src/services/settings.js');
const { addDays, addMonths, today } = await import('../src/utils/date.js');

const bal = (code) => F.listAccounts().find((a) => a.code === code).balance;
const find = (type, title) => N.listNotifications().items.find((i) => i.type === type && i.title === title);

test('date helpers keep the day of month across short months', () => {
  assert.equal(addMonths('2027-01-31', 1, 31), '2027-02-28');
  assert.equal(addMonths('2027-02-28', 1, 31), '2027-03-31');
  assert.equal(addMonths('2028-01-31', 1, 31), '2028-02-29');
  assert.equal(addMonths('2026-12-15', 1, 15), '2027-01-15');
  assert.equal(addMonths('2028-02-29', 12, 29), '2029-02-28');
  assert.equal(addDays('2026-12-30', 7), '2027-01-06');
});

test('validation', () => {
  assert.throws(() => D.createDue({ title: 'x', due_date: '2027-02-31' }), /real date/);
  assert.throws(() => D.createDue({ due_date: today() }), /Title/);
  assert.throws(() => D.createDue({ title: 'x', due_date: today(), amount: -5 }), /greater than zero/);
  assert.throws(() => D.createDue({ title: 'x', due_date: today(), kind: 'payment', category: '4000' }), /expected/);
  assert.throws(() => D.createDue({ title: 'x', due_date: today(), recurrence: 'hourly' }), /recurrence/);
});

test('settling a monthly bill posts the expense and schedules the next one; undo reverses both', () => {
  const d = D.createDue({ title: 'Internet', party: 'PLDT', amount: 1699, due_date: '2027-01-31', recurrence: 'monthly', category: '5200', account: '1010' });
  const before = bal('5200');
  const done = D.settleDue(d.id, { record: true, date: '2027-01-30' });
  assert.equal(done.status, 'done');
  assert.equal(bal('5200'), before + 1699);
  assert.equal(done.next.due_date, '2027-02-28');
  const second = D.settleDue(done.next.id, {});
  assert.equal(second.next.due_date, '2027-03-31', 'day of month does not drift');
  assert.equal(second.entry_id, null, 'nothing recorded unless asked');
  assert.throws(() => D.reopenDue(d.id), /later occurrence/);
  D.reopenDue(second.id);
  const undone = D.reopenDue(d.id);
  assert.equal(undone.status, 'open');
  assert.equal(bal('5200'), before, 'the posted entry was voided');
  assert.equal(D.listDues().filter((x) => x.title === 'Internet').length, 1);
  assert.throws(() => D.reopenDue(d.id), /already open/);
});

test('collections and debt payments post the right kind of entry', () => {
  F.postEntry({ type: 'opening', account: '1100', amount: 8000 });
  const c = D.createDue({ kind: 'collection', title: 'Invoice 12', amount: 8000, due_date: today(), category: '1100', account: '1010' });
  const bank = bal('1010');
  D.settleDue(c.id, { record: true, amount: 3000 });
  assert.equal(bal('1100'), 5000);
  assert.equal(bal('1010'), bank + 3000);
  const card = D.createDue({ title: 'Card', amount: 500, due_date: today(), category: '2000', account: '1010' });
  D.settleDue(card.id, { record: true });
  assert.equal(bal('2000'), -500);
  const unknown = D.createDue({ title: 'Power bill', due_date: today() });
  assert.throws(() => D.settleDue(unknown.id, { record: true }), /Enter the amount/);
  assert.equal(D.getDue(unknown.id).status, 'open', 'a failed settlement changes nothing');
  assert.equal(F.trialBalance().balanced, true);
});

test('notification feed: stages, windows, read state and escalation', () => {
  const now = today();
  const p = P.createProject({ name: 'Lift' });
  P.createTask(p.id, { title: 'late', due_date: addDays(now, -2) });
  P.createTask(p.id, { title: 'soon', due_date: addDays(now, 3) });
  P.createTask(p.id, { title: 'far', due_date: addDays(now, 40) });
  P.createTask(p.id, { title: 'finished', due_date: now, status: 'done' });
  P.createTask(p.id, { title: 'urgent one', priority: 'urgent' });
  D.createDue({ kind: 'reminder', title: 'Renew registration', due_date: addDays(now, 20), remind_days: 30 });
  D.createDue({ kind: 'reminder', title: 'Distant', due_date: addDays(now, 20) });

  assert.equal(find('task', 'late').stage, 'overdue');
  assert.equal(find('task', 'soon').stage, 'soon');
  assert.equal(find('task', 'far'), undefined);
  assert.equal(find('task', 'finished'), undefined);
  assert.equal(find('todo', 'urgent one').stage, 'todo');
  assert.ok(find('reminder', 'Renew registration'), 'per-item reminder window');
  assert.equal(find('reminder', 'Distant'), undefined);
  assert.ok(N.agenda().items.some((i) => i.title === 'far' && i.stage === 'later'));

  const late = find('task', 'late');
  N.markRead({ keys: [late.key] });
  assert.equal(find('task', 'late').read, true);
  assert.equal(N.markRead({ all: true }).unread, 0);
  const soon = P.listTasks({ q: 'soon' })[0];
  P.updateTask(soon.id, { due_date: now });
  assert.equal(find('task', 'soon').read, false, 'unread again once it is due today');
  assert.throws(() => N.markRead({}), /keys/);

  P.updateProject(p.id, { status: 'paused' });
  assert.equal(find('task', 'late'), undefined, 'paused projects stay quiet');
});

test('budget alerts and notification settings', () => {
  F.setBudget('5100', 100);
  F.postEntry({ type: 'expense', amount: 85, category: '5100' });
  assert.ok(find('budget', 'Transport budget is 85% used'));
  F.postEntry({ type: 'expense', amount: 50, category: '5100' });
  assert.ok(find('budget', 'Transport is over budget'));
  S.updateSettings({ notifications: { budgets: false, days: 30 } });
  assert.equal(N.listNotifications().items.some((i) => i.type === 'budget'), false);
  assert.equal(N.listNotifications().window_days, 30);
  assert.ok(find('reminder', 'Distant'));
  assert.deepEqual(S.publicSettings().notifications, { days: 30, budgets: false });
  assert.throws(() => S.updateSettings({ notifications: { days: 500 } }), /between/);
});
