import { useActions } from '../../context/actions.js';
import { Amount, EntryDate, flow, kindOf } from './common.jsx';
import { Empty } from '../ui/index.js';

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
