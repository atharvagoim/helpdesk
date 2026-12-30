import { useDropdown } from '../useDropdown.js';
import Dot from './Dot.jsx';
import Icon from './Icon.jsx';

// One ticket property: its name, its current value and, if it can be changed, a dropdown.
// Each option is [value, text].
export default function PropertyMenu({ label, value, text = value, options, locked, busy, onChange }) {
  const { open, setOpen, root } = useDropdown();
  const shown = <Dot text={text} />;
  if (locked) return <div className="property"><span className="property-label">{label}</span><span className="property-value">{shown}</span></div>;
  return (
    <div className="property filter-menu" ref={root}>
      <span className="property-label">{label}</span>
      <button className="property-value" disabled={busy} aria-expanded={open} aria-label={`${label}: ${text}`} onClick={() => setOpen(!open)}>
        {shown}<Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="filter-options" role="group" aria-label={label}>
          {options.map(([v, name]) => (
            <button key={v} aria-pressed={v === value} onClick={() => { root.current.querySelector('[aria-expanded]').focus(); setOpen(false); if (v !== value) onChange(v); }}>
              {name}{v === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
