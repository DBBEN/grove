import { useActions } from '../../context/actions.js';
import { KINDS, TYPE_ICON, TYPE_LABEL, whenLabel } from '../../lib/dues.js';
import { money } from '../../lib/format.js';
import { Icon } from '../ui/index.js';

/** One task deadline, payment, collection, reminder or alert. */
export function AgendaRow({ item, today, onOpen, unread = false }) {
  const { settleDue } = useActions();
  const due = KINDS[item.type];
  const tone = item.stage === 'overdue' ? 'red' : item.stage === 'today' || item.stage === 'alert' || item.stage === 'todo' ? 'amber' : item.type === 'collection' ? 'green' : 'blue';
  return (
    <div className={`agenda-row ${unread ? 'unread' : ''}`}>
      <button type="button" className="agenda-main" onClick={() => onOpen(item)}>
        <span className={`agenda-ico ico ${tone}`} title={TYPE_LABEL[item.type]}><Icon name={TYPE_ICON[item.type]} size={16} /></span>
        <span className="agenda-text">
          <span className="agenda-title">{unread && <span className="unread-dot" aria-label="Unread" />}{item.title}</span>
          <span className="agenda-meta">
            <span className={item.stage === 'overdue' ? 'neg' : ''}>{whenLabel(item, today)}</span>
            {' · '}{TYPE_LABEL[item.type]}{item.recurrence && item.recurrence !== 'none' ? ` (${item.recurrence})` : ''}
            {item.context ? ` · ${item.context}` : ''}
          </span>
        </span>
        {item.amount != null && (
          <span className={`agenda-amount num ${item.type === 'collection' ? 'pos' : ''}`}>
            {money(item.amount)}{item.type === 'budget' && <small className="muted"> of {money(item.budget)}</small>}
          </span>
        )}
      </button>
      {due && <button type="button" className="btn sm agenda-act" onClick={() => settleDue(item.id, item.type)}><Icon name="check" size={14} /> {due.done}</button>}
    </div>
  );
}
