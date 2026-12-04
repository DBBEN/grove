import { useState } from 'react';
import { qs } from '../../api/client.js';
import { useConfig } from '../../context/config.js';
import { useFetch } from '../../hooks/useFetch.js';
import { fmtDate, money, monthEnd, shiftMonth } from '../../lib/format.js';
import { setQuery } from '../../lib/router.js';
import { ACCOUNT_TYPE_LABEL } from '../../components/finance/common.jsx';
import { Badge, Icon, Loading, Seg } from '../../components/ui/index.js';

function Section({ title, rows, total, totalLabel, tone }) {
  return (
    <>
      <tr className="group"><td colSpan={2}>{title}</td></tr>
      {rows.length === 0 && <tr><td colSpan={2} className="faint">Nothing recorded</td></tr>}
      {rows.map((r) => (
        <tr key={r.id}>
          <td><a href={`#/finance/ledger?account=${r.id}`} style={{ color: 'inherit' }}>{r.name}</a></td>
          <td className="r num">{money(r.amount)}</td>
        </tr>
      ))}
      <tr className="total"><td>{totalLabel ?? `Total ${title.toLowerCase()}`}</td><td className={`r num ${tone ?? ''}`}>{money(total)}</td></tr>
    </>
  );
}

function IncomeStatement({ from, to }) {
  const { data: r, error } = useFetch(`/finance/reports/income-statement${qs({ from, to })}`);
  if (!r) return <Loading error={error} />;
  return (
    <table className="t">
      <tbody>
        <Section title="Income" rows={r.income} total={r.total_income} tone="pos" />
        <Section title="Expenses" rows={r.expenses} total={r.total_expenses} tone="neg" />
        <tr className="total"><td style={{ fontSize: 16 }}>Net income</td><td className={`r num ${r.net_income < 0 ? 'neg' : 'pos'}`} style={{ fontSize: 16 }}>{money(r.net_income)}</td></tr>
      </tbody>
    </table>
  );
}

function BalanceSheet({ asOf }) {
  const { data: r, error } = useFetch(`/finance/reports/balance-sheet${qs({ as_of: asOf })}`);
  if (!r) return <Loading error={error} />;
  const eq = [...r.equity, { id: 're', name: 'Retained earnings (cumulative net income)', amount: r.retained_earnings }];
  return (
    <>
      <table className="t">
        <tbody>
          <Section title="Assets" rows={r.assets} total={r.total_assets} />
          <Section title="Liabilities" rows={r.liabilities} total={r.total_liabilities} />
          <Section title="Equity" rows={eq} total={r.total_equity} />
          <tr className="total"><td>Liabilities + equity</td><td className="r num">{money(r.total_liabilities + r.total_equity)}</td></tr>
        </tbody>
      </table>
      <div className="row wrap" style={{ padding: '12px 14px' }}>
        <Badge tone={r.balanced ? 'income' : 'expense'}>{r.balanced ? 'In balance: assets = liabilities + equity' : 'OUT OF BALANCE'}</Badge>
        <span className="spacer" /><span className="muted">Net worth</span><strong className="num">{money(r.net_worth)}</strong>
      </div>
    </>
  );
}

function TrialBalance({ asOf }) {
  const { data: r, error } = useFetch(`/finance/reports/trial-balance${qs({ as_of: asOf })}`);
  if (!r) return <Loading error={error} />;
  return (
    <>
      <table className="t t-trial">
        <thead><tr><th>Code</th><th>Account</th><th>Type</th><th className="r">Debit</th><th className="r">Credit</th></tr></thead>
        <tbody>
          {r.rows.map((a) => (
            <tr key={a.id}><td className="muted num">{a.code}</td><td>{a.name}</td><td className="muted">{ACCOUNT_TYPE_LABEL[a.type]}</td><td className="r num">{a.debit ? money(a.debit) : ''}</td><td className="r num">{a.credit ? money(a.credit) : ''}</td></tr>
          ))}
          <tr className="total"><td colSpan={3}>Totals</td><td className="r num">{money(r.total_debit)}</td><td className="r num">{money(r.total_credit)}</td></tr>
        </tbody>
      </table>
      <div style={{ padding: '12px 14px' }}><Badge tone={r.balanced ? 'income' : 'expense'}>{r.balanced ? 'Debits equal credits' : 'DEBITS ≠ CREDITS'}</Badge></div>
    </>
  );
}

export default function Reports({ route }) {
  const { today } = useConfig();
  const tab = route.query.get('tab') || 'income';
  const thisMonth = today.slice(0, 7);
  const presets = {
    month: { label: 'This month', from: `${thisMonth}-01`, to: monthEnd(thisMonth) },
    last: { label: 'Last month', from: `${shiftMonth(thisMonth, -1)}-01`, to: monthEnd(shiftMonth(thisMonth, -1)) },
    year: { label: 'This year', from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` },
    all: { label: 'All time', from: '1900-01-01', to: '2999-12-31' },
  };
  const [preset, setPreset] = useState('month');
  const [range, setRange] = useState({ from: presets.month.from, to: presets.month.to });
  const [asOf, setAsOf] = useState(today);

  const pick = (k) => { setPreset(k); setRange({ from: presets[k].from, to: presets[k].to }); };
  const title = { income: 'Income statement', balance: 'Balance sheet', trial: 'Trial balance' }[tab];

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>Reports</h1><p className="sub">Voided entries are excluded.</p></div>
        <div className="actions"><button className="btn" onClick={() => window.print()}><Icon name="download" size={16} /> Print / PDF</button></div>
      </div>
      <div className="filters">
        <Seg value={tab} onChange={(t) => setQuery({ tab: t })} options={[{ id: 'income', label: 'Income statement' }, { id: 'balance', label: 'Balance sheet' }, { id: 'trial', label: 'Trial balance' }]} />
        <span className="spacer" />
        {tab === 'income' ? (
          <>
            <select className="select" value={preset} onChange={(e) => e.target.value !== 'custom' && pick(e.target.value)}>
              {Object.entries(presets).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
              {preset === 'custom' && <option value="custom">Custom</option>}
            </select>
            <input className="input" type="date" value={range.from} onChange={(e) => { setPreset('custom'); setRange({ ...range, from: e.target.value }); }} aria-label="From" />
            <input className="input" type="date" value={range.to} onChange={(e) => { setPreset('custom'); setRange({ ...range, to: e.target.value }); }} aria-label="To" />
          </>
        ) : (
          <label className="row" style={{ gap: 8 }}><span className="muted">As of</span><input className="input" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} /></label>
        )}
      </div>
      <div className="card" style={{ maxWidth: 820 }}>
        <div className="card-head">
          <h3>{title}</h3>
          <span className="muted">{tab === 'income' ? (preset === 'all' ? 'All time' : `${fmtDate(range.from)} – ${fmtDate(range.to)}`) : `As of ${fmtDate(asOf)}`}</span>
        </div>
        <div className="table-wrap" style={{ paddingTop: 8 }}>
          {tab === 'income' && <IncomeStatement from={range.from} to={range.to} />}
          {tab === 'balance' && <BalanceSheet asOf={asOf} />}
          {tab === 'trial' && <TrialBalance asOf={asOf} />}
        </div>
      </div>
    </>
  );
}
