import { useState } from 'react';
import { dueInfo } from '../../lib/format.js';
import { Badge, Empty, Icon, PriorityBadge } from '../ui/index.js';

// ---- list view ----------------------------------------------------------------------------
export function ListView({ tasks, statuses, today, onOpen, onPatch }) {
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  const rows = tasks.filter((t) => (!st || t.status === st) && (!q || t.title.toLowerCase().includes(q.toLowerCase())));
  const order = Object.fromEntries(statuses.map((s, i) => [s.key, i]));
  const todoKey = (statuses.find((s) => s.category === 'todo') ?? statuses[0]).key;
  const doneKey = (statuses.find((s) => s.category === 'done') ?? statuses.at(-1)).key;
  rows.sort((a, b) => order[a.status] - order[b.status] || a.position - b.position);
  return (
    <>
      <div className="filters">
        <input className="input grow" placeholder="Filter tasks…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="select" value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status filter">
          <option value="">All statuses</option>
          {statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
        </select>
      </div>
      <div className="card table-wrap">
        <table className="t cards t-tasks">
          <thead><tr><th style={{ width: 40 }} /><th>Task</th><th>Status</th><th>Priority</th><th>Due</th><th>Labels</th></tr></thead>
          <tbody>
            {rows.map((t) => {
              const isDone = t.status_category === 'done';
              const due = dueInfo(t.due_date, today, isDone);
              return (
                <tr key={t.id}>
                  <td className="c-check">
                    <button className={`check ${isDone ? 'on' : ''}`} onClick={() => onPatch(t.id, { status: isDone ? todoKey : doneKey })} aria-label="Toggle done"><Icon name="check" size={11} /></button>
                  </td>
                  <td className="clickable c-title" onClick={() => onOpen(t.id)} style={isDone ? { color: 'hsl(var(--muted-foreground))', textDecoration: 'line-through' } : { fontWeight: 500 }}>
                    {t.title}
                    {t.checklist_total > 0 && <span className="faint" style={{ marginLeft: 8, fontWeight: 400 }}>{t.checklist_done}/{t.checklist_total}</span>}
                  </td>
                  <td className="c-status">
                    <select className="select" style={{ width: 130, padding: '4px 8px' }} value={t.status} onChange={(e) => onPatch(t.id, { status: e.target.value })} aria-label="Status">
                      {statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
                    </select>
                  </td>
                  <td className="c-prio"><PriorityBadge p={t.priority} /></td>
                  <td className="c-due">{due && <span className={`chip ${due.tone === 'muted' ? '' : due.tone}`}>{due.label}</span>}</td>
                  <td className="c-labels"><div className="row wrap" style={{ gap: 4 }}>{t.labels.map((l) => <Badge key={l}>{l}</Badge>)}</div></td>
                </tr>
              );
            })}
            {rows.length === 0 && <tr><td colSpan={6}><Empty icon="list" title="No tasks match" /></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
