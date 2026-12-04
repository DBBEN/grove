import { useEffect, useRef, useState } from 'react';
import { api } from '../../api/client.js';
import { useData, useToast } from '../../context/AppProviders.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { PRIORITIES } from '../../lib/constants.js';
import { fmtDateTime } from '../../lib/format.js';
import { Badge, Drawer, Icon, Loading, Progress } from '../ui/index.js';

export default function TaskDrawer({ taskId, onClose }) {
  const { data: task, error } = useFetch(`/tasks/${taskId}`);
  const { data: projects } = useFetch('/projects');
  const { bump } = useData();
  const toast = useToast();
  const [f, setF] = useState(null);
  const [newItem, setNewItem] = useState('');
  const [newNote, setNewNote] = useState('');
  const titleRef = useRef(null);
  const { data: statuses } = useFetch(f?.project_id ? `/projects/${f.project_id}/statuses` : null);

  // initialise the editable copy once per task
  useEffect(() => {
    if (task && (!f || f.id !== task.id)) {
      setF({ id: task.id, title: task.title, description: task.description, status: task.status, priority: task.priority, due_date: task.due_date ?? '', labels: task.labels.join(', '), project_id: task.project_id });
      if (task.title === 'New task') setTimeout(() => titleRef.current?.select(), 50);
    }
  }, [task, f]);

  if (error) return <Drawer onClose={onClose}><div className="drawer-body"><Loading error={error} /></div></Drawer>;
  if (!task || !f) return <Drawer onClose={onClose}><div className="drawer-body"><Loading /></div></Drawer>;

  const run = async (fn) => {
    try { await fn(); bump(); } catch (e) { toast(e.message, 'err'); }
  };
  const save = (patch) => run(async () => {
    setF((x) => ({ ...x, ...patch }));
    const body = { ...patch };
    if ('labels' in body) body.labels = body.labels.split(',').map((s) => s.trim()).filter(Boolean);
    if ('due_date' in body) body.due_date = body.due_date || null;
    const updated = await api.patch(`/tasks/${task.id}`, body);
    // Statuses are per project: a project change re-maps the status server-side.
    if ('project_id' in patch) setF((x) => ({ ...x, status: updated.status }));
  });
  const blurSave = (key, serverVal) => (e) => {
    const v = e.target.value;
    if (key === 'title' && !v.trim()) return setF((x) => ({ ...x, title: task.title }));
    if (v !== serverVal) save({ [key]: v });
  };

  const done = task.checklist.filter((c) => c.done).length;
  const del = async () => {
    if (!confirm(`Delete task “${task.title}”?`)) return;
    await run(async () => { await api.del(`/tasks/${task.id}`); onClose(); toast('Task deleted'); });
  };
  const addItem = (e) => {
    e.preventDefault();
    const text = newItem.trim();
    if (!text) return;
    setNewItem('');
    run(() => api.post(`/tasks/${task.id}/checklist`, { text }));
  };
  const addNote = (e) => {
    e.preventDefault();
    const body = newNote.trim();
    if (!body) return;
    setNewNote('');
    run(() => api.post(`/tasks/${task.id}/notes`, { body }));
  };

  return (
    <Drawer onClose={onClose}>
      <div className="drawer-body">
        <div>
          <div className="row" style={{ marginBottom: 8, color: 'hsl(var(--muted-foreground))', fontSize: 13 }}>
            <span>{task.project_emoji}</span> <span>{task.project_name}</span> <span className="faint">· #{task.id}</span>
          </div>
          <input
            ref={titleRef} className="input bare title-input" value={f.title} maxLength={200}
            onChange={(e) => setF({ ...f, title: e.target.value })} onBlur={blurSave('title', task.title)}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} aria-label="Task title"
          />
        </div>

        <div className="props">
          <div className="k"><Icon name="board" size={15} /> Status</div>
          <select className="select" value={f.status} onChange={(e) => save({ status: e.target.value })}>
            {(statuses ?? [{ key: task.status, name: task.status_name ?? task.status }]).map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
          </select>

          <div className="k"><Icon name="alert" size={15} /> Priority</div>
          <select className="select" value={f.priority} onChange={(e) => save({ priority: e.target.value })}>
            {PRIORITIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>

          <div className="k"><Icon name="calendar" size={15} /> Due date</div>
          <div className="row">
            <input className="input" type="date" value={f.due_date} onChange={(e) => save({ due_date: e.target.value })} />
            {f.due_date && <button className="icon-btn" onClick={() => save({ due_date: '' })} aria-label="Clear due date"><Icon name="x" size={16} /></button>}
          </div>

          <div className="k"><Icon name="tag" size={15} /> Labels</div>
          <input className="input" placeholder="comma, separated" value={f.labels} onChange={(e) => setF({ ...f, labels: e.target.value })} onBlur={blurSave('labels', task.labels.join(', '))} />

          <div className="k"><Icon name="folder" size={15} /> Project</div>
          <select className="select" value={f.project_id} onChange={(e) => save({ project_id: Number(e.target.value) })}>
            {(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}
          </select>
        </div>

        <div>
          <div className="section-title">Details</div>
          <textarea
            className="textarea" style={{ minHeight: 120 }} placeholder="Add details, links, specs, acceptance criteria…"
            value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} onBlur={blurSave('description', task.description)}
          />
        </div>

        <div>
          <div className="section-title">
            Checklist {task.checklist.length > 0 && <span style={{ marginLeft: 'auto', textTransform: 'none', letterSpacing: 0 }}>{done}/{task.checklist.length}</span>}
          </div>
          {task.checklist.length > 0 && <div style={{ marginBottom: 8 }}><Progress value={(done / task.checklist.length) * 100} tone={done === task.checklist.length ? 'green' : ''} /></div>}
          {task.checklist.map((c) => (
            <div key={c.id} className={`cl-item ${c.done ? 'done' : ''}`}>
              <button className={`check sq ${c.done ? 'on' : ''}`} onClick={() => run(() => api.patch(`/checklist/${c.id}`, { done: !c.done }))} aria-label={c.done ? 'Mark not done' : 'Mark done'}><Icon name="check" size={11} /></button>
              <input
                className="input bare" defaultValue={c.text} key={`${c.id}-${c.text}`} aria-label="Checklist item"
                onBlur={(e) => e.target.value.trim() && e.target.value !== c.text && run(() => api.patch(`/checklist/${c.id}`, { text: e.target.value }))}
                onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              />
              <button className="icon-btn rm" onClick={() => run(() => api.del(`/checklist/${c.id}`))} aria-label="Remove item"><Icon name="x" size={15} /></button>
            </div>
          ))}
          <form onSubmit={addItem} className="row" style={{ marginTop: 6 }}>
            <input className="input" placeholder="Add a step…" value={newItem} onChange={(e) => setNewItem(e.target.value)} />
            <button className="btn" disabled={!newItem.trim()}>Add</button>
          </form>
        </div>

        <div>
          <div className="section-title">Notes & activity</div>
          <form onSubmit={addNote} className="stack" style={{ gap: 8, marginBottom: 12 }}>
            <textarea className="textarea" style={{ minHeight: 64 }} placeholder="Write a note…" value={newNote} onChange={(e) => setNewNote(e.target.value)} />
            <div><button className="btn" disabled={!newNote.trim()}>Add note</button></div>
          </form>
          {task.notes.map((n) => (
            <div key={n.id} className="note">
              <div className="who">
                {n.author === 'dave' ? <strong>You</strong> : <Badge tone="ai">{n.author}</Badge>}
                <span>{fmtDateTime(n.created_at)}</span>
                <button className="icon-btn" style={{ marginLeft: 'auto', width: 24, height: 24 }} onClick={() => run(() => api.del(`/notes/${n.id}`))} aria-label="Delete note"><Icon name="trash" size={14} /></button>
              </div>
              <div className="body">{n.body}</div>
            </div>
          ))}
        </div>

        <div className="row muted" style={{ fontSize: 12.5, borderTop: '1px solid hsl(var(--border))', paddingTop: 14 }}>
          <span>Created {fmtDateTime(task.created_at)}</span>
          {task.completed_at && <span>· Completed {fmtDateTime(task.completed_at)}</span>}
          <span className="spacer" />
          <button className="btn danger sm" onClick={del}><Icon name="trash" size={14} /> Delete task</button>
        </div>
      </div>
    </Drawer>
  );
}
