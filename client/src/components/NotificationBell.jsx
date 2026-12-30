import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, chatTime, poll } from '../api.js';
import { useDropdown } from '../useDropdown.js';
import Icon from './Icon.jsx';

const ICONS = { new: 'tickets', flagged: 'warning', assigned: 'check', released: 'release', reply: 'contact', note: 'tickets', lock: 'lock', unlock: 'lock', updated: 'tag' };
const keyOf = (n) => `${n.id}|${n.at}`; // changes when an unread notification is refreshed

// The bell in the staff top bar: unread count, list, and a short pop-up when something new arrives.
export default function NotificationBell({ onNews }) {
  const { open, setOpen, root } = useDropdown();
  const { pathname } = useLocation();
  const openTicket = pathname.match(/^\/tickets\/(\w+)$/)?.[1];
  const [{ items, unread }, setData] = useState({ items: [], unread: 0 });
  const [toast, setToast] = useState(null);
  const seen = useRef(null); // null until the first load, which never shows a pop-up

  // Opening a ticket also reads its notifications.
  const load = useCallback(async () => {
    let data = await api('/staff/notifications');
    const fresh = seen.current ? data.items.filter((n) => !n.read && !seen.current.has(keyOf(n))) : [];
    seen.current = new Set(data.items.map(keyOf));
    if (openTicket && data.items.some((n) => !n.read && n.ticket.id === openTicket)) {
      data = await api('/staff/notifications/read', { method: 'POST', body: { ticket: openTicket } });
    }
    setData(data);
    if (fresh.length) onNews();
    const elsewhere = fresh.filter((n) => n.ticket.id !== openTicket);
    if (elsewhere.length) setToast({ ...elsewhere[0], more: elsewhere.length - 1 });
  }, [openTicket, onNews]);

  useEffect(() => {
    const run = () => load().catch(() => {});
    run();
    return poll(run);
  }, [load]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  const readAll = () => api('/staff/notifications/read', { method: 'POST', body: {} }).then(setData).catch(() => {});

  return (
    <div className="bell" ref={root}>
      <button className="bar-button bell-button" aria-expanded={open} aria-label={`Notifications, ${unread} unread`} onClick={() => { setOpen(!open); setToast(null); }}>
        <Icon name="bell" size={22} />
        {unread > 0 && <span className="bell-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="account-panel bell-panel" role="group" aria-label="Notifications">
          <div className="row spread bell-head">
            <strong>Notifications</strong>
            {unread > 0 && <button className="bell-read" onClick={readAll}>Mark all as read</button>}
          </div>
          {items.length === 0 && <p className="muted small">Nothing yet. New tickets and replies will show up here.</p>}
          {items.map((n) => (
            <Link key={n.id} className={`bell-item ${n.read ? '' : 'unread'}`} to={`/tickets/${n.ticket.id}`} onClick={() => setOpen(false)}>
              <Icon name={ICONS[n.type] ?? 'bell'} size={18} />
              <span className="bell-text">
                <span>{n.text}</span>
                <span className="muted small">{n.ticket.ref} · {n.ticket.subject}</span>
              </span>
              <span className="muted bell-time">{chatTime(n.at)}</span>
            </Link>
          ))}
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          <Icon name={ICONS[toast.type] ?? 'bell'} />
          <Link to={`/tickets/${toast.ticket.id}`} onClick={() => setToast(null)}>
            <strong>{toast.text}</strong>
            <span className="muted small">{toast.ticket.ref} · {toast.ticket.subject}{toast.more > 0 && ` · and ${toast.more} more`}</span>
          </Link>
          <button className="filter-clear" aria-label="Close" onClick={() => setToast(null)}><Icon name="close" size={16} /></button>
        </div>
      )}
    </div>
  );
}
