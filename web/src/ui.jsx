import { useEffect, useLayoutEffect, useRef, useState } from 'react';

// ---- icons (24x24 stroke paths) -----------------------------------------------------
const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  plus: 'M12 5v14M5 12h14',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  wallet: 'M3 7a2 2 0 0 1 2-2h13v4M3 7v10a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-9a1 1 0 0 0-1-1H5a2 2 0 0 1-2-2zM16 14h2',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  book: 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5zM20 17v4H6.5A2.5 2.5 0 0 1 4 18.5',
  bank: 'M3 21h18M5 21V10M9 21V10M15 21V10M19 21V10M2 10l10-6 10 6z',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  chart: 'M3 3v18h18M7 15l4-4 3 3 5-6',
  sparkles: 'M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  x: 'M18 6 6 18M6 6l12 12',
  check: 'M20 6 9 17l-5-5',
  trash: 'M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
  calendar: 'M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18',
  menu: 'M3 6h18M3 12h18M3 18h18',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  chevron: 'm6 9 6 6 6-6',
  chevronLeft: 'm15 18-6-6 6-6',
  chevronRight: 'm9 18 6-6-6-6',
  more: 'M12 12h.01M19 12h.01M5 12h.01',
  ban: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.6 5.6l12.8 12.8',
  undo: 'M3 7v6h6M3 13a9 9 0 1 0 3-7.7L3 8',
  alert: 'M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  checkCircle: 'M22 11.1V12a10 10 0 1 1-5.9-9.1M22 4 12 14l-3-3',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
  note: 'M4 4h16v12l-4 4H4zM16 20v-4h4M8 9h8M8 13h4',
  tag: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  link: 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7',
  sprout: 'M7 20h10M10 20c5.5-2.5.8-6.4 3-10M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8zM14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z',
  settings: 'M21 4h-7M10 4H3M21 12h-9M8 12H3M21 20h-5M12 20H3M14 2v4M8 10v4M16 18v4',
  key: 'M21 2l-2 2m-7.6 7.6a5.5 5.5 0 1 1-7.8 7.8 5.5 5.5 0 0 1 7.8-7.8zm0 0L15.5 7.5m0 0 3 3L22 7l-3-3m-3.5 3.5L19 4',
  external: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
  repeat: 'M17 2l4 4-4 4M3 11v-1a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v1a4 4 0 0 1-4 4H3',
};

export function Icon({ name, size = 18, className = '', ...rest }) {
  return (
    <svg
      className={`icon ${className}`} width={size} height={size} viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}
    >
      <path d={ICONS[name] ?? ICONS.folder} />
    </svg>
  );
}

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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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

// ---- task vocab -------------------------------------------------------------------------
export const STATUSES = [
  { id: 'backlog', label: 'Backlog' },
  { id: 'todo', label: 'To do' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'review', label: 'Review' },
  { id: 'done', label: 'Done' },
];
export const statusLabel = (s) => STATUSES.find((x) => x.id === s)?.label ?? s;
export const PRIORITIES = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
  { id: 'urgent', label: 'Urgent' },
];
export const PROJECT_COLORS = ['#6366f1', '#0ea5e9', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#8b5cf6', '#64748b'];

// ---- small components ---------------------------------------------------------------------
export function Badge({ tone = 'muted', children, className = '' }) {
  return <span className={`badge ${tone} ${className}`}>{children}</span>;
}
export const PriorityBadge = ({ p }) => <Badge tone={`p-${p}`}>{PRIORITIES.find((x) => x.id === p)?.label ?? p}</Badge>;
export const StatusDot = ({ s }) => <span className={`sdot s-${s}`} />;

export function Progress({ value, tone, height }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="progress" style={height ? { height } : undefined}>
      <div className={`bar ${tone ?? ''}`} style={{ width: `${v}%` }} />
    </div>
  );
}

export function Empty({ icon = 'folder', title, children }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={26} /></div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Spinner() {
  return <div className="spinner" aria-label="Loading" />;
}

export function Loading({ error }) {
  if (error) return <div className="notice danger"><Icon name="alert" /> {error.message}</div>;
  return <div className="center-pad"><Spinner /></div>;
}

export function Field({ label, hint, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      {label && <span className="field-label">{label}</span>}
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

function useEscape(onClose) {
  useEffect(() => {
    const on = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
}

export function Modal({ title, onClose, children, footer, wide = false }) {
  useEscape(onClose);
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    ref.current?.querySelector('input:not([type=checkbox]), textarea, select')?.focus();
    return () => prev?.focus?.();
  }, []);
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({ onClose, children }) {
  useEscape(onClose);
  return (
    <div className="backdrop drawer-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-modal="true">
        <button className="icon-btn drawer-close" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        {children}
      </aside>
    </div>
  );
}

export function Menu({ items }) {
  const ref = useRef(null);
  return (
    <details className="menu" ref={ref} onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && ref.current?.removeAttribute('open')}>
      <summary className="icon-btn" aria-label="More actions"><Icon name="more" /></summary>
      <div className="menu-pop">
        {items.filter(Boolean).map((it) => (
          <button
            key={it.label}
            className={it.danger ? 'danger' : ''}
            onClick={() => { ref.current?.removeAttribute('open'); it.onClick(); }}
          >
            {it.icon && <Icon name={it.icon} size={15} />} {it.label}
          </button>
        ))}
      </div>
    </details>
  );
}

export function Seg({ value, onChange, options }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={value === o.id} className={value === o.id ? 'on' : ''} onClick={() => onChange(o.id)}>
          {o.icon && <Icon name={o.icon} size={15} />} {o.label}
        </button>
      ))}
    </div>
  );
}


