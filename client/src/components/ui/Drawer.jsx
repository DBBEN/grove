import { Icon } from './Icon.jsx';
import { useEscape } from './useEscape.js';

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
