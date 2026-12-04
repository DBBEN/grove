import { daysBetween, fmtDate } from './format.js';

export const KINDS = {
  payment: { label: 'Payment', icon: 'upRight', party: 'Payee', verb: 'Mark paid', done: 'Paid', account: 'Pay from', categoryTypes: ['expense', 'liability', 'asset'], fallbackCategory: '5900' },
  collection: { label: 'Collection', icon: 'downLeft', party: 'From whom', verb: 'Mark received', done: 'Received', account: 'Deposit to', categoryTypes: ['income', 'asset', 'liability'], fallbackCategory: '4900' },
  reminder: { label: 'Reminder', icon: 'clock', party: 'With / where', verb: 'Mark done', done: 'Done', categoryTypes: [] },
};
export const RECURRENCE = [
  { id: 'none', label: 'Does not repeat' },
  { id: 'weekly', label: 'Every week' },
  { id: 'monthly', label: 'Every month' },
  { id: 'yearly', label: 'Every year' },
];

export const TYPE_ICON = { task: 'checkCircle', todo: 'alert', budget: 'target', payment: 'upRight', collection: 'downLeft', reminder: 'clock' };
export const TYPE_LABEL = { task: 'Task', todo: 'Urgent to-do', budget: 'Budget', payment: 'Payment', collection: 'Collection', reminder: 'Reminder' };

/** Human wording for how close an item is. */
export function whenLabel(item, today) {
  if (!item.date) return item.type === 'todo' ? 'No due date' : 'This month';
  const n = daysBetween(today, item.date);
  const word = item.type === 'collection' ? 'Expected' : 'Due';
  if (n < -1) return `Overdue ${-n} days · ${fmtDate(item.date, today)}`;
  if (n === -1) return 'Overdue since yesterday';
  if (n === 0) return `${word} today`;
  if (n === 1) return `${word} tomorrow`;
  if (n <= 14) return `${word} in ${n} days · ${fmtDate(item.date, today)}`;
  return `${word} ${fmtDate(item.date, today)}`;
}
