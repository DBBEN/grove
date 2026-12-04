import { useEffect, useState } from 'react';
import { api } from '../../api/client.js';
import { useData, useToast } from '../../context/AppProviders.jsx';
import { useConfig } from '../../context/config.js';
import { useFetch } from '../../hooks/useFetch.js';
import { KINDS } from '../../lib/dues.js';
import { fmtDate } from '../../lib/format.js';
import { AccountSelect } from '../finance/common.jsx';
import { Field, Loading, Modal } from '../ui/index.js';

/** Confirm a payment or collection, optionally posting it to the ledger. */
export function SettleModal({ id, onClose }) {
  const { today } = useConfig();
  const { bump } = useData();
  const toast = useToast();
  const { data: due, error } = useFetch(`/dues/${id}`);
  const { data: accounts } = useFetch('/finance/accounts');
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (p) => setF((x) => ({ ...x, ...p }));

  useEffect(() => {
    if (!due || !accounts || f) return;
    const byCode = (c) => accounts.find((a) => a.code === c)?.id ?? '';
    setF({ amount: due.amount ?? '', date: today, record: true, category: due.category_id ?? byCode(KINDS[due.kind].fallbackCategory), account: due.account_id ?? byCode('1000') });
  }, [due, accounts, f, today]);

  if (!f) return <Modal title="Confirm" onClose={onClose}><Loading error={error} /></Modal>;

  const kind = KINDS[due.kind];
  const amountOk = f.amount === '' ? !f.record : Number(String(f.amount).replace(/,/g, '')) > 0;
  const ok = f.date && amountOk && (!f.record || (f.category && f.account)) && !busy;
  const save = async () => {
    if (!ok) return;
    setBusy(true);
    try {
      const r = await api.post(`/dues/${id}/settle`, { amount: String(f.amount), date: f.date, record: f.record, category: Number(f.category) || undefined, account: Number(f.account) || undefined });
      toast(`${kind.done}${r.next ? ` · next on ${fmtDate(r.next.due_date, today)}` : ''}`);
      bump();
      onClose();
    } catch (e) { toast(e.message, 'err'); setBusy(false); }
  };

  return (
    <Modal title={`${kind.verb}: ${due.title}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!ok} onClick={save}>{kind.verb}</button></>}>
      <div className="stack">
        <div className="form-grid">
          <Field label="Amount"><input className="input money num" inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></Field>
          <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
        </div>
        <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={f.record} onChange={(e) => set({ record: e.target.checked })} /> Also record it in the ledger</label>
        {f.record && (
          <div className="form-grid">
            <Field label="Category"><AccountSelect accounts={accounts} types={kind.categoryTypes} value={f.category} onChange={(v) => set({ category: v })} /></Field>
            <Field label={kind.account}><AccountSelect accounts={accounts} types={['asset', 'liability']} value={f.account} onChange={(v) => set({ account: v })} /></Field>
          </div>
        )}
        {!f.record && <p className="muted" style={{ fontSize: 13 }}>Use this if you already entered the transaction.</p>}
      </div>
    </Modal>
  );
}
