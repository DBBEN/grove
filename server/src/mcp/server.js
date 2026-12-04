import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { today } from '../utils/date.js';
import { CURRENCY, TZ } from '../config/env.js';
import * as P from '../services/projects.js';
import * as F from '../services/finance.js';
import * as S from '../services/statuses.js';
import * as D from '../services/dues.js';
import * as N from '../services/notifications.js';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD');
const money = z.number().describe(`Amount in ${CURRENCY} major units, e.g. 1250.50`);
const status = z.string().describe('A status key or name from the task\'s project (defaults: todo, in_progress, done). Omit for the first To Do status.');
const priority = z.enum(P.PRIORITIES);

const taskInput = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  status: status.optional(),
  priority: priority.optional(),
  due_date: date.optional(),
  labels: z.array(z.string()).optional(),
  checklist: z.array(z.string()).optional().describe('Sub-steps to add as a checklist'),
});

const text = (data) => ({ content: [{ type: 'text', text: typeof data === 'string' ? data : JSON.stringify(data, null, 2) }] });
const fail = (e) => ({ isError: true, content: [{ type: 'text', text: `Error: ${e?.message ?? e}` }] });
const run = (fn) => async (args) => {
  try { return text(await fn(args ?? {})); } catch (e) { return fail(e); }
};

// compact task for list/project views
const brief = (t) => ({
  id: t.id, project_id: t.project_id, project: t.project_name, title: t.title, status: t.status, status_name: t.status_name, priority: t.priority,
  due_date: t.due_date, labels: t.labels,
  checklist: t.checklist_total ? `${t.checklist_done}/${t.checklist_total}` : undefined,
});
const projectBrief = (p) => ({
  id: p.id, name: p.name, emoji: p.emoji, status: p.status, description: p.description,
  tasks: `${p.done_count}/${p.task_count} done`, overdue: p.overdue_count,
});

const instructions = () => `Grove is Dave's personal project manager and double-entry ledger.
Today is ${today()} (timezone ${TZ}). Currency: ${CURRENCY}; all money values are in major units (1250.50 = ₱1,250.50).
Projects contain tasks (each project has its own statuses, by default To Do → In Progress → Done, and more can be added with add_status; priority: ${P.PRIORITIES.join(', ')}). Tasks have checklists and notes.
Finance: use record_transaction for everyday expenses/income/transfers (it posts a balanced two-line journal entry); use post_journal_entry only for split or unusual entries. Accounts are referenced by code (e.g. "5000"), id, or name. Never invent account names: call list_accounts first if unsure.
Ledger entries are never hard-deleted; use void_transaction to cancel one.
Upcoming money and dates: bills to pay, money to collect and dated reminders (appointments, renewals) go in create_due, NOT record_transaction, until the money actually moves. When it does, call settle_due (record: true posts the ledger entry; never also call record_transaction for it). list_notifications shows what is overdue, due today or coming up, including task deadlines and budget alerts.`;

