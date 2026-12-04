// The notification feed is computed from live data on every request; only "has been read" is stored.
// A notification's key includes its date and stage, so it turns unread again when it escalates
// (coming up → due today → overdue) or is rescheduled.
import { db, tx } from '../db/index.js';
import { bad } from '../utils/errors.js';
import { addDays, daysBetween, today } from '../utils/date.js';
import { listDues } from './dues.js';
import { budgetStatus } from './finance.js';
import { listTasks } from './projects.js';
import { notificationSettings } from './settings.js';

const BUDGET_WARN_PCT = 80;
const STAGE_ORDER = { overdue: 0, today: 1, alert: 2, soon: 3, later: 4, todo: 5 };
const FAR_FUTURE = '9999-12-31';

const stageOf = (days, lead) => (days < 0 ? 'overdue' : days === 0 ? 'today' : days <= lead ? 'soon' : 'later');

function taskItem(t, now, lead) {
  const days = daysBetween(now, t.due_date);
  const stage = stageOf(days, lead);
  return {
    key: `task:${t.id}:${t.due_date}:${stage}`, type: 'task', stage, id: t.id, title: t.title,
    context: `${t.project_emoji} ${t.project_name}`, date: t.due_date, days, priority: t.priority, amount: null,
    link: `/p/${t.project_id}?task=${t.id}`,
  };
}

function dueItem(d, now, defaultLead) {
  const days = daysBetween(now, d.due_date);
  const stage = stageOf(days, d.remind_days ?? defaultLead);
  return {
    key: `due:${d.id}:${d.due_date}:${stage}`, type: d.kind, stage, id: d.id, title: d.title,
    context: [d.party, d.project_name && `${d.project_emoji} ${d.project_name}`].filter(Boolean).join(' · '),
    date: d.due_date, days, amount: d.amount, recurrence: d.recurrence, link: `/upcoming?due=${d.id}`,
  };
}

// Only tasks in active projects: paused, completed and archived projects stay quiet.
const activeProjects = () => new Set(db.prepare(`SELECT id FROM projects WHERE status = 'active'`).all().map((p) => p.id));

function openTasks(filter) {
  const active = activeProjects();
  return listTasks({ open: true, limit: 500, ...filter }).filter((t) => active.has(t.project_id));
}

const byUrgency = (a, b) => STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage] || (a.date ?? FAR_FUTURE).localeCompare(b.date ?? FAR_FUTURE) || a.title.localeCompare(b.title);

/** Every open dated task and scheduled item, however far away (the Upcoming page). */
export function agenda() {
  const now = today();
  const { days: lead } = notificationSettings();
  const items = [
    ...openTasks({ due_before: FAR_FUTURE }).map((t) => taskItem(t, now, lead)),
    ...listDues({ limit: 500 }).map((d) => dueItem(d, now, lead)),
  ].sort(byUrgency);
  return { today: now, items };
}

function budgetItems(now) {
  const month = now.slice(0, 7);
  return budgetStatus(month).rows
    .filter((r) => r.budget > 0 && r.pct >= BUDGET_WARN_PCT)
    .map((r) => {
      const level = r.spent > r.budget ? 'over' : 'near';
      return {
        key: `budget:${r.account_id}:${month}:${level}`, type: 'budget', stage: 'alert', id: r.account_id,
        title: level === 'over' ? `${r.name} is over budget` : `${r.name} budget is ${r.pct}% used`,
        context: '', date: null, days: null, amount: r.spent, budget: r.budget, link: '/finance/budgets',
      };
    });
}

/** What needs attention now: overdue, due today, coming up within the reminder window, budgets and urgent to-dos. */
export function listNotifications() {
  const now = today();
  const settings = notificationSettings();
  const lead = settings.days;
  const dated = [
    ...openTasks({ due_before: addDays(now, lead) }).map((t) => taskItem(t, now, lead)),
    ...listDues({ limit: 500 }).map((d) => dueItem(d, now, lead)),
  ].filter((i) => i.stage !== 'later');
  const urgent = openTasks({ priority: 'urgent' })
    .filter((t) => !t.due_date)
    .map((t) => ({
      key: `todo:${t.id}`, type: 'todo', stage: 'todo', id: t.id, title: t.title, context: `${t.project_emoji} ${t.project_name}`,
      date: null, days: null, priority: t.priority, amount: null, link: `/p/${t.project_id}?task=${t.id}`,
    }));
  const read = new Set(db.prepare('SELECT key FROM notification_reads').all().map((r) => r.key));
  const items = [...dated, ...(settings.budgets ? budgetItems(now) : []), ...urgent]
    .sort(byUrgency)
    .map((i) => ({ ...i, read: read.has(i.key) }));
  const count = (f) => items.filter(f).length;
  return {
    today: now,
    window_days: lead,
    unread: count((i) => !i.read),
    overdue: count((i) => i.stage === 'overdue'),
    items,
  };
}

/** Mark specific notifications, or everything currently showing, as read. */
export function markRead({ keys, all } = {}) {
  if (!all && !(Array.isArray(keys) && keys.length && keys.length <= 1000 && keys.every((k) => typeof k === 'string' && k.length <= 100))) {
    throw bad('Provide keys (a list of notification keys) or all: true');
  }
  tx(() => {
    const list = all ? listNotifications().items.map((i) => i.key) : keys;
    const ins = db.prepare('INSERT OR IGNORE INTO notification_reads (key) VALUES (?)');
    for (const k of list) ins.run(k);
    db.prepare(`DELETE FROM notification_reads WHERE read_at < datetime('now', '-400 days')`).run();
  });
  return listNotifications();
}
