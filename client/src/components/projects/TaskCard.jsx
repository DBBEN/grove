import { dueInfo } from '../../lib/format.js';
import { Badge, Icon, PriorityBadge } from '../ui/index.js';

// ---- task card ----------------------------------------------------------------------------
export function TaskCard({ t, today, dragging, onOpen, onDragStart, onDragEnd }) {
  const isDone = t.status_category === 'done';
  const due = dueInfo(t.due_date, today, isDone);
  return (
    <div
      className={`tcard ${isDone ? 'done' : ''} ${dragging ? 'dragging' : ''}`}
      draggable
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(t.id)); e.dataTransfer.effectAllowed = 'move'; onDragStart(t.id); }}
      onDragEnd={onDragEnd}
      onClick={() => onOpen(t.id)}
      tabIndex={0}
      onKeyDown={(e) => e.key === 'Enter' && onOpen(t.id)}
    >
      <div className="title">{t.title}</div>
      <div className="meta">
        {t.priority !== 'medium' && <PriorityBadge p={t.priority} />}
        {due && <span className={`chip ${due.tone === 'muted' ? '' : due.tone}`}><Icon name="calendar" size={12} /> {due.label}</span>}
        {t.checklist_total > 0 && <span className="chip"><Icon name="checkCircle" size={12} /> {t.checklist_done}/{t.checklist_total}</span>}
        {t.note_count > 0 && <span className="chip"><Icon name="note" size={12} /> {t.note_count}</span>}
        {t.labels.map((l) => <Badge key={l}>{l}</Badge>)}
      </div>
    </div>
  );
}
