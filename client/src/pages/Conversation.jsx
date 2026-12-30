import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router-dom';
import { api, poll } from '../api.js';
import Badge from '../components/Badge.jsx';
import Composer from '../components/Composer.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import Timeline from '../components/Timeline.jsx';

export function ChatEmpty() {
  return (
    <div className="chat-empty">
      <Icon name="contact" size={56} />
      <h2>Your support conversations</h2>
      <p className="muted">Choose a ticket to see its messages and history, or start a new one.</p>
      <Link className="button" to="/new">New ticket</Link>
    </div>
  );
}

export default function Conversation() {
  const { id } = useParams();
  return <Thread key={id} id={id} />;
}

function Thread({ id }) {
  const refreshList = useOutletContext();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [deleting, setDeleting] = useState(false); // the delete warning is open

  // A slow background check must never replace something newer.
  const show = useCallback((next) => setData((old) => (old && old.ticket.version > next.ticket.version ? old : next)), []);
  const load = useCallback(() => api(`/tickets/${id}`).then(show).catch((err) => {
    if (err.status === 404) setGone(true);
    throw err;
  }), [id, show]);

  useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);
  useEffect(() => (gone ? undefined : poll(() => load().catch(() => {}))), [load, gone]);

  async function send(path, options) {
    setBusy(true);
    setError('');
    try {
      show(await api(`/tickets/${id}${path}`, options));
      refreshList();
      return true;
    } catch (err) {
      if (err.status === 409) await load().catch(() => {});
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function reply() {
    if (await send('/messages', { method: 'POST', body: { body, internal: false } })) setBody('');
  }

  async function remove() {
    setDeleting(false);
    setBusy(true);
    setError('');
    try {
      await api(`/tickets/${id}`, { method: 'DELETE', body: { version: data.ticket.version } });
      refreshList();
      navigate('/tickets', { replace: true }); // so Back does not lead to the deleted ticket
    } catch (err) {
      if (err.status === 409) await load().catch(() => {});
      setError(err.message);
      setBusy(false);
    }
  }

  if (gone) {
    return (
      <div className="chat-empty">
        <h2>This ticket is no longer available</h2>
        <p className="muted">It may have been deleted. Your other tickets are in the list.</p>
        <Link className="button" to="/tickets">Back to my tickets</Link>
      </div>
    );
  }
  if (!data) return <p className={`chat-empty ${error ? 'error' : 'muted'}`}>{error || 'Loading…'}</p>;
  const { ticket } = data;

  return (
    <>
      <div className="chat-head">
        <Link className="round back" to="/tickets" aria-label="Back to tickets"><Icon name="back" /></Link>
        <span className="avatar soft"><Icon name={ticket.category} /></span>
        <div className="chat-title">
          <strong>{ticket.subject}</strong>
          <span className="muted small">{ticket.ref} · {ticket.category} · {ticket.priority} priority</span>
        </div>
        {ticket.underReview ? <span className="badge note">Under review</span> : <Badge value={ticket.status} />}
        <button className="round trash" aria-label="Delete ticket" title="Delete ticket" disabled={busy} onClick={() => setDeleting(true)}><Icon name="trash" /></button>
      </div>
      <Timeline data={data} />
      {deleting && (
        <ConfirmDialog danger title="Delete this ticket?" confirmText="Delete ticket" onCancel={() => setDeleting(false)} onConfirm={remove}>
          <p className="confirm-change"><strong>{ticket.subject}</strong><br /><span className="muted small">{ticket.ref}</span></p>
          <p className="muted small">The whole chat will be deleted, and our team will no longer see it. This cannot be undone.</p>
        </ConfirmDialog>
      )}
      {error && <p className="error chat-foot" role="alert">{error}</p>}
      {ticket.permissions.statuses.includes('Closed') && (
        <div className="chat-foot row spread">
          <span className="small">Is your problem solved? Close the ticket, or reply to reopen it.</span>
          <button className="ghost" disabled={busy} onClick={() => send('', { method: 'PATCH', body: { version: ticket.version, status: 'Closed' } })}>Close ticket</button>
        </div>
      )}
      {ticket.permissions.reply ? (
        <Composer value={body} onChange={setBody} onSend={reply} busy={busy} placeholder="Type a message" />
      ) : (
        <p className="chat-foot muted">
          {ticket.underReview ? 'Our team is reviewing this ticket. You can reply once the review is done.' : <>This ticket is closed. <Link to="/new">Start a new one</Link> if you need more help.</>}
        </p>
      )}
    </>
  );
}
