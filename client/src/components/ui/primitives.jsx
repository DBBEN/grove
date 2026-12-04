import { PRIORITIES } from '../../lib/constants.js';
import { Icon } from './Icon.jsx';

// ---- small components ---------------------------------------------------------------------
export function Badge({ tone = 'muted', children, className = '' }) {
  return <span className={`badge ${tone} ${className}`}>{children}</span>;
}
export const PriorityBadge = ({ p }) => <Badge tone={`p-${p}`}>{PRIORITIES.find((x) => x.id === p)?.label ?? p}</Badge>;
export const StatusDot = ({ category }) => <span className={`sdot c-${category}`} />;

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
