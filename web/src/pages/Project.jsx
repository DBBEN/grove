import { useMemo, useRef, useState } from 'react';
import { api } from '../api.js';
import { navigate, setQuery, useConfig, useData, useFetch, useToast, useActions } from '../store.jsx';
import {
  Badge, Empty, EmojiPicker, Field, Icon, Loading, Menu, Modal, PriorityBadge, Progress, PROJECT_COLORS, CATEGORIES, Seg, Spinner, StatusDot,
  dueInfo, fmtDate, money, PRIORITIES,
} from '../ui.jsx';
import TaskDrawer from './TaskDrawer.jsx';
import { AiUnavailable, DraftTasks, fromDraft, toDraft } from './AiDraft.jsx';

// ---- task card ----------------------------------------------------------------------------
function TaskCard({ t, today, dragging, onOpen, onDragStart, onDragEnd }) {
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

function Column({ status, tasks, today, dragId, setDragId, onOpen, onMove, onAdd, onEditStatus }) {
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

// ---- list view ----------------------------------------------------------------------------
function ListView({ tasks, statuses, today, onOpen, onPatch }) {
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
        <table className="t">
          <thead><tr><th style={{ width: 40 }} /><th>Task</th><th>Status</th><th>Priority</th><th>Due</th><th>Labels</th></tr></thead>
          <tbody>
            {rows.map((t) => {
              const isDone = t.status_category === 'done';
              const due = dueInfo(t.due_date, today, isDone);
              return (
                <tr key={t.id}>
                  <td>
                    <button className={`check ${isDone ? 'on' : ''}`} onClick={() => onPatch(t.id, { status: isDone ? todoKey : doneKey })} aria-label="Toggle done"><Icon name="check" size={11} /></button>
                  </td>
                  <td className="clickable" onClick={() => onOpen(t.id)} style={isDone ? { color: 'hsl(var(--muted-foreground))', textDecoration: 'line-through' } : { fontWeight: 500 }}>
                    {t.title}
                    {t.checklist_total > 0 && <span className="faint" style={{ marginLeft: 8, fontWeight: 400 }}>{t.checklist_done}/{t.checklist_total}</span>}
                  </td>
                  <td>
                    <select className="select" style={{ width: 130, padding: '4px 8px' }} value={t.status} onChange={(e) => onPatch(t.id, { status: e.target.value })} aria-label="Status">
                      {statuses.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
                    </select>
                  </td>
                  <td><PriorityBadge p={t.priority} /></td>
                  <td>{due && <span className={`chip ${due.tone === 'muted' ? '' : due.tone}`}>{due.label}</span>}</td>
                  <td><div className="row wrap" style={{ gap: 4 }}>{t.labels.map((l) => <Badge key={l}>{l}</Badge>)}</div></td>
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

// ---- dialogs --------------------------------------------------------------------------------
function EditProject({ project, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: project.name, emoji: project.emoji, color: project.color, description: project.description, status: project.status });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    try { await api.patch(`/projects/${project.id}`, f); onSaved(); } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <Modal title="Edit project" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={!f.name.trim()}>Save</button></>}>
      <div className="form-grid">
        <Field label="Name" className="full">
          <div className="row">
            <EmojiPicker value={f.emoji} onChange={(emoji) => set({ emoji })} label="Project icon" />
            <input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
          </div>
        </Field>
        <Field label="Description" className="full"><textarea className="textarea" value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Status">
          <select className="select" value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option><option value="archived">Archived</option>
          </select>
        </Field>
        <Field label="Color">
          <div className="swatches">{PROJECT_COLORS.map((c) => <button key={c} type="button" className={`swatch ${f.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ color: c })} aria-label={c} />)}</div>
        </Field>
      </div>
    </Modal>
  );
}

function StatusModal({ project, status, onClose, onSaved }) {
  const toast = useToast();
  const isNew = !status;
  const [name, setName] = useState(status?.name ?? '');
  const [category, setCategory] = useState(status?.category ?? 'active');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const others = project.statuses.filter((s) => s.key !== status?.key);
  const [moveTo, setMoveTo] = useState((others.find((s) => s.category === status?.category) ?? others[0])?.key ?? '');
  const idx = project.statuses.findIndex((s) => s.key === status?.key);
  const base = `/projects/${project.id}/statuses`;

  const run = async (fn, msg) => {
    setBusy(true);
    try { await fn(); if (msg) toast(msg); onSaved(); } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };
  const save = (e) => {
    e?.preventDefault();
    if (!name.trim()) return;
    run(() => (isNew ? api.post(base, { name, category }) : api.patch(`${base}/${status.key}`, { name, category })), isNew ? `Added “${name.trim()}”` : 'Status updated');
  };
  const shift = (d) => {
    const keys = project.statuses.map((s) => s.key);
    [keys[idx], keys[idx + d]] = [keys[idx + d], keys[idx]];
    run(() => api.put(`${base}/order`, { keys }));
  };
  const remove = () => run(() => api.del(`${base}/${status.key}${status.task_count ? `?move_to=${encodeURIComponent(moveTo)}` : ''}`), `Deleted “${status.name}”`);
  const lastDone = status?.category === 'done' && project.statuses.filter((s) => s.category === 'done').length === 1;
  const onlyOne = others.length === 0;

  return (
    <Modal
      title={isNew ? 'Add status' : 'Edit status'}
      onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={busy || !name.trim()}>{isNew ? 'Add status' : 'Save'}</button></>}
    >
      <form className="stack" onSubmit={save} style={{ gap: 16 }}>
        <Field label="Name"><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="e.g. In Review, Blocked, Testing" autoFocus /></Field>
        <Field label="Type" hint="What this status means. “Done” statuses count tasks as complete.">
          <select className="select" value={category} onChange={(e) => setCategory(e.target.value)} disabled={lastDone}>
            {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label} · {c.hint}</option>)}
          </select>
          {lastDone && <span className="field-hint">This is the project's only Done status, so its type can't change.</span>}
        </Field>
        {!isNew && (
          <>
            <div className="row">
              <span className="field-label" style={{ flex: 1 }}>Position</span>
              <button type="button" className="btn sm" onClick={() => shift(-1)} disabled={busy || idx <= 0}><Icon name="chevronLeft" size={14} /> Move left</button>
              <button type="button" className="btn sm" onClick={() => shift(1)} disabled={busy || idx >= project.statuses.length - 1}>Move right <Icon name="chevronRight" size={14} /></button>
            </div>
            <div className="danger-zone">
              <div className="row">
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 500 }}>Delete status</div>
                  <div className="muted" style={{ fontSize: 13 }}>{lastDone ? "Can't delete the project's only Done status." : onlyOne ? "Can't delete the only status." : status.task_count ? `${status.task_count} task${status.task_count === 1 ? '' : 's'} will be moved.` : 'No tasks use this status.'}</div>
                </div>
                {!confirmDel && <button type="button" className="btn sm danger" disabled={busy || lastDone || onlyOne} onClick={() => setConfirmDel(true)}><Icon name="trash" size={14} /> Delete</button>}
              </div>
              {confirmDel && (
                <div className="stack" style={{ gap: 10 }}>
                  {status.task_count > 0 && (
                    <Field label="Move its tasks to">
                      <select className="select" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                        {others.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}
                      </select>
                    </Field>
                  )}
                  <div className="row">
                    <button type="button" className="btn sm danger solid" disabled={busy} onClick={remove}>Delete “{status.name}”</button>
                    <button type="button" className="btn sm" onClick={() => setConfirmDel(false)}>Keep it</button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </form>
    </Modal>
  );
}

function SuggestTasks({ project, onClose, onAdded }) {
  const { ai } = useConfig();
  const toast = useToast();
  const [instruction, setInstruction] = useState('');
  const [tasks, setTasks] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const go = async () => {
    setBusy(true);
    try { setTasks(toDraft((await api.post(`/projects/${project.id}/ai/suggest-tasks`, { instruction })).tasks)); }
    catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const add = async () => {
    setAdding(true);
    const picked = fromDraft(tasks);
    try {
      for (const t of picked) await api.post(`/projects/${project.id}/tasks`, t);
      toast(`Added ${picked.length} tasks`);
      onAdded();
    } catch (e) { toast(e.message, 'err'); setAdding(false); }
  };
  const n = tasks ? tasks.filter((t) => t.selected).length : 0;
  return (
    <Modal
      title={`Suggest tasks for ${project.name}`} wide onClose={onClose}
      footer={tasks && <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!n || adding} onClick={add}>Add {n} task{n === 1 ? '' : 's'}</button></>}
    >
      <div className="stack">
        {!ai.enabled && <AiUnavailable />}
        {ai.enabled && (
          <>
            <Field label="Anything specific? (optional)" hint="Leave empty for general next steps based on the current tasks.">
              <input className="input" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="e.g. what do I need for manufacturing and testing?" onKeyDown={(e) => e.key === 'Enter' && !busy && go()} />
            </Field>
            <div><button className="btn ai" onClick={go} disabled={busy}>{busy ? <Spinner /> : <Icon name="sparkles" size={16} />} {tasks ? 'Regenerate' : 'Suggest tasks'}</button></div>
          </>
        )}
        {tasks && <DraftTasks tasks={tasks} setTasks={setTasks} />}
      </div>
    </Modal>
  );
}

function ProjectSpending({ projectId }) {
  const { data } = useFetch(`/finance/entries?project_id=${projectId}&limit=100`);
  const { editTransaction } = useActions();
  const entries = data?.entries ?? [];
  const spent = entries.reduce((s, e) => s + e.lines.filter((l) => l.account_type === 'expense').reduce((a, l) => a + l.debit - l.credit, 0), 0);
  if (!entries.length) return null;
  return (
    <div className="card mt">
      <div className="card-head"><h3>Project spending</h3><strong className="num">{money(spent)}</strong></div>
      <div className="card-body">
        {entries.slice(0, 8).map((e) => (
          <div key={e.id} className="list-row link" onClick={() => editTransaction(e)}>
            <div className="grow"><div className="t">{e.description || e.lines.map((l) => l.account_name).join(' / ')}</div><div className="muted" style={{ fontSize: 12.5 }}>{fmtDate(e.date)}</div></div>
            <span className="num">{money(e.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---- page ------------------------------------------------------------------------------------
export default function Project({ id, route }) {
  const { data: p, error } = useFetch(`/projects/${id}`);
  const { today } = useConfig();
  const { bump } = useData();
  const toast = useToast();
  const { newTransaction } = useActions();
  const [dragId, setDragId] = useState(null);
  const [editing, setEditing] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [statusEdit, setStatusEdit] = useState(null); // null | 'new' | status object
  const view = route.query.get('view') || localStorage.getItem('grove-view') || 'board';
  const taskId = route.query.get('task') ? Number(route.query.get('task')) : null;
  const setView = (v) => { localStorage.setItem('grove-view', v); setQuery({ view: v }); };

  const byStatus = useMemo(() => {
    const m = Object.fromEntries((p?.statuses ?? []).map((s) => [s.key, []]));
    (p?.tasks ?? []).forEach((t) => m[t.status]?.push(t));
    return m;
  }, [p]);

  if (error?.status === 404) return <Empty icon="folder" title="Project not found">It may have been deleted. <a href="#/">Back to dashboard</a></Empty>;
  if (!p) return <Loading error={error} />;

  const wrap = (fn) => async (...a) => { try { await fn(...a); bump(); } catch (e) { toast(e.message, 'err'); } };
  const move = wrap((tid, status, index) => api.post(`/tasks/${tid}/move`, { status, index }));
  const add = wrap((status, title) => api.post(`/projects/${id}/tasks`, { title, status }));
  const patch = wrap((tid, body) => api.patch(`/tasks/${tid}`, body));
  const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;

  const del = async () => {
    if (!confirm(`Delete “${p.name}” and all ${p.task_count} of its tasks? This cannot be undone.`)) return;
    try { await api.del(`/projects/${id}`); bump(); navigate('/'); toast('Project deleted'); } catch (e) { toast(e.message, 'err'); }
  };
  const setStatus = wrap((status) => api.patch(`/projects/${id}`, { status }));
  const newTask = async () => {
    try {
      const t = await api.post(`/projects/${id}/tasks`, { title: 'New task' });
      bump();
      setQuery({ task: t.id });
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <div className="titles">
          <div className="proj-title">
            <div className="proj-emoji" style={{ background: `${p.color}22` }}>{p.emoji}</div>
            <div>
              <h1>{p.name}</h1>
              {p.status !== 'active' && <Badge tone={p.status === 'completed' ? 'income' : ''}>{p.status}</Badge>}
            </div>
          </div>
          {p.description && <p className="sub" style={{ maxWidth: 720 }}>{p.description}</p>}
          <div className="row" style={{ marginTop: 12, maxWidth: 420 }}>
            <Progress value={pct} tone={pct === 100 ? 'green' : ''} />
            <span className="muted num" style={{ whiteSpace: 'nowrap' }}>{p.done_count}/{p.task_count} · {pct}%</span>
            {p.overdue_count > 0 && <span className="chip danger">{p.overdue_count} overdue</span>}
          </div>
        </div>
        <div className="actions">
          <Seg value={view} onChange={setView} options={[{ id: 'board', label: 'Board', icon: 'board' }, { id: 'list', label: 'List', icon: 'list' }]} />
          <button className="btn ai" onClick={() => setSuggesting(true)}><Icon name="sparkles" size={16} /> Suggest tasks</button>
          <button className="btn primary" onClick={newTask}><Icon name="plus" size={16} /> New task</button>
          <Menu items={[
            { label: 'Edit project', icon: 'edit', onClick: () => setEditing(true) },
            { label: 'Log expense for project', icon: 'wallet', onClick: () => newTransaction({ type: 'expense', project_id: id }) },
            p.status !== 'completed' && { label: 'Mark completed', icon: 'checkCircle', onClick: () => setStatus('completed') },
            p.status !== 'archived' ? { label: 'Archive', icon: 'folder', onClick: () => setStatus('archived') } : { label: 'Unarchive', icon: 'undo', onClick: () => setStatus('active') },
            { label: 'Delete project', icon: 'trash', danger: true, onClick: del },
          ]} />
        </div>
      </div>

      {view === 'board' ? (
        <div className="board">
          {p.statuses.map((s) => (
            <Column key={s.key} status={s} tasks={byStatus[s.key] ?? []} today={today} dragId={dragId} setDragId={setDragId}
              onOpen={(tid) => setQuery({ task: tid })} onMove={move} onAdd={add} onEditStatus={() => setStatusEdit(s)} />
          ))}
          <button className="col-add" onClick={() => setStatusEdit('new')}><Icon name="plus" size={16} /> Add status</button>
        </div>
      ) : (
        <ListView tasks={p.tasks} statuses={p.statuses} today={today} onOpen={(tid) => setQuery({ task: tid })} onPatch={patch} />
      )}

      {p.tasks.length === 0 && (
        <div className="card mt"><Empty icon="board" title="No tasks yet">Use the + on a column to add one, or let AI suggest a starting set.</Empty></div>
      )}

      <ProjectSpending projectId={id} />

      {taskId && <TaskDrawer taskId={taskId} onClose={() => setQuery({ task: null })} />}
      {statusEdit && <StatusModal project={p} status={statusEdit === 'new' ? null : statusEdit} onClose={() => setStatusEdit(null)} onSaved={() => { setStatusEdit(null); bump(); }} />}
      {editing && <EditProject project={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); bump(); }} />}
      {suggesting && <SuggestTasks project={p} onClose={() => setSuggesting(false)} onAdded={() => { setSuggesting(false); bump(); }} />}
    </>
  );
}
