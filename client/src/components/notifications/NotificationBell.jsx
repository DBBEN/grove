import { useEffect, useRef, useState } from 'react';
import { useActions } from '../../context/actions.js';
import { navigate } from '../../lib/router.js';
import { Empty, Icon, Spinner } from '../ui/index.js';
import { AgendaRow } from './AgendaRow.jsx';

const GROUPS = [
  { stage: 'overdue', label: 'Overdue' },
  { stage: 'today', label: 'Today' },
  { stage: 'alert', label: 'Budget alerts' },
  { stage: 'soon', label: 'Coming up' },
  { stage: 'todo', label: 'Urgent, no date' },
];

export function NotificationBell({ feed, markRead, reload, route }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { editDue, newDue } = useActions();
  const unread = feed?.unread ?? 0;

  useEffect(() => { setOpen(false); }, [route.raw]);
  useEffect(() => {
    if (!open) return undefined;
    // Taps inside a dialog opened from the panel must not count as "outside".
    const outside = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', esc); };
  }, [open]);

  const toggle = () => { if (!open) reload(); setOpen(!open); };
  const openItem = (item) => {
    if (!item.read) markRead({ keys: [item.key] });
    setOpen(false);
    if (['payment', 'collection', 'reminder'].includes(item.type)) editDue(item.id);
    else navigate(item.link);
  };

  return (
    <div className="notif" ref={ref}>
      <button type="button" className="icon-btn notif-btn" onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications">
        <Icon name="bell" size={19} />
        {unread > 0 && <span className="notif-badge">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-head">
            <h2>Notifications</h2>
            <span className="spacer" />
            <button type="button" className="btn ghost sm" disabled={!unread} onClick={() => markRead({ all: true })}>Mark all read</button>
          </div>
          <div className="notif-body" onClickCapture={(e) => e.target.closest('.agenda-act') && setTimeout(() => setOpen(false))}>
            {!feed && <div className="center-pad"><Spinner /></div>}
            {feed && feed.items.length === 0 && <Empty icon="checkCircle" title="You're all caught up">Nothing overdue or due in the next {feed.window_days} days.</Empty>}
            {feed && GROUPS.map((g) => {
              const items = feed.items.filter((i) => i.stage === g.stage);
              if (!items.length) return null;
              return (
                <section key={g.stage}>
                  <h3 className="notif-group">{g.label} <span className="muted">{items.length}</span></h3>
                  {items.map((i) => <AgendaRow key={i.key} item={i} today={feed.today} unread={!i.read} onOpen={openItem} />)}
                </section>
              );
            })}
          </div>
          <div className="notif-foot">
            <button type="button" className="btn sm" onClick={() => { setOpen(false); newDue(); }}><Icon name="plus" size={14} /> Add</button>
            <span className="spacer" />
            <button type="button" className="btn sm primary" onClick={() => { setOpen(false); navigate('/upcoming'); }}>View all upcoming</button>
          </div>
        </div>
      )}
    </div>
  );
}
