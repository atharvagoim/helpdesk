// All business rules for who may do what, kept in one place so they are easy to test.
const STAFF_TRANSITIONS = {
  Open: ['In Progress', 'Resolved', 'Closed'],
  'In Progress': ['Open', 'Resolved', 'Closed'],
  Resolved: ['In Progress', 'Closed'],
  Closed: [],
};

const sameId = (a, b) => Boolean(a && b) && String(a._id ?? a) === String(b._id ?? b);

// Database filter for the tickets a user may see. Anything else looks like it doesn't exist.
// Agents see only tickets assigned to them. Unassigned tickets are for admins to hand out.
export function visibleTickets(user) {
  if (user.role === 'admin') return {};
  if (user.role === 'agent') return { assignee: user._id };
  return { customer: user._id };
}

// Admins manage every ticket. Agents manage only their own.
export function canManage(user, ticket) {
  if (user.role === 'admin') return true;
  return user.role === 'agent' && sameId(ticket.assignee, user);
}

export function allowedStatuses(user, ticket) {
  if (user.role === 'customer') return ticket.status === 'Resolved' ? ['Closed'] : [];
  if (!canManage(user, ticket)) return [];
  if (user.role === 'admin' && ticket.status === 'Closed') return ['Open'];
  return STAFF_TRANSITIONS[ticket.status];
}

// An admin's lock ends by itself after this long without a reply or typing.
export const LOCK_MINUTES = 15;
export const newLock = (user) => ({ by: user._id, name: user.name, until: new Date(Date.now() + LOCK_MINUTES * 60 * 1000) });

// The lock in force, if any. An expired one counts as no lock.
export const activeLock = (ticket) => (ticket.lock && ticket.lock.until > new Date() ? ticket.lock : null);

// While an admin holds the lock, the agent can only read.
export const isLockedOut = (user, ticket) => user.role === 'agent' && Boolean(activeLock(ticket));

// Admins lock a ticket before replying to the customer, unless it is their own and nobody else holds it.
export function canReply(user, ticket) {
  if (!canManage(user, ticket)) return false;
  const lock = activeLock(ticket);
  if (user.role === 'admin') return lock ? sameId(lock.by, user) : sameId(ticket.assignee, user);
  return !lock;
}

// How long a flagged ticket waits for an admin before it is deleted.
export const FLAG_DAYS = 5;

// The AI sets the first priority; after that only admins change it.
export const canSetPriority = (user, ticket) => user.role === 'admin' && ticket.status !== 'Closed';

// Agents may release their own ticket; only admins may assign one.
export function canAssign(user, ticket, assigneeId) {
  if (ticket.status === 'Closed' && user.role !== 'admin') return false;
  if (user.role === 'admin') return true;
  return canManage(user, ticket) && assigneeId === null;
}

// Automatic changes triggered by a customer-visible reply.
export function afterReply(user, ticket) {
  const changes = {};
  if (user.role === 'customer') {
    if (ticket.status === 'Resolved') changes.status = ticket.assignee ? 'In Progress' : 'Open';
  } else {
    if (ticket.status === 'Open') changes.status = 'In Progress';
    if (!ticket.assignee) changes.assignee = user._id;
  }
  return changes;
}
