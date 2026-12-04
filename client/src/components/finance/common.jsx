import { useConfig } from '../../context/config.js';
import { fmtDate, money } from '../../lib/format.js';
import { Badge } from '../ui/index.js';

export function kindOf(e) {
  const t = e.lines.map((l) => l.account_type);
  const hasExp = t.includes('expense');
  const hasInc = t.includes('income');
  if (hasInc && !hasExp) return 'income';
  if (hasExp && !hasInc) return 'expense';
  if (!hasExp && !hasInc && t.includes('equity')) return 'opening';
  if (!hasExp && !hasInc) return 'transfer';
  return 'journal';
}

const names = (a) => (a.length > 2 ? `${a[0]} +${a.length - 1}` : a.join(', '));
/** "Where the money came from → where it went" (credit accounts → debit accounts). */
export function flow(e) {
  const d = [...new Set(e.lines.filter((l) => l.debit > 0).map((l) => l.account_name))];
  const c = [...new Set(e.lines.filter((l) => l.credit > 0).map((l) => l.account_name))];
  return `${names(c)} → ${names(d)}`;
}

export const signedAmount = (e) => {
  const k = kindOf(e);
  return k === 'expense' ? -e.amount : k === 'income' ? e.amount : e.amount;
};

export const KindBadge = ({ kind, voided }) =>
  voided ? <Badge tone="void">void</Badge> : <Badge tone={kind === 'opening' ? 'journal' : kind}>{kind}</Badge>;

export function Amount({ entry }) {
  const k = kindOf(entry);
  const cls = k === 'expense' ? 'neg' : k === 'income' ? 'pos' : '';
  return <span className={`num ${cls}`}>{k === 'expense' ? '-' : k === 'income' ? '+' : ''}{money(entry.amount)}</span>;
}

export const ACCOUNT_TYPE_LABEL = { asset: 'Assets', liability: 'Liabilities', equity: 'Equity', income: 'Income', expense: 'Expenses' };
export const TYPE_ORDER = ['asset', 'liability', 'equity', 'income', 'expense'];

export function AccountSelect({ accounts, value, onChange, types, placeholder = 'Select account…', ...rest }) {
  const groups = TYPE_ORDER.filter((t) => !types || types.includes(t));
  return (
    <select className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value)} {...rest}>
      <option value="">{placeholder}</option>
      {groups.map((g) => {
        const list = accounts.filter((a) => a.type === g && !a.archived);
        if (!list.length) return null;
        return (
          <optgroup key={g} label={ACCOUNT_TYPE_LABEL[g]}>
            {list.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
          </optgroup>
        );
      })}
    </select>
  );
}

export function EntryDate({ s }) {
  const { today } = useConfig();
  return <span className="muted num">{fmtDate(s, today)}</span>;
}
