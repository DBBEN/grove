import { useConfig } from '../../context/config.js';
import { fmtDate } from '../../lib/format.js';
import { Badge, Icon, PriorityBadge } from '../ui/index.js';

/** Editable list of AI-proposed tasks with per-task include toggles. */
export function DraftTasks({ tasks, setTasks }) {
  const { today } = useConfig();
  const patch = (i, p) => setTasks(tasks.map((t, j) => (j === i ? { ...t, ...p } : t)));
  return (
    <div>
      {tasks.map((t, i) => (
        <div key={i} className={`draft-task ${t.selected ? '' : 'off'}`}>
          <button className={`check sq ${t.selected ? 'on' : ''}`} onClick={() => patch(i, { selected: !t.selected })} aria-label={t.selected ? 'Exclude task' : 'Include task'}>
            <Icon name="check" size={12} />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <input className="input bare t" value={t.title} onChange={(e) => patch(i, { title: e.target.value })} aria-label="Task title" />
            {t.description && <div className="d" style={{ paddingLeft: 6 }}>{t.description}</div>}
            <div className="row wrap" style={{ gap: 6, margin: '6px 0 0 6px' }}>
              <PriorityBadge p={t.priority} />
              {t.due_date && <span className="chip"><Icon name="calendar" size={12} /> {fmtDate(t.due_date, today)}</span>}
              {(t.labels ?? []).map((l) => <Badge key={l}>{l}</Badge>)}
              {t.checklist?.length > 0 && <span className="chip"><Icon name="checkCircle" size={12} /> {t.checklist.length} steps</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

export const toDraft = (tasks) => (tasks ?? []).map((t) => ({ ...t, selected: true }));
export const fromDraft = (tasks) =>
  tasks.filter((t) => t.selected && t.title.trim()).map(({ selected, ...t }) => ({
    ...t,
    due_date: t.due_date || undefined,
  }));

export function AiUnavailable() {
  return (
    <div className="notice info">
      <Icon name="sparkles" />
      <div>
        AI suggestions need a Claude connection. Set up your subscription token or API key in <a href="#/settings" style={{ textDecoration: 'underline' }}>Settings → AI assistant</a>.
        <br />
        Meanwhile, you can ask Claurange in chat (“plan a project for…”): it can create projects and tasks here directly through MCP.
      </div>
    </div>
  );
}
