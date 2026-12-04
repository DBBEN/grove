import { useRef, useState } from 'react';
import { TaskCard } from './TaskCard.jsx';
import { Icon, StatusDot } from '../ui/index.js';

export function BoardColumn({ status, tasks, today, dragId, setDragId, onOpen, onMove, onAdd, onEditStatus }) {
  const ref = useRef(null);
  const [over, setOver] = useState(false);
  const [at, setAt] = useState(null);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');

  const index = (e) => {
    const cards = [...ref.current.querySelectorAll('.tcard:not(.dragging)')];
    for (let i = 0; i < cards.length; i++) {
      const r = cards[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) return i;
    }
    return cards.length;
  };
  const visible = tasks.filter((t) => t.id !== dragId);

  const submit = async (e) => {
    e.preventDefault();
    const v = title.trim();
    if (!v) return setAdding(false);
    await onAdd(status.key, v);
    setTitle('');
  };

  return (
    <div
      ref={ref}
      className={`col ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setOver(true); setAt(index(e)); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) { setOver(false); setAt(null); } }}
      onDrop={(e) => {
        e.preventDefault();
        const id = Number(e.dataTransfer.getData('text/plain'));
        const i = index(e);
        setOver(false); setAt(null); setDragId(null);
        if (id) onMove(id, status.key, i);
      }}
    >
      <div className="col-head">
        <StatusDot category={status.category} /> {status.name} <span className="n">{tasks.length}</span>
        <button className="icon-btn more" onClick={onEditStatus} aria-label={`Edit status ${status.name}`} title="Edit status"><Icon name="more" size={16} /></button>
        <button className="icon-btn add" onClick={() => setAdding(true)} aria-label={`Add task to ${status.name}`}><Icon name="plus" size={16} /></button>
      </div>
      {visible.map((t, i) => (
        <div key={t.id}>
          {over && at === i && <div className="drop-line" />}
          <TaskCard t={t} today={today} dragging={false} onOpen={onOpen} onDragStart={setDragId} onDragEnd={() => setDragId(null)} />
        </div>
      ))}
      {over && at === visible.length && <div className="drop-line" />}
      {tasks.filter((t) => t.id === dragId).map((t) => (
        <TaskCard key={t.id} t={t} today={today} dragging onOpen={onOpen} onDragStart={setDragId} onDragEnd={() => setDragId(null)} />
      ))}
      {adding && (
        <form onSubmit={submit} className="quick-add">
          <input className="input" autoFocus placeholder="Task title, then Enter" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => !title.trim() && setAdding(false)} onKeyDown={(e) => e.key === 'Escape' && setAdding(false)} />
        </form>
      )}
    </div>
  );
}
