import { STATUSES, PRIORITIES, CATEGORIES } from '../api.js';
import { useDropdown } from '../useDropdown.js';
import Icon from './Icon.jsx';

const same = (list) => list.map((v) => [v, v]);

// Every group starts with its default, which means "not filtered".
const GROUPS = [
  { key: 'status', label: 'Status', options: [['', 'All'], ...same(STATUSES)] },
  { key: 'priority', label: 'Priority', options: [['', 'All'], ...same(PRIORITIES)] },
  { key: 'category', label: 'Category', options: [['', 'All'], ...same(CATEGORIES)] },
  { key: 'days', label: 'Created', options: [['', 'Any time'], ['1', 'Last 24 hours'], ['7', 'Last 7 days'], ['30', 'Last 30 days']] },
  { key: 'overdue', label: 'First reply', options: [['', 'All'], ['true', 'Overdue only']] },
  { key: 'sort', label: 'Sort', options: [['', 'Recently updated'], ['newest', 'Newest first'], ['oldest', 'Oldest first']] },
];

// A value from the page address, ignored when it is not one of the choices.
export function allowed(key, value) {
  const group = GROUPS.find((g) => g.key === key);
  return !group || group.options.some(([v]) => v === value) ? value : '';
}

function FilterMenu({ group, value, onChange }) {
  const { open, setOpen, root } = useDropdown();
  const selected = group.options.find(([v]) => v === value)[1];
  return (
    <div className="filter-menu" ref={root}>
      <button className={`filter-button ${value ? 'on' : ''}`} aria-expanded={open} aria-label={`${group.label}: ${selected}`} onClick={() => setOpen(!open)}>
        {value ? selected : group.label}<Icon name="chevron" size={14} />
      </button>
      {open && (
        <div className="filter-options" role="group" aria-label={group.label}>
          {group.options.map(([v, text]) => (
            <button key={v} aria-pressed={v === value} onClick={() => { onChange(v); setOpen(false); }}>
              {text}{v === value && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// Search and every filter in one line. Changes apply at once.
export default function FilterBar({ filters, onChange, onClear }) {
  const set = (key, value) => onChange({ ...filters, [key]: value });
  return (
    <div className="filter-bar">
      <label className="filter-search">
        <Icon name="search" size={18} />
        <input className="search" type="search" maxLength={100} value={filters.q} onChange={(e) => set('q', e.target.value)}
          aria-label="Search tickets" placeholder="Search ID, text or customer" />
      </label>
      <div className="filter-menus">
        {GROUPS.map((g) => <FilterMenu key={g.key} group={g} value={filters[g.key]} onChange={(v) => set(g.key, v)} />)}
        {Object.values(filters).some(Boolean) && (
          <button className="filter-clear" aria-label="Clear all filters" title="Clear all filters" onClick={onClear}><Icon name="close" size={16} /></button>
        )}
      </div>
    </div>
  );
}
