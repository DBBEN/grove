import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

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
    const W = Math.min(316, window.innerWidth - 16), H = 300;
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
