import { money } from '../../lib/format.js';

export function HBars({ rows, color = 'hsl(var(--primary))' }) {
  const max = Math.max(1, ...rows.map((r) => r.amount));
  return (
    <div className="hbars">
      {rows.map((r) => (
        <div key={r.id ?? r.name} className="hbar">
          <div className="hbar-top"><span>{r.name}</span><span className="num">{money(r.amount)}</span></div>
          <div className="progress"><div className="bar" style={{ width: `${(r.amount / max) * 100}%`, background: color }} /></div>
        </div>
      ))}
    </div>
  );
}
