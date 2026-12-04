import { MONTHS, fmtMonth, money } from '../../lib/format.js';

export function TrendChart({ data }) {
  const W = 520, H = 190, pad = { t: 12, r: 8, b: 26, l: 8 };
  const max = Math.max(1, ...data.flatMap((d) => [d.income, d.expenses]));
  const cw = (W - pad.l - pad.r) / data.length;
  const bw = Math.min(26, cw / 3);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Income vs expenses by month">
      {[0.25, 0.5, 0.75, 1].map((g) => (
        <line key={g} x1={pad.l} x2={W - pad.r} y1={y(max * g)} y2={y(max * g)} className="grid-line" />
      ))}
      {data.map((d, i) => {
        const cx = pad.l + cw * i + cw / 2;
        return (
          <g key={d.month}>
            <rect x={cx - bw - 2} y={y(d.income)} width={bw} height={Math.max(0, H - pad.b - y(d.income))} rx="4" className="bar-income">
              <title>{`${fmtMonth(d.month)} income ${money(d.income)}`}</title>
            </rect>
            <rect x={cx + 2} y={y(d.expenses)} width={bw} height={Math.max(0, H - pad.b - y(d.expenses))} rx="4" className="bar-expense">
              <title>{`${fmtMonth(d.month)} expenses ${money(d.expenses)}`}</title>
            </rect>
            <text x={cx} y={H - 8} textAnchor="middle" className="axis">{MONTHS[Number(d.month.slice(5)) - 1]}</text>
          </g>
        );
      })}
    </svg>
  );
}
