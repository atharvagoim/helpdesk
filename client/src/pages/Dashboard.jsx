import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, duration } from '../api.js';
import Badge from '../components/Badge.jsx';
import Briefing from '../components/Briefing.jsx';
import Dot from '../components/Dot.jsx';
import SlaBadge from '../components/SlaBadge.jsx';

const TIME_ZONE = encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone);
const dayName = (day) => new Date(`${day}T00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function Tile({ label, value, hint, to, alert }) {
  const content = <><span>{label}</span><strong className={alert && value > 0 ? 'alert' : ''}>{value}</strong><small>{hint}</small></>;
  return to ? <Link className="tile" to={to}>{content}</Link> : <div className="tile">{content}</div>;
}

function Bars({ title, note, rows, className }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className={`panel ${className}`}>
      <h3>{title}</h3>
      <p className="panel-note">{note}</p>
      {rows.map((r) => (
        <div className="bar" key={r.label}>
          <Dot text={r.label} />
          <div>{r.value > 0 && <i style={{ width: `${(r.value / max) * 100}%` }} />}</div>
          <strong>{r.value}</strong>
        </div>
      ))}
    </section>
  );
}

function Trend({ days }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((sum, d) => sum + d.count, 0);
  return (
    <section className="panel trend-panel">
      <h3>New tickets</h3>
      <p className="panel-note">{total} in the last {days.length} days, {days.at(-1).count} today</p>
      <ul className="trend">
        {days.map((d) => (
          <li key={d.day}>
            {d.count > 0 && <i style={{ height: `${(d.count / max) * 100}%` }} />}
            <span className="trend-tip">{dayName(d.day)}: {d.count}</span>
            <span className="sr-only">{dayName(d.day)}: {d.count}</span>
          </li>
        ))}
      </ul>
      <div className="trend-axis" aria-hidden="true"><span>{dayName(days[0].day)}</span><span>Today</span></div>
    </section>
  );
}

function Waiting({ data, admin }) {
  const shown = data.waitingTickets;
  return (
    <section className="panel dash-wide waiting-panel">
      <h3>Waiting for a reply</h3>
      {shown.length > 0 && <p className="panel-note">{shown.length < data.waiting ? `The ${shown.length} most pressing of ${data.waiting}` : 'Most pressing first'}</p>}
      {shown.length === 0 ? <p className="waiting-none">Nobody is waiting. All caught up.</p> : (
        <ul className="waiting">
          {shown.map((t) => (
            <li key={t.id}>
              <Link to={`/tickets/${t.id}`} state={{ back: '/dashboard' }}>
                <span className="waiting-text">
                  <strong>{t.subject}</strong>
                  <small>{t.ref} · {t.customer}{admin && ` · ${t.assignee ?? 'Unassigned'}`}</small>
                </span>
                <Badge value={t.priority} />
                {t.sla.state === 'pending' ? <SlaBadge sla={t.sla} /> : <span className="badge">Waiting {duration(Date.now() - new Date(t.waitingSince))}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function Dashboard({ user, aiEnabled, news }) {
  const admin = user.role === 'admin';
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  // Loads again when a notification arrives.
  useEffect(() => {
    let stale = false;
    api(`/staff/dashboard?tz=${TIME_ZONE}`)
      .then((next) => { if (!stale) { setData(next); setError(''); } })
      .catch((e) => { if (!stale) setError(e.message); });
    return () => { stale = true; };
  }, [news]);

  if (!data) return <p className={error ? 'error' : 'muted'}>{error || 'Loading…'}</p>;
  const resolved = data.byStatus.find((r) => r.label === 'Resolved').count;
  const all = data.byStatus.map((r) => ({ label: r.label, value: r.count }));
  const open = (rows) => rows.map((r) => ({ label: r.label, value: r.open }));
  // Admins land on the tab that holds the most overdue ticket.
  const overdueTab = admin && data.waitingTickets[0]?.assignee === null ? '&view=unassigned' : '';
  const third = admin ? '' : 'dash-half';
  return (
    <>
      <h2 className="sr-only">Dashboard</h2>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dash">
        <div className="tiles dash-all">
          <Tile label="Overdue" value={data.overdue} hint="First reply is late" to={`/tickets?overdue=true${overdueTab}`} alert />
          <Tile label="Waiting for a reply" value={data.waiting} hint="The customer wrote last" />
          {admin
            ? <Tile label="Unassigned" value={data.unassigned} hint="Need an agent" to="/tickets?view=unassigned" />
            : <Tile label="Resolved" value={resolved} hint="Not closed yet" to="/tickets?status=Resolved" />}
          <Tile label="Open tickets" value={data.open} hint={`${data.total} in total`} to="/tickets" />
        </div>
        <Briefing user={user} enabled={aiEnabled} />
        <Waiting data={data} admin={admin} />
        <Trend days={data.trend} />
        <Bars title="Status" note={admin ? 'All tickets' : 'All your tickets'} rows={all} className={third} />
        <Bars title="Priority" note="Open and in progress" rows={open(data.byPriority)} className={third} />
        {admin && <Bars title="Workload" note="Open and in progress, by person" rows={open(data.byAssignee)} className="" />}
      </div>
    </>
  );
}