// ---- emoji picker (button + popover grid; no free-text entry) -------------------------------
const EMOJI_GROUPS = [
  { id: 'work', icon: '📁', label: 'Work', list: ['📁', '📂', '🗂️', '📋', '📌', '📎', '📝', '📅', '🎯', '🚀', '💡', '🔖', '📊', '📈', '🧩', '🏁', '⭐', '🔥', '✅', '🧠', '📦', '🗃️', '🏆', '🔔'] },
  { id: 'tech', icon: '💻', label: 'Tech', list: ['💻', '🖥️', '⌨️', '🖱️', '📱', '🔌', '🔋', '💾', '📡', '🛰️', '🤖', '🧪', '🔬', '🔭', '⚡', '🧲', '💿', '📟', '🎛️', '🕹️', '📷', '🎥', '🔊', '🧬'] },
  { id: 'build', icon: '🔧', label: 'Build', list: ['🔧', '🔨', '🛠️', '⚙️', '🔩', '🪛', '🪚', '🧰', '📐', '📏', '🏗️', '🏭', '🧱', '🪵', '🚗', '✈️', '🚁', '🚲', '🛵', '⛵', '🚜', '🦾', '🔦', '🧯'] },
  { id: 'home', icon: '🏠', label: 'Home', list: ['🏠', '🛋️', '🛏️', '🚿', '🍳', '🌱', '🪴', '🌳', '🔑', '🧹', '🧺', '🪟', '🚪', '🐶', '🐱', '🧸', '🛒', '🏡', '🪜', '🚰'] },
  { id: 'money', icon: '💰', label: 'Money', list: ['💰', '💵', '💳', '🏦', '🪙', '🧾', '💸', '📉', '🎁', '💎', '🏷️', '🧮'] },
  { id: 'life', icon: '🎮', label: 'Life', list: ['🎮', '🎵', '🎸', '🎨', '📚', '✏️', '🎓', '🏃', '🏋️', '🚴', '⚽', '🏀', '🍜', '☕', '🍕', '🏖️', '🏔️', '🎉', '🎂', '📸', '🧳', '🗺️', '🩺', '💊'] },
  { id: 'nature', icon: '🍊', label: 'Nature & symbols', list: ['🍊', '☀️', '🌙', '🌈', '❄️', '🌊', '🍀', '🌸', '🦋', '🐝', '🍎', '🥑', '❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍'] },
];

export function EmojiPicker({ value, onChange, label = 'Choose emoji' }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const startGroup = Math.max(0, EMOJI_GROUPS.findIndex((g) => g.list.includes(value)));
  const [group, setGroup] = useState(startGroup);
  const btn = useRef(null);
  const pop = useRef(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const W = 316, H = 300;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - W - 8));
    const below = window.innerHeight - r.bottom;
    const top = below >= H + 12 || below >= r.top ? r.bottom + 6 : Math.max(8, r.top - H - 6);
    setPos({ left, top });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e) => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); btn.current?.focus(); } };
    const close = (e) => { if (!pop.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', outside);
    window.addEventListener('keydown', esc, true); // capture: keep Escape from also closing the parent dialog
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', outside);
      window.removeEventListener('keydown', esc, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [open]);

  const pick = (e) => { onChange(e); setOpen(false); btn.current?.focus(); };
  const g = EMOJI_GROUPS[group];
  return (
    <>
      <button
        type="button" ref={btn} className="emoji-btn" aria-label={`${label}: ${value || 'none'}`} aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { setGroup(startGroup); setOpen((o) => !o); }}
      >
        <span>{value || '📁'}</span>
        <Icon name="chevron" size={14} className="emoji-caret" />
      </button>
      {open && (
        <div className="emoji-pop" ref={pop} role="dialog" aria-label="Emoji picker" style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}>
          <div className="emoji-tabs" role="tablist">
            {EMOJI_GROUPS.map((x, i) => (
              <button key={x.id} type="button" role="tab" aria-selected={i === group} aria-label={x.label} title={x.label} className={i === group ? 'on' : ''} onClick={() => setGroup(i)}>{x.icon}</button>
            ))}
          </div>
          <div className="emoji-title">{g.label}</div>
          <div className="emoji-grid">
            {g.list.map((e) => (
              <button key={e} type="button" className={e === value ? 'on' : ''} onClick={() => pick(e)} aria-label={e}>{e}</button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

// ---- charts --------------------------------------------------------------------------------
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
