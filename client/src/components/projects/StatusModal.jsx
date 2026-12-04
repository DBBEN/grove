import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { CATEGORIES } from '../../lib/constants.js';
import { Field, Icon, Modal } from '../ui/index.js';

export function StatusModal({ project, status, onClose, onSaved }) {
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
