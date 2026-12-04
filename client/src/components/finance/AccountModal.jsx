import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { TYPE_ORDER } from './common.jsx';
import { Field, Modal } from '../ui/index.js';

export function AccountModal({ account, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: account?.name ?? '', type: account?.type ?? 'expense', code: account?.code ?? '', description: account?.description ?? '' });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    try {
      if (account) await api.patch(`/finance/accounts/${account.id}`, { name: f.name, code: f.code, description: f.description });
      else await api.post('/finance/accounts', { ...f, code: f.code || undefined });
      onSaved();
    } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <Modal title={account ? 'Edit account' : 'New account'} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!f.name.trim()} onClick={save}>Save</button></>}>
      <div className="form-grid">
        <Field label="Name" className="full"><input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} /></Field>
        <Field label="Type" hint={account ? 'Type cannot be changed' : 'Expense = a spending category; Income = a source of money'}>
          <select className="select" value={f.type} disabled={!!account} onChange={(e) => set({ type: e.target.value })}>
            {TYPE_ORDER.map((t) => <option key={t} value={t}>{t[0].toUpperCase() + t.slice(1)}</option>)}
          </select>
        </Field>
        <Field label="Code" hint="Leave blank to auto-assign"><input className="input" value={f.code} onChange={(e) => set({ code: e.target.value })} maxLength={12} /></Field>
        <Field label="Description" className="full"><input className="input" value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={300} /></Field>
      </div>
    </Modal>
  );
}
