import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, CATEGORIES, poll, PRIORITIES, timeLeft, when } from '../api.js';
import AiPanel from '../components/AiPanel.jsx';
import AssignSection from '../components/AssignSection.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import Icon from '../components/Icon.jsx';
import PropertyMenu from '../components/PropertyMenu.jsx';
import ReplyArea from '../components/ReplyArea.jsx';
import ReviewActions from '../components/ReviewActions.jsx';
import SlaBadge from '../components/SlaBadge.jsx';
import Timeline from '../components/Timeline.jsx';

// What the agent should know before a status change.
const STATUS_WARNINGS = {
  Resolved: 'The customer will be told that their ticket is resolved.',
  Closed: 'The customer will be told, and only an admin can reopen a closed ticket.',
};

const RENEW_BELOW = 10 * 60 * 1000; // typing keeps the lock going once less than this is left

const same = (list) => list.map((v) => [v, v]);

export default function TicketDetail(props) {
  const { id } = useParams();
  return <Ticket key={id} id={id} {...props} />;
}

// A ticket as admin and agents see it: the conversation, with its settings on top and tools beside it.
function Ticket({ id, user, aiEnabled, onChanged }) {
  const navigate = useNavigate();
  const back = useLocation().state?.back ?? '/tickets'; // the list tab this was opened from
  const isAdmin = user.role === 'admin';
  const [data, setData] = useState(null);
  const [agents, setAgents] = useState([]);
  const [error, setError] = useState('');
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const [locking, setLocking] = useState(false); // the "unlock and reply" question is open
  const [unlocking, setUnlocking] = useState(false); // the "remove another admin's lock" question is open
  const [pending, setPending] = useState(null); // changes waiting for the agent to confirm

  // A slow background check must never replace something newer.
  const show = useCallback((next) => setData((old) => (old && old.ticket.version > next.ticket.version ? old : next)), []);
  const load = useCallback(() => api(`/tickets/${id}`).then(show).catch((err) => {
    if (err.status === 404) setGone(true);
    throw err;
  }), [id, show]);

  useEffect(() => { load().catch((e) => setError(e.message)); }, [load]);
  useEffect(() => (gone ? undefined : poll(() => load().catch(() => {}))), [load, gone]);
  // Again after each assignment, so the open ticket counts stay right.
  const assigneeId = data?.ticket.assignee?.id;
  useEffect(() => {
    if (isAdmin) api('/staff/agents').then((d) => setAgents(d.agents)).catch(() => {});
  }, [isAdmin, assigneeId]);

  // A long reply must not lose its lock halfway.
  const lock = data?.ticket.lock;
  const renewing = useRef(false);
  useEffect(() => {
    if (!body || !lock?.mine || renewing.current || new Date(lock.until) - Date.now() > RENEW_BELOW) return;
    renewing.current = true;
    api(`/tickets/${id}/lock`, { method: 'POST' }).then(show).catch(() => {}).finally(() => { renewing.current = false; });
  }, [body, lock, id, show]);

  if (gone) {
    return (
      <div className="chat-empty">
        <h2>This ticket is not available</h2>
        <p className="muted">It may have been deleted or given to someone else.</p>
        <Link className="button" to={back}>Back to tickets</Link>
      </div>
    );
  }
  if (!data) return error ? <div><p className="error" role="alert">{error}</p><Link to={back}>Back to tickets</Link></div> : <p className="muted">Loading…</p>;
  const { ticket } = data;
  const perms = ticket.permissions;
  const asNote = internal || !perms.reply;
  const flagged = Boolean(ticket.flag);
  const handler = ticket.assignee && ticket.assignee.id !== user.id ? ticket.assignee.name : ''; // someone else on this ticket

  async function send(promise) {
    setBusy(true);
    setError('');
    try {
      const next = await promise;
      if (next.released || next.deleted) navigate(back, { replace: true });
      else show(next);
      onChanged();
      return true;
    } catch (err) {
      if ([409, 423].includes(err.status)) await load().catch(() => {}); // show the newer version
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const update = (changes) => send(api(`/tickets/${id}`, { method: 'PATCH', body: { version: ticket.version, ...changes } }));

  // Agents confirm a new status or category first, also when it comes from an AI suggestion.
  const differs = (changes) => ['status', 'category'].filter((key) => changes[key] && changes[key] !== ticket[key]);
  const change = (changes) => (!isAdmin && differs(changes).length ? setPending(changes) : update(changes));
  const pendingField = pending && (pending.status ? 'status' : 'category');

  async function submit() {
    if (await send(api(`/tickets/${id}/messages`, { method: 'POST', body: { body, internal: asNote } }))) setBody('');
  }

  async function lockAndReply() {
    setLocking(false);
    if (await send(api(`/tickets/${id}/lock`, { method: 'POST' }))) setInternal(false);
  }
  const unlock = () => { setUnlocking(false); return send(api(`/tickets/${id}/unlock`, { method: 'POST' })); };

  return (
    <div className="desk">
      <section className="desk-chat" aria-label="Conversation">
        <div className="chat-head">
          <Link className="round" to={back} aria-label="Back to tickets"><Icon name="back" /></Link>
          <div className="chat-title">
            <h2 title={ticket.subject}>{ticket.subject}</h2>
            <span className="muted small">{ticket.ref} · {ticket.customer?.name} · Opened {when(ticket.createdAt)}</span>
          </div>
          {!flagged && (
            <div className="properties" role="group" aria-label="Manage ticket">
              <PropertyMenu label="Status" value={ticket.status} options={same([ticket.status, ...perms.statuses])}
                locked={!perms.statuses.length} busy={busy} onChange={(status) => change({ status })} />
              <PropertyMenu label="Priority" value={ticket.priority} options={same(PRIORITIES)}
                locked={!perms.priority} busy={busy} onChange={(priority) => update({ priority })} />
              <PropertyMenu label="Category" value={ticket.category} options={same(CATEGORIES)}
                locked={!perms.manage || ticket.status === 'Closed'} busy={busy} onChange={(category) => change({ category })} />
              <PropertyMenu label="Assignee" value={ticket.assignee?.id ?? ''} text={ticket.assignee?.name ?? 'Unassigned'}
                options={[['', 'Unassigned'], ...agents.map((a) => [a.id, a.name])]}
                locked={!isAdmin} busy={busy} onChange={(assignee) => update({ assignee: assignee || null })} />
              {ticket.sla.state !== 'none' && <div className="property"><span className="property-label">First reply</span><span className="property-value"><SlaBadge sla={ticket.sla} /></span></div>}
              {isAdmin && lock && (
                <button className="release" disabled={busy} title={`Locked by ${lock.mine ? 'you' : lock.name}`} onClick={() => (lock.mine ? unlock() : setUnlocking(true))}><Icon name="lock" size={16} />Remove lock</button>
              )}
              {!isAdmin && perms.manage && ticket.status !== 'Closed' && (
                <button className="release" disabled={busy} title="Give this ticket back to the admin" onClick={() => update({ assignee: null })}><Icon name="release" size={16} />Release</button>
              )}
            </div>
          )}
        </div>

        {flagged && (
          <div className="review">
            <div>
              <strong>Flagged for review</strong>
              <p className="small">{ticket.flag.reason} Deleted automatically in {timeLeft(ticket.flag.deleteAt)} unless you mark it as normal.</p>
            </div>
            {perms.review && (
              <ReviewActions ticket={ticket} busy={busy}
                onApprove={(priority) => send(api(`/tickets/${id}/approve`, { method: 'POST', body: { version: ticket.version, priority } }))}
                onDelete={() => send(api(`/tickets/${id}`, { method: 'DELETE', body: { version: ticket.version } }))} />
            )}
          </div>
        )}

        <Timeline data={data} staff />
        {error && <p className="error chat-foot" role="alert">{error}</p>}
        {!flagged && (
          <ReplyArea perms={perms} lock={lock} handler={handler} busy={busy} body={body} setBody={setBody} internal={internal} setInternal={setInternal}
            onAskLock={() => setLocking(true)} onUnlock={unlock} onSend={submit} />
        )}
      </section>

      <aside className="desk-side">
        {isAdmin && !flagged && !ticket.assignee && ticket.status !== 'Closed' && (
          <AssignSection people={agents} userId={user.id} busy={busy} onAssign={(assignee) => update({ assignee })} />
        )}
        {!flagged && (
          <AiPanel ticket={ticket} enabled={aiEnabled} onApply={change}
            onUseReply={(text) => { setInternal(false); setBody(text); if (!perms.reply) setLocking(true); }}
            onAddNote={(text) => { setInternal(true); setBody(text); }} />
        )}
        <section className="card">
          <h3>History</h3>
          <ul className="history">
            {ticket.history.map((e, i) => (
              <li key={i}>
                <span>{e.detail}{e.internal && <span className="badge note">internal</span>}</span>
                <span className="muted small">{e.by} · {when(e.at)}</span>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      {locking && (
        <ConfirmDialog title="Unlock and reply?" confirmText="Unlock and reply" onCancel={() => setLocking(false)} onConfirm={lockAndReply}>
          <p className="confirm-change"><strong>{ticket.subject}</strong><br /><span className="muted small">{ticket.ref}</span></p>
          <p className="muted small">
            {lock && !lock.mine && `${lock.name} is replying now and will be stopped. `}
            {handler ? `${handler} cannot reply or change this ticket until you finish.` : 'This ticket is assigned to you once you reply.'}
            {handler && ' It also unlocks by itself after 15 minutes without activity.'}
          </p>
        </ConfirmDialog>
      )}

      {unlocking && lock && (
        <ConfirmDialog title="Remove lock?" confirmText="Remove lock" onCancel={() => setUnlocking(false)} onConfirm={unlock}>
          <p className="confirm-change"><strong>{ticket.subject}</strong><br /><span className="muted small">{ticket.ref}</span></p>
          <p className="muted small">{lock.name} is replying now and will be stopped.{handler && ` ${handler} can reply again.`}</p>
        </ConfirmDialog>
      )}

      {pending && (
        <ConfirmDialog title={`Change ${pendingField}?`} confirmText={`Change to ${pending[pendingField]}`}
          onCancel={() => setPending(null)} onConfirm={() => { setPending(null); update(pending); }}>
          <p className="confirm-change"><span>{ticket[pendingField]}</span> → <strong>{pending[pendingField]}</strong></p>
          <p className="muted small">{ticket.ref} · {STATUS_WARNINGS[pending.status] ?? 'The customer will see this change in their chat.'}</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
