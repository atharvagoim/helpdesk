import Avatar from './Avatar.jsx';

// Shown for an unassigned ticket: pick who handles it. Agents with the fewest open tickets come first.
export default function AssignSection({ people, userId, busy, onAssign }) {
  const rank = (p) => (p.role === 'agent' ? 0 : 1); // admins last
  const sorted = [...people].sort((a, b) => rank(a) - rank(b) || a.openTickets - b.openTickets);
  return (
    <section className="card assign" aria-label="Assign ticket">
      <h3>Assign ticket</h3>
      <p className="muted small">Nobody is handling this ticket yet. Choose who should.</p>
      <ul>
        {sorted.map((p) => (
          <li key={p.id}>
            <Avatar name={p.name} role={p.role} />
            <span className="assign-name">
              <strong>{p.name}{p.id === userId && ' (you)'}</strong>
              <span className="muted small">{p.openTickets} open {p.openTickets === 1 ? 'ticket' : 'tickets'}</span>
            </span>
            <button disabled={busy} aria-label={`Assign to ${p.name}`} onClick={() => onAssign(p.id)}>Assign</button>
          </li>
        ))}
      </ul>
    </section>
  );
}
