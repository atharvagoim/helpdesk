import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { STATUSES, PRIORITIES, CATEGORIES, chatTime, poll } from '../api.js';
import { useTickets } from '../useTickets.js';
import Badge from '../components/Badge.jsx';
import Icon from '../components/Icon.jsx';

const NO_FILTERS = { status: '', priority: '', category: '', days: '', sort: '' };

// Customer tickets as a chat app: ticket list on the left, the open conversation on the right.
export default function Chat() {
  const { pathname } = useLocation();
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const [changes, setChanges] = useState(0);
  const { data, error } = useTickets({ ...filters, q: q.trim(), page }, changes);
  const refresh = useCallback(() => setChanges((n) => n + 1), []);

  useEffect(() => poll(refresh), [refresh]);

  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [data, page]);

  const set = (key, value) => { setFilters({ ...filters, [key]: value }); setPage(1); };
  const select = (key, label, options) => (
    <select aria-label={label} value={filters[key]} onChange={(e) => set(key, e.target.value)}>
      <option value="">{label}: all</option>
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  );
  const filtered = q || Object.values(filters).some(Boolean);

  return (
    <div className={`chat ${pathname === '/tickets' ? '' : 'chat-open'}`}>
      <section className="chat-list" aria-label="My tickets">
        <div className="chat-head">
          <h2>My tickets</h2>
          <Link className="button new-ticket" to="/new"><Icon name="plus" size={18} />New ticket</Link>
        </div>
        <div className="chat-tools">
          <span className="searchbox">
            <Icon name="search" size={18} />
            <input className="search" type="search" maxLength={100} value={q} placeholder="Search ID (HD-1001) or text" aria-label="Search tickets"
              onChange={(e) => { setQ(e.target.value); setPage(1); }} />
          </span>
          <div className="chips">
            {['', ...STATUSES].map((s) => (
              <button key={s} className="chip" aria-pressed={filters.status === s} onClick={() => set('status', s)}>{s || 'All'}</button>
            ))}
          </div>
          <details>
            <summary className="muted small">More filters</summary>
            <div className="row">
              {select('priority', 'Priority', PRIORITIES)}
              {select('category', 'Category', CATEGORIES)}
              <select aria-label="Created" value={filters.days} onChange={(e) => set('days', e.target.value)}>
                <option value="">Created: any time</option>
                <option value="1">Last 24 hours</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
              </select>
              <select aria-label="Sort by" value={filters.sort} onChange={(e) => set('sort', e.target.value)}>
                <option value="">Recently updated</option>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </div>
          </details>
        </div>
        <div className="chat-rows">
          {error && <p className="error" role="alert">{error}</p>}
          {!data && !error && <p className="muted">Loading…</p>}
          {data?.tickets.length === 0 && <p className="muted">{filtered ? 'No tickets match.' : 'You have no tickets yet.'}</p>}
          {data?.tickets.map((t) => (
            <NavLink key={t.id} className="chat-row" to={`/tickets/${t.id}`}>
              <span className="avatar soft"><Icon name={t.category} /></span>
              <span className="chat-row-text">
                <span className="chat-line"><strong>{t.subject}</strong><span className="muted small">{chatTime(t.updatedAt)}</span></span>
                <span className="chat-line">
                  <span className="muted small">{t.ref} · {t.category}</span>
                  {t.underReview ? <span className="badge note">Under review</span> : <Badge value={t.status} />}
                </span>
              </span>
            </NavLink>
          ))}
          {data?.pages > 1 && (
            <div className="row spread pager">
              <button className="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="small">Page {data.page} of {data.pages}</span>
              <button className="ghost" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </div>
      </section>
      <section className="chat-pane"><Outlet context={refresh} /></section>
    </div>
  );
}
