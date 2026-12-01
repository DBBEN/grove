import { useActions, useFetch } from '../../store.jsx';
import { Empty, HBars, Icon, Loading, Progress, TrendChart, fmtMonth, money } from '../../ui.jsx';
import { Amount, EntryDate, flow, kindOf } from './common.jsx';

export function RecentList({ entries }) {
  const { editTransaction } = useActions();
  if (!entries.length) return <Empty icon="wallet" title="No transactions yet">Record your first one with “Add transaction”.</Empty>;
  return entries.map((e) => (
    <div key={e.id} className="list-row link" onClick={() => editTransaction(e)}>
      <div className="grow">
        <div className="t">{e.description || e.payee || kindOf(e)}</div>
        <div className="muted" style={{ fontSize: 12.5 }}><EntryDate s={e.date} /> · {flow(e)}</div>
      </div>
      <Amount entry={e} />
    </div>
  ));
}

export default function FinanceOverview() {
  const { data: s, error } = useFetch('/finance/summary');
  const { data: trend } = useFetch('/finance/reports/trend?months=6');
  const { newTransaction } = useActions();
  if (!s) return <Loading error={error} />;
  const bpct = s.budget.total_budget ? Math.round((s.budget.total_spent / s.budget.total_budget) * 100) : null;
  const assets = s.accounts.filter((a) => a.type === 'asset');
  const liabilities = s.accounts.filter((a) => a.type === 'liability');

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>Finance</h1><p className="sub">{fmtMonth(s.month)} · all amounts in {s.currency}</p></div>
        <div className="actions">
          <button className="btn" onClick={() => newTransaction({ type: 'transfer' })}><Icon name="repeat" size={16} /> Transfer</button>
          <button className="btn primary" onClick={() => newTransaction()}><Icon name="plus" size={16} /> Add transaction</button>
        </div>
      </div>

      <div className="grid cols-4">
        <div className="card stat"><div className="label"><span className="ico indigo"><Icon name="bank" size={16} /></span> Net worth</div><div className="value">{money(s.net_worth)}</div><div className="hint">Assets minus liabilities</div></div>
        <div className="card stat"><div className="label"><span className="ico green"><Icon name="download" size={16} /></span> Income</div><div className="value pos">{money(s.income)}</div><div className="hint">{fmtMonth(s.month)}</div></div>
        <div className="card stat"><div className="label"><span className="ico red"><Icon name="chart" size={16} /></span> Expenses</div><div className="value neg">{money(s.expenses)}</div><div className="hint">{fmtMonth(s.month)}</div></div>
        <div className="card stat"><div className="label"><span className="ico blue"><Icon name="wallet" size={16} /></span> Net</div><div className={`value ${s.net < 0 ? 'neg' : ''}`}>{money(s.net, { sign: true })}</div><div className="hint">Income − expenses</div></div>
      </div>

      <div className="grid main-side mt">
        <div className="stack" style={{ gap: 16 }}>
          <div className="card">
            <div className="card-head"><h3>Income vs expenses</h3><div className="legend"><span><i style={{ background: 'hsl(var(--green))' }} />Income</span><span><i style={{ background: 'hsl(var(--foreground))' }} />Expenses</span></div></div>
            <div className="card-body">{trend ? <TrendChart data={trend} /> : <Loading />}</div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Recent transactions</h3><a href="#/finance/transactions">View all</a></div>
            <div className="card-body"><RecentList entries={s.recent} /></div>
          </div>
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <div className="card">
            <div className="card-head"><h3>Accounts</h3><a href="#/finance/accounts">Manage</a></div>
            <div className="card-body">
              {[['Assets', assets], ['Liabilities', liabilities]].map(([label, list]) => (
                <div key={label} style={{ marginBottom: 8 }}>
                  <div className="section-title">{label}</div>
                  {list.map((a) => (
                    <a key={a.id} href={`#/finance/ledger?account=${a.id}`} className="list-row" style={{ color: 'inherit' }}>
                      <div className="grow t">{a.name}</div>
                      <span className="num" style={{ fontWeight: 600 }}>{money(a.balance)}</span>
                    </a>
                  ))}
                </div>
              ))}
            </div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Budget</h3><a href="#/finance/budgets">Edit</a></div>
            <div className="card-body">
              {bpct === null ? (
                <p className="muted">No budgets set. <a href="#/finance/budgets">Set monthly budgets</a> to track spending.</p>
              ) : (
                <>
                  <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
                    <span className="num"><strong>{money(s.budget.total_spent)}</strong> <span className="muted">of {money(s.budget.total_budget)}</span></span>
                    <span className="muted">{bpct}%</span>
                  </div>
                  <Progress value={bpct} tone={bpct > 100 ? 'red' : bpct > 80 ? 'amber' : 'green'} height={9} />
                </>
              )}
            </div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Top spending</h3></div>
            <div className="card-body">{s.top_spending.length ? <HBars rows={s.top_spending} /> : <Empty icon="chart" title="No spending this month" />}</div>
          </div>
        </div>
      </div>
    </>
  );
}
