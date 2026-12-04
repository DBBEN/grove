import { useMemo, useState } from 'react';
import TaskDrawer from '../components/projects/TaskDrawer.jsx';
import { api } from '../api/client.js';
import { useData, useToast } from '../context/AppProviders.jsx';
import { useActions } from '../context/actions.js';
import { useConfig } from '../context/config.js';
import { useFetch } from '../hooks/useFetch.js';
import { navigate, setQuery } from '../lib/router.js';
import { BoardColumn } from '../components/projects/BoardColumn.jsx';
import { EditProjectModal } from '../components/projects/EditProjectModal.jsx';
import { ListView } from '../components/projects/ListView.jsx';
import { ProjectSpending } from '../components/projects/ProjectSpending.jsx';
import { StatusModal } from '../components/projects/StatusModal.jsx';
import { SuggestTasksModal } from '../components/projects/SuggestTasksModal.jsx';
import { Badge, Empty, Icon, Loading, Menu, Progress, Seg } from '../components/ui/index.js';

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
            <BoardColumn key={s.key} status={s} tasks={byStatus[s.key] ?? []} today={today} dragId={dragId} setDragId={setDragId}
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
      {editing && <EditProjectModal project={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); bump(); }} />}
      {suggesting && <SuggestTasksModal project={p} onClose={() => setSuggesting(false)} onAdded={() => { setSuggesting(false); bump(); }} />}
    </>
  );
}
