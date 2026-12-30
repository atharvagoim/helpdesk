import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDropdown } from '../useDropdown.js';
import Dot from './Dot.jsx';
import Icon from './Icon.jsx';

// A dropdown for table rows and toolbars. Options are { value, text, hint, icon }.
// The list has a fixed position, so a scrolling table cannot cut it off.
export default function SelectMenu({ label, value, options, placeholder, accent, disabled, onChange }) {
  const { open, setOpen, root } = useDropdown();
  const panel = useRef(null);
  const [place, setPlace] = useState(null);
  const selected = options.find((o) => o.value === value);
  const text = selected?.text ?? placeholder;

  // Below the button, or above it when there is no room; always inside the window.
  useLayoutEffect(() => {
    if (!open) { setPlace(null); return; }
    const button = root.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = panel.current;
    const below = button.bottom + 6;
    setPlace({
      left: Math.max(8, Math.min(button.left, document.documentElement.clientWidth - width - 8)),
      top: below + height <= window.innerHeight - 8 ? below : Math.max(8, button.top - height - 6),
    });
  }, [open, root]);

  // The list would stay behind when the page moves, so close it.
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (!panel.current?.contains(e.target)) setOpen(false); };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, setOpen]);

  function pick(next) {
    root.current.querySelector('[aria-expanded]').focus();
    setOpen(false);
    if (next !== value) onChange(next);
  }

  return (
    <span className="select-menu" ref={root}>
      <button type="button" className={`select-button ${accent ? 'accent' : ''}`} disabled={disabled} aria-expanded={open} aria-label={`${label}: ${text}`} onClick={() => setOpen(!open)}>
        <Dot text={text} /><Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="filter-options select-options" ref={panel} role="group" aria-label={label} style={place ?? { visibility: 'hidden' }}>
          {options.map((o) => (
            <button type="button" key={o.value} aria-pressed={o.value === value} onClick={() => pick(o.value)}>
              {o.icon}
              <span className="select-text"><Dot text={o.text} />{o.hint && <span className="muted small">{o.hint}</span>}</span>
              {o.value === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
