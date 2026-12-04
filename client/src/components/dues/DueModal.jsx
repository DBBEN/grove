import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useData, useToast } from '../../context/AppProviders.jsx';
import { useActions } from '../../context/actions.js';
import { useConfig } from '../../context/config.js';
import { useFetch } from '../../hooks/useFetch.js';
import { KINDS, RECURRENCE } from '../../lib/dues.js';
import { fmtDate, money } from '../../lib/format.js';
import { AccountSelect } from '../finance/common.jsx';
import { Field, Icon, Loading, Modal, Seg } from '../ui/index.js';

const toForm = (d) => ({
  kind: d.kind, title: d.title, party: d.party, amount: d.amount ?? '', due_date: d.due_date, recurrence: d.recurrence,
  remind_days: d.remind_days ?? '', category: d.category_id ?? '', account: d.account_id ?? '', project_id: d.project_id ?? '', notes: d.notes,
});

/** Create (no id) or edit a scheduled payment, collection or reminder. */
export function DueModal({ id, preset, onClose }) {
  const { today } = useConfig();
  const { bump } = useData();
  const toast = useToast();
  const { settleDue } = useActions();
  const { data: due, error } = useFetch(id ? `/dues/${id}` : null);
  const { data: accounts } = useFetch('/finance/accounts');
  const { data: projects } = useFetch('/projects');
  const [f, setF] = useState(() => (id ? null : { kind: 'payment', title: '', party: '', amount: '', due_date: today, recurrence: 'none', remind_days: '', category: '', account: '', project_id: '', notes: '', ...preset }));
  const [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  useEffect(() => { if (due && !f) setF(toForm(due)); }, [due, f]);

  if (!f || !accounts || (id && !due)) return <Modal title="Scheduled item" onClose={onClose}><Loading error={error} /></Modal>;

  const kind = KINDS[f.kind];
  const closed = due && due.status !== 'open';
  const run = async (fn, message) => {
    setBusy(true);
    try { await fn(); toast(message); bump(); onClose(); } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };
  const body = () => ({
    ...f,
    amount: f.amount === '' ? null : String(f.amount),
    remind_days: f.remind_days === '' ? null : Number(f.remind_days),
    category: f.category ? Number(f.category) : null,
    account: f.account ? Number(f.account) : null,
    project_id: f.project_id ? Number(f.project_id) : null,
  });
  const canSave = f.title.trim() && f.due_date && !busy;
  const save = () => canSave && run(() => (id ? api.patch(`/dues/${id}`, body()) : api.post('/dues', body())), id ? 'Saved' : `${kind.label} scheduled`);
  const remove = () => confirm(`Delete “${due.title}”? Ledger entries are kept.`) && run(() => api.del(`/dues/${id}`), 'Deleted');
  const reopen = () => run(() => api.post(`/dues/${id}/reopen`), due.status === 'done' ? 'Undone' : 'Restored');

  const footer = (
    <>
      {id && <button className="btn danger" onClick={remove} disabled={busy}><Icon name="trash" size={15} /> Delete</button>}
      <span className="spacer" />
      {closed ? (
        <button className="btn primary" onClick={reopen} disabled={busy}><Icon name="undo" size={15} /> {due.status === 'done' ? 'Undo' : 'Restore'}</button>
      ) : (
        <>
          {id && <button className="btn" onClick={() => { onClose(); settleDue(id, due.kind); }}><Icon name="check" size={15} /> {KINDS[due.kind].verb}</button>}
          {!id && <button className="btn" onClick={onClose}>Cancel</button>}
          <button className="btn primary" disabled={!canSave} onClick={save}>Save</button>
        </>
      )}
    </>
  );

  if (closed) {
    return (
      <Modal title={due.title} onClose={onClose} footer={footer}>
        <p className="muted">
          {due.status === 'done' ? `${KINDS[due.kind].done} on ${fmtDate(due.settled_on)}${due.settled_amount != null ? ` · ${money(due.settled_amount)}` : ''}.` : 'This item was cancelled.'}
          {due.entry_id ? ' Undo also voids the ledger entry it posted.' : ''}
        </p>
      </Modal>
    );
  }

  return (
    <Modal title={id ? `Edit ${kind.label.toLowerCase()}` : 'Schedule'} onClose={onClose} footer={footer}>
      <div className="stack">
        <Seg value={f.kind} onChange={(k) => k !== f.kind && set({ kind: k, category: '' })} options={Object.entries(KINDS).map(([k, v]) => ({ id: k, label: v.label }))} />
        <div className="form-grid">
          <Field label="Title" className="full">
            <input className="input" value={f.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} placeholder={f.kind === 'payment' ? 'e.g. Internet bill' : f.kind === 'collection' ? 'e.g. Invoice for lift controller' : 'e.g. Renew motorcycle registration'} />
          </Field>
          <Field label={f.kind === 'collection' ? 'Expected on' : 'Due date'}><input className="input" type="date" value={f.due_date} onChange={(e) => set({ due_date: e.target.value })} /></Field>
          <Field label="Repeats">
            <select className="select" value={f.recurrence} onChange={(e) => set({ recurrence: e.target.value })}>
              {RECURRENCE.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
            </select>
          </Field>
          {f.kind !== 'reminder' && (
            <Field label="Amount" hint="Leave empty if it varies"><input className="input money num" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
          )}
          <Field label={kind.party}><input className="input" value={f.party} maxLength={120} onChange={(e) => set({ party: e.target.value })} /></Field>
          {f.kind !== 'reminder' && (
            <>
              <Field label="Category"><AccountSelect accounts={accounts} types={kind.categoryTypes} value={f.category} onChange={(v) => set({ category: v })} placeholder="Choose later" /></Field>
              <Field label={kind.account}><AccountSelect accounts={accounts} types={['asset', 'liability']} value={f.account} onChange={(v) => set({ account: v })} placeholder="Choose later" /></Field>
            </>
          )}
          <Field label="Remind me (days before)" hint="Empty uses the setting"><input className="input" type="number" inputMode="numeric" min="0" max="365" value={f.remind_days} onChange={(e) => set({ remind_days: e.target.value })} /></Field>
          <Field label="Project">
            <select className="select" value={f.project_id} onChange={(e) => set({ project_id: e.target.value })}>
              <option value="">None</option>
              {(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}
            </select>
          </Field>
          <Field label="Notes" className="full"><textarea className="textarea" style={{ minHeight: 64 }} value={f.notes} maxLength={2000} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
      </div>
    </Modal>
  );
}
