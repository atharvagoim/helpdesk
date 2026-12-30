import { useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { api, PRIORITIES, when } from '../api.js';
import { useTickets } from '../useTickets.js';
import Avatar from '../components/Avatar.jsx';
import Badge from '../components/Badge.jsx';
import FilterBar, { allowed } from '../components/FilterBar.jsx';
import FlaggedSection from '../components/FlaggedSection.jsx';
import SelectMenu from '../components/SelectMenu.jsx';
import SlaBadge from '../components/SlaBadge.jsx';

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ value: p, text: p }));
const agentOptions = (people) => people.map((a) => ({ value: a.id, text: a.name, hint: `${a.openTickets} open`, icon: <Avatar name={a.name} role={a.role} /> }));

// One list with its own paging.
function TicketSection({ filters, assignee = '', staff, showAssignee, assignTo, onUpdate, onTotal, refresh, empty = 'No tickets found.', children }) {
  const { pathname, search } = useLocation();
  const back = pathname + search; // the ticket page returns to this tab
  const [page, setPage] = useState(1);
  const { data, setData, error } = useTickets({ ...filters, assignee, page }, refresh);
  const [saving, setSaving] = useState('');

  // Keep the row's new version so a second change right after the first is not rejected.
  async function update(ticket, changes) {
    setSaving(ticket.id);
    const saved = await onUpdate(ticket, changes);
    if (saved) setData((d) => ({ ...d, tickets: d.tickets.map((t) => (t.id === saved.id ? saved : t)) }));
    setSaving('');
  }

  useEffect(() => setPage(1), [filters, assignee]);

  useEffect(() => { if (data && page > data.pages) setPage(data.pages); }, [data, page]);
  useEffect(() => { if (data) onTotal?.(data.total); }, [data, onTotal]);

  return (
    <section>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      {!data ? !error && <p className="muted">Loading…</p> : data.tickets.length === 0 ? (
        <p className="muted empty">{empty}</p>
      ) : (
        <div className="table">
          <table>
            <thead>
              <tr>
                <th>ID</th><th>Subject</th>{staff && <th>Customer</th>}<th>Category</th><th>Priority</th><th>Status</th>{staff && <th>First reply</th>}{showAssignee && <th>Assignee</th>}{assignTo && <th>Assign to</th>}<th>Created</th><th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {data.tickets.map((t) => (
                <tr key={t.id}>
                  <td className="ref"><Link to={`/tickets/${t.id}`} state={{ back }}>{t.ref}</Link></td>
                  <td><Link className="row-link" to={`/tickets/${t.id}`} state={{ back }}>{t.subject}</Link></td>
                  {staff && <td>{t.customer?.name}</td>}
                  <td>{t.category}</td>
                  <td>
                    {assignTo && t.status !== 'Closed' ? (
                      <SelectMenu label={`Priority of ${t.ref}`} value={t.priority} options={PRIORITY_OPTIONS} disabled={saving === t.id} onChange={(priority) => update(t, { priority })} />
                    ) : <Badge value={t.priority} />}
                  </td>
                  <td><Badge value={t.status} /></td>
                  {staff && <td><SlaBadge sla={t.sla} /></td>}
                  {showAssignee && <td>{t.assignee?.name}</td>}
                  {assignTo && (
                    <td>
                      <SelectMenu accent label={`Assign ${t.ref}`} placeholder="Choose agent" options={agentOptions(assignTo)} disabled={saving === t.id} onChange={(assignee) => update(t, { assignee })} />
                    </td>
                  )}
                  <td className="muted">{when(t.createdAt)}</td>
                  <td className="muted">{when(t.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && data.pages > 1 && (
        <div className="row">
          <button className="ghost" disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>Previous</button>
          <span>Page {data.page} of {data.pages}</span>
          <button className="ghost" disabled={data.page >= data.pages} onClick={() => setPage(data.page + 1)}>Next</button>
        </div>
      )}
    </section>
  );
}

const NO_FILTERS = { q: '', status: '', priority: '', category: '', days: '', overdue: '', sort: '' };

const TABS = [['assigned', 'Assigned'], ['unassigned', 'Unassigned'], ['flagged', 'Flagged']];

export default function TicketList({ role, news, onAssigned }) {
  const admin = role === 'admin';
  const [assignee, setAssignee] = useState('assigned');
  const [agents, setAgents] = useState([]);
  const [changes, setChanges] = useState(0);
  const [updateError, setUpdateError] = useState('');
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState(() => Object.fromEntries(Object.keys(NO_FILTERS).map((key) => [key, allowed(key, params.get(key) ?? '')])));
  const view = TABS.some(([key]) => key === params.get('view')) ? params.get('view') : 'assigned';
  const [totals, setTotals] = useState({});
  const [onTotal] = useState(() => Object.fromEntries(TABS.map(([key]) => [key, (total) => setTotals((old) => ({ ...old, [key]: total }))])));
  const refresh = `${changes}-${news}`; // reload when tickets are assigned here or new ones arrive

  // The address keeps the tab and filters, so coming back from a ticket shows the same list.
  useEffect(() => {
    const timer = setTimeout(() => {
      const next = new URLSearchParams(Object.entries({ view: admin ? params.get('view') : '', ...filters }).filter(([, value]) => value));
      if (next.toString() !== params.toString()) setParams(next, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [admin, filters, params, setParams]);

  useEffect(() => {
    if (admin) api('/staff/agents').then((d) => setAgents(d.agents)).catch(() => {});
  }, [admin, refresh]);

  async function update(ticket, changes) {
    setUpdateError('');
    let saved = null;
    try {
      const data = await api(`/tickets/${ticket.id}`, { method: 'PATCH', body: { version: ticket.version, ...changes } });
      saved = data.ticket;
    } catch (err) {
      setUpdateError(`${ticket.ref}: ${err.message}`);
    }
    setChanges((n) => n + 1);
    onAssigned();
    return saved;
  }

  return (
    <>
      <h2 className="sr-only">{admin ? 'All tickets' : 'My tickets'}</h2>
      <FilterBar filters={filters} onChange={setFilters} onClear={() => setFilters(NO_FILTERS)} />
      {admin ? (
        <>
          <div className="tabs" role="group" aria-label="Ticket lists">
            {TABS.map(([key, label]) => (
              <button key={key} aria-pressed={view === key} onClick={() => setParams({ view: key }, { replace: true })}>
                {label}{key in totals && <span className="tab-count">{totals[key]}</span>}
              </button>
            ))}
          </div>
          {updateError && <p className="error" role="alert">{updateError}</p>}
          {/* All three stay loaded, so every tab shows how many tickets match the search. */}
          <div hidden={view !== 'assigned'}>
            <TicketSection filters={filters} assignee={assignee} staff showAssignee refresh={refresh} onTotal={onTotal.assigned} empty="No assigned tickets found.">
              <div className="tab-tools">
                <SelectMenu label="Assignee" value={assignee} onChange={setAssignee} options={[
                  { value: 'assigned', text: 'All assignees' },
                  { value: 'me', text: 'Assigned to me' },
                  ...agentOptions(agents.filter((a) => a.role === 'agent')),
                ]} />
              </div>
            </TicketSection>
          </div>
          <div hidden={view !== 'unassigned'}>
            <TicketSection filters={filters} assignee="unassigned" staff assignTo={agents} onUpdate={update} refresh={refresh} onTotal={onTotal.unassigned} empty="No unassigned tickets found." />
          </div>
          <div hidden={view !== 'flagged'}>
            <FlaggedSection filters={filters} refresh={refresh} onTotal={onTotal.flagged} onReviewed={() => { setChanges((n) => n + 1); onAssigned(); }} />
          </div>
        </>
      ) : (
        <TicketSection filters={filters} staff refresh={refresh} />
      )}
    </>
  );
}
