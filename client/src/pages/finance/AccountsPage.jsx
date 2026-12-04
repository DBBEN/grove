import { Fragment, useState } from 'react';
import { api } from '../../api/client.js';
import { useData, useToast } from '../../context/AppProviders.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { money } from '../../lib/format.js';
import { AccountModal } from '../../components/finance/AccountModal.jsx';
import { OpeningModal } from '../../components/finance/OpeningModal.jsx';
import { ACCOUNT_TYPE_LABEL, TYPE_ORDER } from '../../components/finance/common.jsx';
import { Badge, Icon, Loading, Menu } from '../../components/ui/index.js';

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
        <table className="t cards t-accounts">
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
                      <td className="muted num c-code">{a.code}</td>
                      <td className="c-name">
                        <a href={`#/finance/ledger?account=${a.id}`} style={{ color: 'inherit', fontWeight: 550 }}>{a.name}</a>
                        {a.archived && <Badge className="" tone="void"> archived</Badge>}
                        {a.description && <div className="muted" style={{ fontSize: 12.5 }}>{a.description}</div>}
                      </td>
                      <td className="r num c-bal">{money(a.balance)}</td>
                      <td className="r c-menu">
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
