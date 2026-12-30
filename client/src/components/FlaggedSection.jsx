import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, timeLeft } from '../api.js';
import { useTickets } from '../useTickets.js';
import ReviewActions from './ReviewActions.jsx';

// Tickets the AI held back for the admin.
export default function FlaggedSection({ filters, refresh, onTotal, onReviewed }) {
  const { pathname, search } = useLocation();
  const back = pathname + search;
  const { data, error, setError } = useTickets({ ...filters, assignee: 'flagged' }, refresh);
  const [busy, setBusy] = useState(false);

  async function decide(ticket, request) {
    setBusy(true);
    setError('');
    try {
      await request;
    } catch (err) {
      setError(`${ticket.ref}: ${err.message}`);
    }
    setBusy(false);
    onReviewed();
  }

  useEffect(() => { if (data) onTotal(data.total); }, [data, onTotal]);

  return (
    <section>
      <p className="muted small">The AI thinks these are inappropriate or unrelated. They are deleted automatically unless you mark them as normal.</p>
      {error && <p className="error" role="alert">{error}</p>}
      {data?.total === 0 && <p className="muted empty">No flagged tickets found.</p>}
      {data?.total > 0 && (
        <div className="table">
          <table>
            <thead><tr><th>ID</th><th>Subject</th><th>Customer</th><th>Category</th><th>AI reason</th><th>Deleted in</th><th>Decision</th></tr></thead>
            <tbody>
              {data.tickets.map((t) => (
                <tr key={t.id}>
                  <td className="ref"><Link to={`/tickets/${t.id}`} state={{ back }}>{t.ref}</Link></td>
                  <td><Link className="row-link" to={`/tickets/${t.id}`} state={{ back }}>{t.subject}</Link></td>
                  <td>{t.customer?.name}</td>
                  <td><span className="badge urgent">Flagged</span></td>
                  <td className="small">{t.flag.reason}</td>
                  <td className="ref">{timeLeft(t.flag.deleteAt)}</td>
                  <td>
                    <ReviewActions ticket={t} busy={busy}
                      onApprove={(priority) => decide(t, api(`/tickets/${t.id}/approve`, { method: 'POST', body: { version: t.version, priority } }))}
                      onDelete={() => decide(t, api(`/tickets/${t.id}`, { method: 'DELETE', body: { version: t.version } }))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data?.pages > 1 && <p className="muted small">Showing the first {data.tickets.length}. More appear as you decide.</p>}
    </section>
  );
}
