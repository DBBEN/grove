// ---- formatting -------------------------------------------------------------------------
let CURRENCY = 'PHP';
export const setCurrency = (c) => { CURRENCY = c || 'PHP'; };
let fmtCache = {};
export function money(n, { sign = false, compact = false } = {}) {
  const key = `${CURRENCY}|${compact}`;
  fmtCache[key] ??= new Intl.NumberFormat('en-PH', {
    style: 'currency', currency: CURRENCY, ...(compact ? { notation: 'compact', maximumFractionDigits: 1 } : {}),
  });
  const v = Number(n) || 0;
  const s = fmtCache[key].format(Math.abs(v));
  if (v < 0) return `-${s}`;
  return sign && v > 0 ? `+${s}` : s;
}

export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(s, today = '') {
  if (!s) return '';
  const [y, m, d] = s.split('-').map(Number);
  const yr = today && today.startsWith(String(y)) ? '' : `, ${y}`;
  return `${MONTHS[m - 1]} ${d}${yr}`;
}
export const fmtMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
};
export const fmtDateTime = (s) => {
  if (!s) return '';
  const d = new Date(`${s.replace(' ', 'T')}${s.endsWith('Z') ? '' : 'Z'}`);
  return d.toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
export function daysBetween(a, b) {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 864e5);
}
/** → {label, tone} for a due date relative to today. */
export function dueInfo(due, today, done = false) {
  if (!due) return null;
  const n = daysBetween(today, due);
  const label = n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : fmtDate(due, today);
  if (done) return { label, tone: 'muted' };
  if (n < 0) return { label, tone: 'danger' };
  if (n <= 1) return { label, tone: 'warn' };
  return { label, tone: 'muted' };
}
export const addDays = (s, n) => {
  const d = new Date(`${s}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const monthKey = (s) => s.slice(0, 7);
export function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}
export const monthEnd = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return `${ym}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};
