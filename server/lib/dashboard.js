import { Message, Ticket } from '../models.js';
import { ACTIVE, RESPONSE_HOURS, responseSla } from './sla.js';
import { ticketRef } from './search.js';
import { visibleTickets } from './workflow.js';
import { PRIORITIES } from './constants.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const TREND_DAYS = 14;

// Open work, and the tickets where the customer is waiting for us: nobody has replied yet, or they wrote last.
// Overdue first replies come first, then the highest priority, then the longest wait.
export async function openWork(user, limit) {
  const [{ counts, waiting }] = await Ticket.aggregate([
    { $match: { ...visibleTickets(user), flag: null, status: { $in: ACTIVE } } },
    { $set: { replies: { $filter: { input: '$history', cond: { $eq: ['$$this.type', 'reply'] } } } } },
    {
      $set: {
        lastReply: { $last: '$replies' },
        answered: { $in: [true, { $map: { input: '$replies', in: { $in: ['$$this.actorRole', ['agent', 'admin']] } } }] },
        dueAt: {
          $add: ['$createdAt', { $switch: { branches: Object.entries(RESPONSE_HOURS).map(([p, hours]) => ({ case: { $eq: ['$priority', p] }, then: hours * HOUR })), default: 0 } }],
        },
      },
    },
    {
      $set: {
        overdue: { $and: [{ $not: '$answered' }, { $lt: ['$dueAt', new Date()] }] },
        waiting: { $or: [{ $not: '$answered' }, { $eq: ['$lastReply.actorRole', 'customer'] }] },
        waitingSince: { $ifNull: ['$lastReply.at', '$createdAt'] },
        rank: { $indexOfArray: [PRIORITIES, '$priority'] },
      },
    },
    {
      $facet: {
        counts: [{
          $group: {
            _id: null,
            open: { $sum: 1 },
            overdue: { $sum: { $cond: ['$overdue', 1, 0] } },
            waiting: { $sum: { $cond: ['$waiting', 1, 0] } },
            unassigned: { $sum: { $cond: [{ $eq: ['$assignee', null] }, 1, 0] } },
          },
        }],
        waiting: [{ $match: { waiting: true } }, { $sort: { overdue: -1, rank: -1, waitingSince: 1, _id: 1 } }, { $limit: limit }, { $unset: ['replies', 'lastReply'] }],
      },
    },
  ]);
  const { open = 0, overdue = 0, waiting: waitingCount = 0, unassigned = 0 } = counts[0] ?? {};
  return { open, overdue, waiting: waitingCount, unassigned, tickets: waiting };
}

export async function waitingList(tickets) {
  await Ticket.populate(tickets, ['customer', 'assignee'].map((path) => ({ path, select: 'name', options: { lean: true } })));
  return tickets.map((t) => ({
    id: String(t._id),
    ref: ticketRef(t),
    subject: t.subject,
    priority: t.priority,
    customer: t.customer?.name,
    assignee: t.assignee?.name ?? null,
    waitingSince: t.waitingSince,
    sla: responseSla(t),
  }));
}

// New tickets per day, in the viewer's own time zone. Days without tickets are included.
export async function newPerDay(user, timezone) {
  const rows = await Ticket.aggregate([
    { $match: { ...visibleTickets(user), flag: null, createdAt: { $gte: new Date(Date.now() - (TREND_DAYS + 1) * DAY) } } },
    { $group: { _id: { $dateToString: { date: '$createdAt', format: '%Y-%m-%d', timezone } }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map((r) => [r._id, r.count]));
  const today = Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format());
  return Array.from({ length: TREND_DAYS }, (_, i) => {
    const day = new Date(today - (TREND_DAYS - 1 - i) * DAY).toISOString().slice(0, 10);
    return { day, count: counts.get(day) ?? 0 };
  });
}

// What the AI reads for the dashboard summary. No customer or staff names, and no internal notes.
export async function briefingContext(work, flagged) {
  const latest = await Message.aggregate([
    { $match: { ticket: { $in: work.tickets.map((t) => t._id) }, internal: false } },
    { $sort: { ticket: 1, createdAt: 1 } },
    { $group: { _id: '$ticket', body: { $last: '$body' } } },
  ]);
  const bodies = new Map(latest.map((m) => [String(m._id), m.body]));
  return {
    openTickets: work.open,
    overdueForFirstReply: work.overdue,
    waitingForOurReply: work.waiting,
    ...(flagged !== null && { unassigned: work.unassigned, flaggedForAdminReview: flagged }),
    tickets: work.tickets.map((t) => ({
      ref: ticketRef(t),
      subject: t.subject,
      category: t.category,
      priority: t.priority,
      assigned: Boolean(t.assignee),
      overdue: t.overdue,
      hoursWaiting: Math.round((Date.now() - t.waitingSince) / HOUR),
      latestMessage: (bodies.get(String(t._id)) ?? t.description).slice(0, 400),
    })),
  };
}
