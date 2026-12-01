import { useState } from 'react';
import { api } from '../../api.js';
import { useConfig, useData, useFetch, useToast } from '../../store.jsx';
import { Icon, Loading, Progress, fmtMonth, money, shiftMonth } from '../../ui.jsx';

export default function Budgets() {
  const { today } = useConfig();
  const [month, setMonth] = useState(today.slice(0, 7));
  const { data, error } = useFetch(`/finance/budgets?month=${month}`);
  const { bump } = useData();
  const toast = useToast();
  if (!data) return <Loading error={error} />;

  const save = async (row, value) => {
    const amount = Number(String(value).replace(/,/g, '')) || 0;
    if (amount === row.budget) return;
    try { await api.put(`/finance/budgets/${row.account_id}`, { amount }); bump(); } catch (e) { toast(e.message, 'err'); }
  };
  const tone = (pct) => (pct > 100 ? 'red' : pct > 80 ? 'amber' : 'green');
  const left = data.total_budget - data.total_spent;

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>Budgets</h1><p className="sub">Monthly limit per expense category. Budgets repeat every month.</p></div>
        <div className="actions">
          <div className="month-nav">
            <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Previous month"><Icon name="chevronLeft" /></button>
            <span className="lbl">{fmtMonth(month)}</span>
            <button className="icon-btn" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month"><Icon name="chevronRight" /></button>
          </div>
        </div>
      </div>

      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="label">Budgeted</div><div className="value">{money(data.total_budget)}</div></div>
        <div className="card stat"><div className="label">Spent</div><div className="value">{money(data.total_spent)}</div></div>
        <div className="card stat"><div className="label">{left >= 0 ? 'Remaining' : 'Over budget'}</div><div className={`value ${left < 0 ? 'neg' : 'pos'}`}>{money(Math.abs(left))}</div><div className="hint">{data.unbudgeted_spent > 0 ? `+ ${money(data.unbudgeted_spent)} spent without a budget` : 'Budgeted categories only'}</div></div>
      </div>

      <div className="card table-wrap">
        <table className="t">
          <thead><tr><th>Category</th><th className="r" style={{ width: 150 }}>Budget / month</th><th className="r">Spent</th><th className="r">Remaining</th><th style={{ width: 200 }}>Progress</th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.account_id}>
                <td style={{ fontWeight: 550 }}>{r.name}</td>
                <td className="r">
                  <input
                    className="input money num" style={{ width: 120, marginLeft: 'auto' }} inputMode="decimal" placeholder="—"
                    defaultValue={r.budget || ''} key={`${r.account_id}-${r.budget}`}
                    onBlur={(e) => save(r, e.target.value)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    aria-label={`Budget for ${r.name}`}
                  />
                </td>
                <td className="r num">{money(r.spent)}</td>
                <td className={`r num ${r.budget && r.remaining < 0 ? 'neg' : ''}`}>{r.budget ? money(r.remaining) : <span className="faint">—</span>}</td>
                <td>{r.budget ? <div className="row"><Progress value={r.pct} tone={tone(r.pct)} /><span className="muted num" style={{ width: 44, textAlign: 'right' }}>{r.pct}%</span></div> : r.spent > 0 ? <span className="chip warn">No budget</span> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
