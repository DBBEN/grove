import { useActions } from '../../context/actions.js';
import { useFetch } from '../../hooks/useFetch.js';
import { fmtDate, money } from '../../lib/format.js';

export function ProjectSpending({ projectId }) {
  const { data } = useFetch(`/finance/entries?project_id=${projectId}&limit=100`);
  const { editTransaction } = useActions();
  const entries = data?.entries ?? [];
  const spent = entries.reduce((s, e) => s + e.lines.filter((l) => l.account_type === 'expense').reduce((a, l) => a + l.debit - l.credit, 0), 0);
  if (!entries.length) return null;
  return (
    <div className="card mt">
      <div className="card-head"><h3>Project spending</h3><strong className="num">{money(spent)}</strong></div>
      <div className="card-body">
        {entries.slice(0, 8).map((e) => (
          <div key={e.id} className="list-row link" onClick={() => editTransaction(e)}>
            <div className="grow"><div className="t">{e.description || e.lines.map((l) => l.account_name).join(' / ')}</div><div className="muted" style={{ fontSize: 12.5 }}>{fmtDate(e.date)}</div></div>
            <span className="num">{money(e.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
