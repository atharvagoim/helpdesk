import { useEffect, useState } from 'react';
import { when, duration } from '../api.js';

// Time left to send the first reply. Counts down while the page is open.
export default function SlaBadge({ sla }) {
  const [now, setNow] = useState(Date.now());
  const pending = sla?.state === 'pending';
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, [pending]);

  if (!sla || sla.state === 'none') return <span className="muted">–</span>;
  if (sla.state === 'met') return <span className="badge resolved">Replied in time</span>;
  if (sla.state === 'late') return <span className="badge high">Replied late</span>;
  const left = new Date(sla.dueAt) - now;
  return left < 0
    ? <span className="badge urgent" title={`Reply was due ${when(sla.dueAt)}`}>Overdue by {duration(-left)}</span>
    : <span className="badge open" title={`Reply due ${when(sla.dueAt)}`}>Due in {duration(left)}</span>;
}
