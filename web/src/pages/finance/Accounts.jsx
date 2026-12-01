import { Fragment, useState } from 'react';
import { api } from '../../api.js';
import { useConfig, useData, useFetch, useToast } from '../../store.jsx';
import { Badge, Field, Icon, Loading, Menu, Modal, money } from '../../ui.jsx';
import { ACCOUNT_TYPE_LABEL, TYPE_ORDER } from './common.jsx';

function AccountModal({ account, onClose, onSaved }) {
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

function OpeningModal({ account, onClose, onSaved }) {
  const { today } = useConfig();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const save = async () => {
    try {
      await api.post('/finance/entries', { type: 'opening', account: account.id, amount: Number(amount), date, description: `Opening balance: ${account.name}` });
      onSaved();
    } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <Modal title={`Opening balance · ${account.name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!(Number(amount) > 0)} onClick={save}>Post</button></>}>
      <p className="muted" style={{ marginBottom: 14 }}>
        Posts a balanced entry against “Opening Balances” equity, so the balance sheet stays in balance.
        {account.type === 'liability' ? ' Enter the amount you currently owe.' : ' Enter what this account holds right now.'}
      </p>
      <div className="form-grid">
        <Field label="Amount"><input className="input money num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus placeholder="0.00" /></Field>
        <Field label="As of"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}

export default function Accounts() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: accounts, error } = useFetch(`/finance/accounts${showArchived ? '?all=1' : ''}`);
  const { bump } = useData();
  const toast = useToast();
  const [modal, setModal] = useState(null);
  if (!accounts) return <Loading error={error} />;

  const done = () => { setModal(null); bump(); };
  const archive = async (a) => {
    try { await api.patch(`/finance/accounts/${a.id}`, { archived: !a.archived }); bump(); } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>Chart of accounts</h1><p className="sub">Assets and liabilities hold your money; income and expense accounts are your categories.</p></div>
        <div className="actions">
          <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Show archived</label>
          <button className="btn primary" onClick={() => setModal({ kind: 'edit' })}><Icon name="plus" size={16} /> New account</button>
        </div>
      </div>
      <div className="card table-wrap">
        <table className="t">
          <thead><tr><th style={{ width: 90 }}>Code</th><th>Account</th><th className="r">Balance</th><th style={{ width: 50 }} /></tr></thead>
          <tbody>
            {TYPE_ORDER.map((type) => {
              const list = accounts.filter((a) => a.type === type);
              if (!list.length) return null;
              const total = list.reduce((s, a) => s + Math.round(a.balance * 100), 0) / 100;
              return (
                <Fragment key={type}>
                  <tr className="group"><td colSpan={2}>{ACCOUNT_TYPE_LABEL[type]}</td><td className="r num">{money(total)}</td><td /></tr>
                  {list.map((a) => (
                    <tr key={a.id} style={a.archived ? { opacity: 0.55 } : undefined}>
                      <td className="muted num">{a.code}</td>
                      <td>
                        <a href={`#/finance/ledger?account=${a.id}`} style={{ color: 'inherit', fontWeight: 550 }}>{a.name}</a>
                        {a.archived && <Badge className="" tone="void"> archived</Badge>}
                        {a.description && <div className="muted" style={{ fontSize: 12.5 }}>{a.description}</div>}
                      </td>
                      <td className="r num">{money(a.balance)}</td>
                      <td className="r">
                        <Menu items={[
                          { label: 'View ledger', icon: 'book', onClick: () => { window.location.hash = `/finance/ledger?account=${a.id}`; } },
                          (a.type === 'asset' || a.type === 'liability') && { label: 'Set opening balance', icon: 'plus', onClick: () => setModal({ kind: 'opening', account: a }) },
                          { label: 'Rename / edit', icon: 'edit', onClick: () => setModal({ kind: 'edit', account: a }) },
                          { label: a.archived ? 'Restore' : 'Archive', icon: a.archived ? 'undo' : 'ban', onClick: () => archive(a) },
                        ]} />
                      </td>
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {modal?.kind === 'edit' && <AccountModal account={modal.account} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.kind === 'opening' && <OpeningModal account={modal.account} onClose={() => setModal(null)} onSaved={done} />}
    </>
  );
}
