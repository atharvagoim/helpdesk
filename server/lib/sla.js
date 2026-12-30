// First-response deadlines: how long a customer should wait for the first staff reply.
// Everything is derived from createdAt, priority and history, so nothing extra is stored.
export const RESPONSE_HOURS = { Urgent: 4, High: 8, Medium: 24, Low: 72 };
export const ACTIVE = ['Open', 'In Progress'];

const HOUR = 60 * 60 * 1000;
const STAFF_REPLY = { type: 'reply', actorRole: { $in: ['agent', 'admin'] } };

// state: pending (waiting for a reply), met, late, or none (finished without needing a reply).
export function responseSla(ticket) {
  const dueAt = new Date(ticket.createdAt.getTime() + RESPONSE_HOURS[ticket.priority] * HOUR);
  const reply = ticket.history.find((e) => e.type === 'reply' && e.actorRole !== 'customer');
  if (reply) return { dueAt, state: reply.at <= dueAt ? 'met' : 'late' };
  return { dueAt, state: ACTIVE.includes(ticket.status) && !ticket.flag ? 'pending' : 'none' };
}

// Database version of "pending and past its deadline".
export function overdueFilter(now = Date.now()) {
  return {
    flag: null,
    status: { $in: ACTIVE },
    history: { $not: { $elemMatch: STAFF_REPLY } },
    $or: Object.entries(RESPONSE_HOURS).map(([priority, hours]) => ({
      priority,
      createdAt: { $lt: new Date(now - hours * HOUR) },
    })),
  };
}