export function buildMcpServer() {
  const server = new McpServer({ name: 'grove', version: '1.0.0' }, { instructions: instructions() });
  const tool = (name, description, inputSchema, handler, annotations = {}) =>
    server.registerTool(name, { description, inputSchema, annotations }, run(handler));
  const RO = { readOnlyHint: true };

  // ---------------- overview ----------------
  tool('get_overview', 'Snapshot of everything: open/overdue/upcoming tasks and this month\'s finances. Good for a daily briefing.', {},
    () => ({
      date: today(),
      tasks: { ...P.taskOverview(), upcoming: P.taskOverview().upcoming.map(brief) },
      finance: (({ accounts, recent, ...rest }) => ({
        ...rest,
        accounts: accounts.map((a) => ({ code: a.code, name: a.name, type: a.type, balance: a.balance })),
        recent: recent.map((e) => ({ id: e.id, date: e.date, description: e.description, amount: e.amount })),
      }))(F.financeSummary()),
    }), RO);

  // ---------------- notifications & scheduled items ----------------
  tool('list_notifications', 'What needs attention: overdue, due-today and upcoming task deadlines, payments, collections and reminders, plus budget alerts and urgent to-dos. Good for a daily briefing.', {},
    () => {
      const n = N.listNotifications();
      return { ...n, items: n.items.map(({ type, stage, id, title, context, date: d, days, amount }) => ({ type, stage, id, title, context: context || undefined, date: d ?? undefined, days_left: days ?? undefined, amount: amount ?? undefined })) };
    }, RO);

  tool('list_dues', 'List scheduled payments, collections and reminders. Open ones by default, soonest first.',
    { status: z.enum(['open', 'done', 'cancelled', 'closed', 'all']).optional(), kind: z.enum(D.DUE_KINDS).optional(), due_before: date.optional() },
    (f) => D.listDues(f), RO);

  const dueFields = {
    party: z.string().optional().describe('Who you pay, or who pays you'),
    amount: money.nullable().optional().describe(`Amount in ${CURRENCY}; omit if not known yet`),
    recurrence: z.enum(D.REPEATS).optional(),
    remind_days: z.number().int().min(0).max(365).nullable().optional().describe('Notify this many days before; omit for the global setting'),
    category: z.string().optional().describe('Account code or name. payment: expense (or the credit card / loan being paid). collection: income (or Receivables).'),
    account: z.string().optional().describe('Asset/liability account paid from or deposited to'),
    project_id: z.number().int().nullable().optional(),
    notes: z.string().optional(),
  };

  tool('create_due', 'Schedule a payment (bill), a collection (money owed to Dave) or a dated reminder. Does not touch the ledger.',
    { kind: z.enum(D.DUE_KINDS), title: z.string().min(1), due_date: date, ...dueFields },
    (a) => D.createDue(a));

  tool('update_due', 'Edit an open scheduled item, or set status "cancelled" to stop it (also stops a repeating series).',
    { due_id: z.number().int(), kind: z.enum(D.DUE_KINDS).optional(), title: z.string().optional(), due_date: date.optional(), status: z.enum(['open', 'cancelled']).optional(), ...dueFields },
    ({ due_id, ...patch }) => D.updateDue(due_id, patch));

  tool('settle_due', 'Mark a scheduled item paid / received / done. Repeating items automatically get the next occurrence.',
    {
      due_id: z.number().int(),
      record: z.boolean().describe('true = also post the ledger entry. false if it was already recorded, or for reminders.'),
      amount: money.optional().describe('Actual amount, if different or previously unknown'),
      date: date.optional().describe('Defaults to today'),
      category: z.string().optional(), account: z.string().optional(),
    },
    ({ due_id, ...a }) => D.settleDue(due_id, a, 'mcp'));

  tool('reopen_due', 'Undo settle_due (voids the ledger entry it posted and removes the follow-up occurrence), or restore a cancelled item.',
    { due_id: z.number().int() }, ({ due_id }) => D.reopenDue(due_id), { destructiveHint: true });

  // ---------------- projects ----------------
  tool('list_projects', 'List projects with task progress.', { status: z.enum(P.PROJECT_STATUSES).optional() },
    ({ status: s }) => P.listProjects({ status: s }).map(projectBrief), RO);

  tool('get_project', 'Get one project with its statuses (board columns) and all of its tasks.', { project_id: z.number().int() },
    ({ project_id }) => {
      const p = P.getProject(project_id);
      return { ...projectBrief(p), statuses: p.statuses.map(({ key, name, category, task_count }) => ({ key, name, category, tasks: task_count })), tasks: p.tasks.map(brief) };
    }, RO);

  tool('create_project',
    'Create a project, optionally with a starting set of tasks (each can include a checklist). Use this to turn a goal into a planned project in one call.',
    {
      name: z.string().min(1),
      description: z.string().optional(),
      emoji: z.string().optional().describe('Single emoji icon'),
      color: z.string().optional().describe('Hex color like #6366f1'),
      tasks: z.array(taskInput).optional(),
    },
    (a) => { const p = P.createProject(a); return { ...projectBrief(p), tasks: p.tasks.map(brief) }; });

  tool('update_project', 'Rename, describe, restyle, or change status of a project (use status "archived" to archive).',
    {
      project_id: z.number().int(),
      name: z.string().optional(), description: z.string().optional(), emoji: z.string().optional(),
      color: z.string().optional(), status: z.enum(P.PROJECT_STATUSES).optional(),
    },
    ({ project_id, ...patch }) => projectBrief(P.updateProject(project_id, patch)));

  tool('add_status', 'Add a custom status (board column) to a project. category: todo = not started, active = underway, done = finished. It is placed before Done.',
    { project_id: z.number().int(), name: z.string().min(1).max(40), category: z.enum(S.CATEGORIES).optional() },
    ({ project_id, name, category }) => { P.getProjectRow(project_id); return S.createStatus(project_id, { name, category }); });

  // ---------------- tasks ----------------
  tool('list_tasks', 'Search/filter tasks across all projects. Sorted by due date.',
    {
      project_id: z.number().int().optional(),
      status: z.string().optional().describe('One or more status keys, comma separated (e.g. "todo,in_progress"); see get_project for a project\'s statuses'),
      priority: priority.optional(),
      open_only: z.boolean().optional().describe('Exclude done tasks'),
      overdue: z.boolean().optional(),
      due_before: date.optional().describe('Tasks due on/before this date'),
      q: z.string().optional().describe('Text search in title/description'),
      limit: z.number().int().max(200).optional(),
    },
    ({ open_only, ...f }) => P.listTasks({ ...f, open: open_only }).map(brief), RO);

  tool('get_task', 'Get full task detail: description, checklist, notes.', { task_id: z.number().int() }, ({ task_id }) => P.getTask(task_id), RO);

  tool('create_task', 'Add a task to a project.', { project_id: z.number().int(), ...taskInput.shape },
    ({ project_id, ...t }) => P.createTask(project_id, t));

  tool('update_task', 'Update a task: change status (e.g. "done"), priority, due date, title, description, labels, or move to another project.',
    {
      task_id: z.number().int(),
      title: z.string().optional(), description: z.string().optional(), status: status.optional(),
      priority: priority.optional(), due_date: date.nullable().optional().describe('null clears the due date'),
      labels: z.array(z.string()).optional(), project_id: z.number().int().optional(),
    },
    ({ task_id, ...patch }) => P.updateTask(task_id, patch));

  tool('add_task_note', 'Append a note/comment to a task (recorded as authored by OpenClaw).',
    { task_id: z.number().int(), body: z.string().min(1) }, ({ task_id, body }) => P.addNote(task_id, body, 'openclaw'));

  tool('add_checklist_item', 'Add a checklist item to a task.', { task_id: z.number().int(), text: z.string().min(1) },
    ({ task_id, text: t }) => P.addChecklistItem(task_id, t));

  tool('set_checklist_item', 'Tick/untick or rename a checklist item.', { item_id: z.number().int(), done: z.boolean().optional(), text: z.string().optional() },
    ({ item_id, ...p }) => P.updateChecklistItem(item_id, p));

  tool('delete_task', 'Permanently delete a task. Prefer update_task status "done" unless asked to delete.', { task_id: z.number().int() },
    ({ task_id }) => P.deleteTask(task_id), { destructiveHint: true });

  // ---------------- finance: accounts ----------------
  tool('list_accounts', 'Chart of accounts with current balances.',
    { type: z.enum(F.ACCOUNT_TYPES).optional(), include_archived: z.boolean().optional() },
    ({ type, include_archived }) =>
      F.listAccounts({ type, includeArchived: include_archived }).map((a) => ({ id: a.id, code: a.code, name: a.name, type: a.type, balance: a.balance, archived: a.archived })), RO);

  tool('create_account', 'Add an account/category to the chart of accounts. Code is auto-assigned when omitted.',
    { name: z.string().min(1), type: z.enum(F.ACCOUNT_TYPES), code: z.string().optional(), description: z.string().optional() },
    (a) => F.createAccount(a));

  // ---------------- finance: transactions ----------------
  tool('record_transaction',
    'Record an everyday transaction (posts a balanced journal entry). expense: category = expense account, account = where the money came from. income: category = income account, account = where it was deposited. transfer: account → to_account (also use for credit-card payments). opening: set an opening balance for an account.',
    {
      type: z.enum(['expense', 'income', 'transfer', 'opening']),
      amount: money,
      date: date.optional().describe('Defaults to today'),
      category: z.string().optional().describe('Expense/income account code or name. Defaults: 5900 Miscellaneous / 4900 Other Income'),
      account: z.string().optional().describe('Paying/receiving asset or liability account code or name. Default 1000 Cash on Hand'),
      to_account: z.string().optional().describe('Transfer destination'),
      description: z.string().optional(),
      payee: z.string().optional(),
      project_id: z.number().int().optional().describe('Link this transaction to a project'),
    },
    (a) => F.postEntry(a, 'mcp'));

  tool('post_journal_entry', 'Post a full multi-line journal entry (split transactions). Debits must equal credits.',
    {
      date: date.optional(), description: z.string().optional(), payee: z.string().optional(),
      reference: z.string().optional(), project_id: z.number().int().optional(),
      lines: z.array(z.object({
        account: z.string().describe('Account code, id or name'),
        debit: z.number().nonnegative().optional(), credit: z.number().nonnegative().optional(), memo: z.string().optional(),
      })).min(2),
    },
    (a) => F.postEntry(a, 'mcp'));

  tool('list_transactions', 'List journal entries, newest first, with their lines.',
    {
      from: date.optional(), to: date.optional(), account: z.string().optional().describe('Only entries touching this account'),
      project_id: z.number().int().optional(), q: z.string().optional(), include_voided: z.boolean().optional(),
      limit: z.number().int().max(200).optional(), offset: z.number().int().optional(),
    },
    (f) => F.listEntries({ limit: 25, ...f }), RO);

  tool('get_transaction', 'Get a single journal entry.', { entry_id: z.number().int() }, ({ entry_id }) => F.getEntry(entry_id), RO);

  tool('void_transaction', 'Void (or un-void) a journal entry. It stays in the books but is excluded from balances and reports.',
    { entry_id: z.number().int(), voided: z.boolean().optional().describe('Default true') },
    ({ entry_id, voided }) => F.voidEntry(entry_id, voided ?? true), { destructiveHint: true });

  // ---------------- finance: reports ----------------
  tool('get_ledger', 'General ledger for one account with running balance.',
    { account: z.string(), from: date.optional(), to: date.optional() }, ({ account, from, to }) => F.ledger(account, { from, to }), RO);

  tool('get_trial_balance', 'Trial balance (proves debits = credits).', { as_of: date.optional() }, ({ as_of }) => F.trialBalance({ asOf: as_of }), RO);

  tool('get_income_statement', 'Profit & loss for a period (defaults to the current month).',
    { from: date.optional(), to: date.optional() },
    ({ from, to }) => {
      const r = F.monthRange();
      return F.incomeStatement({ from: from ?? r.from, to: to ?? r.to });
    }, RO);

  tool('get_balance_sheet', 'Balance sheet / net worth as of a date.', { as_of: date.optional() }, ({ as_of }) => F.balanceSheet({ asOf: as_of }), RO);

  tool('get_spending_by_category', 'Expense totals per category for a period (defaults to the current month).',
    { from: date.optional(), to: date.optional() },
    ({ from, to }) => {
      const r = F.monthRange();
      return F.spendingByCategory({ from: from ?? r.from, to: to ?? r.to });
    }, RO);

  tool('get_budget_status', 'Monthly budget vs actual per expense category.', { month: z.string().regex(/^\d{4}-\d{2}$/).optional().describe('YYYY-MM, default current') },
    ({ month }) => F.budgetStatus(month), RO);

  tool('set_budget', 'Set the monthly budget for an expense category (0 removes it).', { account: z.string(), amount: money },
    ({ account, amount }) => F.setBudget(account, amount));

  return server;
}
