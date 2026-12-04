import { useEffect, useRef } from 'react';
import { Icon } from './Icon.jsx';
import { useEscape } from './useEscape.js';

export function Modal({ title, onClose, children, footer, wide = false }) {
  useEscape(onClose);
  const ref = useRef(null);
  useEffect(() => {
    const prev = document.activeElement;
    // On touch screens, auto-focusing would pop the keyboard over the dialog before it can be read.
    if (!window.matchMedia('(pointer: coarse)').matches) ref.current?.querySelector('input:not([type=checkbox]), textarea, select')?.focus();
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
