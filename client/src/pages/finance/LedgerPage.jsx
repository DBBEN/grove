import { useState } from 'react';
import { qs } from '../../api/client.js';
import { useFetch } from '../../hooks/useFetch.js';
import { money } from '../../lib/format.js';
import { setQuery } from '../../lib/router.js';
import { ACCOUNT_TYPE_LABEL, AccountSelect, EntryDate } from '../../components/finance/common.jsx';
import { Empty, Loading } from '../../components/ui/index.js';

export default function Ledger({ route }) {
  const { data: accounts } = useFetch('/finance/accounts?all=1');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const sel = route.query.get('account') || (accounts?.[0]?.id ?? '');
  const { data: l, error } = useFetch(sel ? `/finance/ledger/${sel}${qs({ from, to })}` : null);

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>General ledger</h1><p className="sub">Every posting to one account, with a running balance.</p></div>
      </div>
      <div className="filters">
        <div style={{ minWidth: 260 }}>
          {accounts && <AccountSelect accounts={accounts} value={sel} onChange={(v) => setQuery({ account: v })} placeholder="Choose an account…" />}
        </div>
        <input className="input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input className="input" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
      </div>

      {!sel ? <Empty icon="book" title="Pick an account" /> : !l ? <Loading error={error} /> : (
        <div className="card table-wrap">
          <div className="card-head ledger-head" style={{ paddingBottom: 12 }}>
            <h3>{l.account.code} · {l.account.name} <span className="badge" style={{ marginLeft: 8 }}>{ACCOUNT_TYPE_LABEL[l.account.type]}</span></h3>
            <span className="muted">Closing balance</span><strong className="num" style={{ fontSize: 18 }}>{money(l.closing_balance)}</strong>
          </div>
          <table className="t cards t-ledger">
            <thead><tr><th>Date</th><th>Description</th><th>Other account(s)</th><th className="r">Debit</th><th className="r">Credit</th><th className="r">Balance</th></tr></thead>
            <tbody>
              {l.from && <tr className="group"><td colSpan={5}>Balance brought forward</td><td className="r num">{money(l.opening_balance)}</td></tr>}
              {l.rows.map((r, i) => (
                <tr key={i}>
                  <td className="c-date"><EntryDate s={r.date} /></td>
                  <td className="c-desc"><div style={{ fontWeight: 550 }}>{r.description || <span className="faint">—</span>}</div>{r.payee && <div className="muted" style={{ fontSize: 12.5 }}>{r.payee}</div>}</td>
                  <td className="muted c-counter">{r.counter_accounts}</td>
                  <td className="r num c-debit" data-label="Dr">{r.debit ? money(r.debit) : ''}</td>
                  <td className="r num c-credit" data-label="Cr">{r.credit ? money(r.credit) : ''}</td>
                  <td className="r num c-bal" style={{ fontWeight: 600 }}>{money(r.balance)}</td>
                </tr>
              ))}
              {l.rows.length === 0 && <tr><td colSpan={6}><Empty icon="book" title="No postings in this period" /></td></tr>}
              <tr className="total"><td colSpan={3}>Totals</td><td className="r num" data-label="Dr">{money(l.total_debit)}</td><td className="r num" data-label="Cr">{money(l.total_credit)}</td><td className="r num" data-label="Balance">{money(l.closing_balance)}</td></tr>
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
