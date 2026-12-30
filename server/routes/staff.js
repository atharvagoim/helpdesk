import { Router } from 'express';
import { z } from 'zod';
import { Notification, Ticket, User } from '../models.js';
import { requireRole, publicUser } from '../auth.js';
import { visibleTickets } from '../lib/workflow.js';
import { ACTIVE } from '../lib/sla.js';
import { runBriefing } from '../lib/ai.js';
import { briefingContext, newPerDay, openWork, waitingList } from '../lib/dashboard.js';
import { aiLimiter } from '../lib/limits.js';
import { ticketRef } from '../lib/search.js';
import { STATUSES, PRIORITIES } from '../lib/constants.js';

const router = Router();
router.use(requireRole('agent', 'admin'));

// Who a ticket can be assigned to, with their current workload.
router.get('/agents', requireRole('admin'), async (_req, res) => {
  const [users, load] = await Promise.all([
    User.find({ role: { $in: ['agent', 'admin'] } }).sort({ name: 1 }).lean(),
    Ticket.aggregate([{ $match: { status: { $in: ACTIVE } } }, { $group: { _id: '$assignee', count: { $sum: 1 } } }]),
  ]);
  const counts = new Map(load.map((r) => [String(r._id), r.count]));
  res.json({ agents: users.map((u) => ({ ...publicUser(u), openTickets: counts.get(String(u._id)) ?? 0 })) });
});

// Polled by the header.
router.get('/unassigned-count', requireRole('admin'), async (_req, res) => {
  const [count, flagged] = await Promise.all([
    Ticket.countDocuments({ assignee: null, flag: null, status: { $in: ACTIVE } }),
    Ticket.countDocuments({ flag: { $ne: null } }),
  ]);
  res.json({ count, flagged });
});

// Only about tickets the user may still see: one given to somebody else, or deleted, drops out.
async function notificationsFor(user) {
  const rows = await Notification.find({ user: user._id }).sort({ at: -1 }).limit(50)
    .populate({ path: 'ticket', match: visibleTickets(user), select: 'number subject' })
    .lean();
  const items = rows.filter((n) => n.ticket).map((n) => ({
    id: String(n._id),
    type: n.type,
    text: n.text,
    read: n.read,
    at: n.at,
    ticket: { id: String(n.ticket._id), ref: ticketRef(n.ticket), subject: n.ticket.subject },
  }));
  return { items, unread: items.filter((n) => !n.read).length };
}

router.get('/notifications', async (req, res) => {
  res.json(await notificationsFor(req.user));
});

// Marks those of one ticket as read, or all of them.
router.post('/notifications/read', async (req, res) => {
  const { ticket } = z.object({ ticket: z.string().regex(/^[a-f0-9]{24}$/).optional() }).parse(req.body ?? {});
  await Notification.updateMany({ user: req.user._id, read: false, ...(ticket && { ticket }) }, { $set: { read: true } });
  res.json(await notificationsFor(req.user));
});

const isTimeZone = (tz) => {
  try { return Boolean(new Intl.DateTimeFormat('en', { timeZone: tz })); } catch { return false; }
};
const dashboardSchema = z.object({ tz: z.string().max(60).refine(isTimeZone).catch('UTC') });

router.get('/dashboard', async (req, res) => {
  const { tz } = dashboardSchema.parse(req.query);
  const admin = req.user.role === 'admin';
  const open = { $sum: { $cond: [{ $in: ['$status', ACTIVE] }, 1, 0] } };
  const group = (field) => [{ $group: { _id: `$${field}`, count: { $sum: 1 }, open } }];
  const [[facets], staff, work, trend] = await Promise.all([
    Ticket.aggregate([
      { $match: { ...visibleTickets(req.user), flag: null } },
      { $project: { status: 1, priority: 1, assignee: 1 } },
      { $facet: { status: group('status'), priority: group('priority'), assignee: group('assignee') } },
    ]),
    admin ? User.find({ role: { $in: ['agent', 'admin'] } }).sort({ name: 1 }).lean() : [req.user],
    openWork(req.user, 6),
    newPerDay(req.user, tz),
  ]);
  // count is every ticket, open only those still being worked on.
  const row = (rows, label, key = label, extra) => {
    const found = rows.find((r) => String(r._id) === String(key));
    return { label, count: found?.count ?? 0, open: found?.open ?? 0, ...extra };
  };

  res.json({
    total: facets.status.reduce((sum, r) => sum + r.count, 0),
    open: work.open,
    overdue: work.overdue,
    waiting: work.waiting,
    unassigned: admin ? work.unassigned : undefined,
    waitingTickets: await waitingList(work.tickets),
    trend,
    byStatus: STATUSES.map((label) => row(facets.status, label)),
    byPriority: PRIORITIES.map((label) => row(facets.priority, label)),
    byAssignee: [
      ...(admin ? [row(facets.assignee, 'Unassigned', null)] : []),
      ...staff.map((u) => row(facets.assignee, u.name, u._id, { role: u.role })),
    ],
  });
});

// AI summary of what is going on, from the tickets this person may see. Nothing is stored.
router.post('/briefing', aiLimiter, async (req, res) => {
  const [work, flagged] = await Promise.all([
    openWork(req.user, 25),
    req.user.role === 'admin' ? Ticket.countDocuments({ flag: { $ne: null } }) : null,
  ]);
  const { suggestion } = await runBriefing(await briefingContext(work, flagged));
  // Only tickets that were really in the data are linked, each once.
  const known = new Map(work.tickets.map((t) => [ticketRef(t), t]));
  const actions = [];
  for (const { ref, action } of suggestion.actions) {
    const ticket = known.get(ref);
    if (!ticket || actions.length === 4) continue;
    known.delete(ref);
    actions.push({ action, ticket: { id: String(ticket._id), ref, subject: ticket.subject } });
  }
  res.json({ overview: suggestion.overview, themes: suggestion.themes, actions, at: new Date() });
});

export default router;
