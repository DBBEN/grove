import { Fragment, useState } from 'react';
import { api, qs } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { useActions } from '../../context/actions.js';
import { useFetch } from '../../hooks/useFetch.js';
import { money } from '../../lib/format.js';
import { AccountSelect, Amount, EntryDate, flow, KindBadge, kindOf } from '../../components/finance/common.jsx';
import { Empty, Icon, Loading } from '../../components/ui/index.js';

const PAGE = 50;

function csv(rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return rows.map((r) => r.map(esc).join(',')).join('\n');
}

export default function Transactions({ route }) {
  const { newTransaction, editTransaction } = useActions();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [account, setAccount] = useState(route.query.get('account') ?? '');
  const [voided, setVoided] = useState(false);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState(() => new Set());
  const { data: accounts } = useFetch('/finance/accounts');

  const filters = { q, from, to, account, include_voided: voided };
  const { data, error } = useFetch(`/finance/entries${qs({ ...filters, limit: PAGE, offset: page * PAGE })}`);
  const reset = (fn) => (v) => { fn(v); setPage(0); };

  const toggle = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const exportCsv = async () => {
    try {
      const all = await api.get(`/finance/entries${qs({ ...filters, limit: 500 })}`);
      const rows = [['Entry', 'Date', 'Description', 'Payee', 'Project', 'Voided', 'Account code', 'Account', 'Debit', 'Credit', 'Memo']];
      for (const e of all.entries) for (const l of e.lines) rows.push([e.id, e.date, e.description, e.payee, e.project_name ?? '', e.voided ? 'yes' : '', l.account_code, l.account_name, l.debit || '', l.credit || '', l.memo]);
      const url = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: `grove-journal-${new Date().toISOString().slice(0, 10)}.csv` });
      a.click();
      URL.revokeObjectURL(url);
      toast(`Exported ${all.entries.length} entries${all.total > 500 ? ' (first 500)' : ''}`);
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>Transactions</h1><p className="sub">The journal: every entry is a balanced set of debits and credits.</p></div>
        <div className="actions">
          <button className="btn" onClick={exportCsv}><Icon name="download" size={16} /> Export CSV</button>
          <button className="btn primary" onClick={() => newTransaction()}><Icon name="plus" size={16} /> Add transaction</button>
        </div>
      </div>

      <div className="filters">
        <div className="grow" style={{ position: 'relative' }}>
          <input className="input" style={{ paddingLeft: 34 }} placeholder="Search description, payee, account…" value={q} onChange={(e) => reset(setQ)(e.target.value)} />
          <Icon name="search" size={16} style={{ position: 'absolute', left: 11, top: 11, color: 'hsl(var(--muted-foreground))' }} />
        </div>
        <input className="input" type="date" value={from} onChange={(e) => reset(setFrom)(e.target.value)} aria-label="From date" />
        <input className="input" type="date" value={to} onChange={(e) => reset(setTo)(e.target.value)} aria-label="To date" />
        <div style={{ minWidth: 190 }}>{accounts && <AccountSelect accounts={accounts} value={account} placeholder="All accounts" onChange={reset(setAccount)} />}</div>
        <label className="row" style={{ gap: 6 }}><input type="checkbox" checked={voided} onChange={(e) => reset(setVoided)(e.target.checked)} /> Show voided</label>
      </div>

      {!data ? <Loading error={error} /> : (
        <div className="card table-wrap">
          {data.entries.length === 0 ? <Empty icon="list" title="No transactions found">Adjust the filters or add a new transaction.</Empty> : (
            <table className="t cards t-tx">
              <thead><tr><th>Date</th><th>Description</th><th>Accounts</th><th>Type</th><th>Project</th><th className="r">Amount</th><th /></tr></thead>
              <tbody>
                {data.entries.map((e) => (
                  <Fragment key={e.id}>
                    <tr className={e.voided ? 'voided' : ''}>
                      <td className="clickable c-date" onClick={() => toggle(e.id)}><EntryDate s={e.date} /></td>
                      <td className="clickable c-desc" onClick={() => toggle(e.id)}>
                        <div style={{ fontWeight: 550 }}>{e.description || <span className="faint">(no description)</span>}</div>
                        {e.payee && <div className="muted" style={{ fontSize: 12.5 }}>{e.payee}</div>}
                      </td>
                      <td className="muted c-accts">{flow(e)}</td>
                      <td className="c-type"><KindBadge kind={kindOf(e)} voided={e.voided} /></td>
                      <td className="c-proj">{e.project_id ? <a href={`#/p/${e.project_id}`} className="chip">{e.project_name}</a> : ''}</td>
                      <td className="r c-amt"><Amount entry={e} /></td>
                      <td className="r c-actions" style={{ whiteSpace: 'nowrap' }}>
                        <button className="icon-btn" onClick={() => toggle(e.id)} aria-label="Show journal lines" title="Journal lines"><Icon name="book" size={16} /></button>
                        <button className="icon-btn" onClick={() => editTransaction(e)} aria-label="Edit" title="Edit"><Icon name="edit" size={16} /></button>
                      </td>
                    </tr>
                    {open.has(e.id) && (
                      <tr className="sub"><td colSpan={7}>
                        <table className="lines">
                          <thead><tr><th>Account</th><th className="r" style={{ width: 130 }}>Debit</th><th className="r" style={{ width: 130 }}>Credit</th><th>Memo</th></tr></thead>
                          <tbody>
                            {e.lines.map((l) => (
                              <tr key={l.id}>
                                <td className={l.credit > 0 ? 'cr' : ''}><a href={`#/finance/ledger?account=${l.account_id}`}>{l.account_code} · {l.account_name}</a></td>
                                <td className="r num">{l.debit ? money(l.debit) : ''}</td>
                                <td className="r num">{l.credit ? money(l.credit) : ''}</td>
                                <td className="muted">{l.memo}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </td></tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {data && data.total > PAGE && (
        <div className="row" style={{ justifyContent: 'center', marginTop: 16 }}>
          <button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}><Icon name="chevronLeft" size={14} /> Newer</button>
          <span className="muted num">{page * PAGE + 1}–{Math.min((page + 1) * PAGE, data.total)} of {data.total}</span>
          <button className="btn sm" disabled={(page + 1) * PAGE >= data.total} onClick={() => setPage(page + 1)}>Older <Icon name="chevronRight" size={14} /></button>
        </div>
      )}
    </>
  );
}
