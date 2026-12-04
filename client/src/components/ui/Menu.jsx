import { useEffect, useRef } from 'react';
import { Icon } from './Icon.jsx';

export function Menu({ items }) {
  const ref = useRef(null);
  const close = () => ref.current?.removeAttribute('open');
  useEffect(() => {
    const outside = (e) => { if (!ref.current?.contains(e.target)) close(); };
    const esc = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', esc);
    };
  }, []);
  return (
    <details
      className="menu" ref={ref}
      // keyboard users: close when focus moves to another control outside the menu
      onBlur={(e) => e.relatedTarget && !e.currentTarget.contains(e.relatedTarget) && close()}
    >
      <summary className="icon-btn" aria-label="More actions"><Icon name="more" /></summary>
      <div className="menu-pop">
        {items.filter(Boolean).map((it) => (
          <button key={it.label} className={it.danger ? 'danger' : ''} onClick={() => { close(); it.onClick(); }}>
            {it.icon && <Icon name={it.icon} size={15} />} {it.label}
          </button>
        ))}
      </div>
    </details>
  );
}
