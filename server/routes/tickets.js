import { Router } from 'express';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Ticket, Message, User, nextTicketNumber } from '../models.js';
import { requireRole, isStaff } from '../auth.js';
import { HttpError } from '../lib/errors.js';
import { STATUSES, PRIORITIES, CATEGORIES } from '../lib/constants.js';
import { FLAG_DAYS, visibleTickets, canManage, canSetPriority, canAssign, canReply, allowedStatuses, afterReply, activeLock, isLockedOut, newLock } from '../lib/workflow.js';
import { ticketRef, searchFilter, nameFilter } from '../lib/search.js';
import { responseSla, overdueFilter } from '../lib/sla.js';
import { runAi, screenTicket } from '../lib/ai.js';
import { aiLimiter } from '../lib/limits.js';
import { notify } from '../lib/email.js';
import { alertStaff } from '../lib/notifications.js';

const router = Router();

const createSchema = z.object({
  subject: z.string().trim().min(5, 'Subject needs at least 5 characters').max(150),
  description: z.string().trim().min(10, 'Description needs at least 10 characters').max(5000),
  category: z.enum(CATEGORIES),
});

const updateSchema = z
  .object({
    version: z.number().int().min(0),
    status: z.enum(STATUSES).optional(),
    priority: z.enum(PRIORITIES).optional(),
    category: z.enum(CATEGORIES).optional(),
    assignee: z.string().regex(/^[a-f0-9]{24}$/).nullable().optional(),
    fromAiSuggestion: z.boolean().optional(),
  })
  .strict();

const messageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(5000),
  internal: z.boolean().default(false),
});

const approveSchema = z.object({ version: z.number().int().min(0), priority: z.enum(PRIORITIES) });
const deleteSchema = z.object({ version: z.number().int().min(0) });

const listSchema = z.object({
  status: z.enum(STATUSES).optional(),
  priority: z.enum(PRIORITIES).optional(),
  category: z.enum(CATEGORIES).optional(),
  assignee: z.union([z.enum(['me', 'assigned', 'unassigned', 'flagged']), z.string().regex(/^[a-f0-9]{24}$/)]).optional(),
  days: z.coerce.number().int().min(1).max(365).optional(), // created within the last N days
  overdue: z.literal('true').optional(), // staff only
  sort: z.enum(['updated', 'newest', 'oldest']).default('updated'),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

const event = (user, type, detail, internal = false) => ({
  type,
  detail,
  internal,
  actorName: user.name,
  actorRole: user.role,
});

async function findTicket(user, id) {
  if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Ticket not found');
  const ticket = await Ticket.findOne({ _id: id, ...visibleTickets(user) })
    .populate('customer', 'name email')
    .populate('assignee', 'name email')
    .lean();
  if (!ticket) throw new HttpError(404, 'Ticket not found');
  return ticket;
}

// Shown to the customer as the second message. It is a history event of its own type, so it
// does not count as a staff reply and the first-response deadline keeps running.
const welcome = () =>
  event({ name: 'HelpDesk', role: 'system' }, 'auto', 'Thanks for contacting us. We will assign an agent to look into this and get back to you here.');

function assertReviewed(ticket) {
  if (ticket.flag) throw new HttpError(409, 'This ticket is waiting for review');
}

function assertNotLockedOut(user, ticket) {
  if (isLockedOut(user, ticket)) throw new HttpError(423, `${activeLock(ticket).name} is replying to this ticket. It unlocks when they finish`);
}

const admins = () => User.find({ role: 'admin' }).select('name email').lean();

const person = (u) => (u ? { id: String(u._id), name: u.name } : null);

// The only place a ticket is turned into a response.
function serialize(ticket, user, { withHistory = false } = {}) {
  const staff = isStaff(user);
  const out = {
    id: String(ticket._id),
    number: ticket.number,
    ref: ticketRef(ticket),
    subject: ticket.subject,
    category: ticket.category,
    priority: ticket.priority,
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: staff ? ticket.updatedAt : ticket.lastPublicActivityAt,
    version: ticket.version,
  };
  // Customers learn that a review is happening, not why.
  if (!staff) out.underReview = Boolean(ticket.flag);
  if (staff) {
    out.flag = ticket.flag ? { reason: ticket.flag.reason, deleteAt: ticket.flag.deleteAt } : null;
    out.customer = person(ticket.customer);
    out.assignee = person(ticket.assignee);
    out.sla = responseSla(ticket);
    const lock = activeLock(ticket);
    out.lock = lock && { name: lock.name, until: lock.until, mine: String(lock.by) === String(user._id) };
  }
  if (withHistory) {
    out.description = ticket.description;
    out.history = ticket.history
      .filter((e) => staff || !e.internal)
      .map((e) => ({
        type: e.type,
        detail: e.detail,
        internal: e.internal,
        by: !staff && e.actorRole !== 'customer' ? 'Support team' : e.actorName,
        at: e.at,
      }));
    const flagged = Boolean(ticket.flag);
    const closed = ticket.status === 'Closed';
    const lockedOut = isLockedOut(user, ticket);
    const reply = !flagged && !closed && (!staff || canReply(user, ticket));
    out.permissions = {
      review: flagged && user.role === 'admin',
      manage: !flagged && !lockedOut && canManage(user, ticket),
      priority: !flagged && canSetPriority(user, ticket),
      statuses: flagged || lockedOut ? [] : allowedStatuses(user, ticket),
      reply,
      note: staff && !flagged && !lockedOut,
      takeOver: user.role === 'admin' && !flagged && !closed && !reply, // must lock the ticket to reply
    };
  }
  return out;
}

const messagesFor = (user, ticket) =>
  Message.find({ ticket: ticket._id, ...(isStaff(user) ? {} : { internal: false }) })
    .sort({ createdAt: 1, _id: 1 })
    .populate('author', 'name role')
    .lean();

const serializeMessage = (m) => ({
  id: String(m._id),
  body: m.body,
  internal: m.internal,
  author: { name: m.author?.name, role: m.author?.role },
  createdAt: m.createdAt,
});

// Everything the ticket page shows. Takes the loaded ticket, so it is never read twice.
async function detail(user, ticket) {
  const messages = await messagesFor(user, ticket);
  return { ticket: serialize(ticket, user, { withHistory: true }), messages: messages.map(serializeMessage) };
}

// Write only if nobody else changed the ticket since it was read. Returns the ticket as it is now.
async function applyUpdate(ticket, expectedVersion, set, events, assignee = ticket.assignee) {
  const updated = await Ticket.findOneAndUpdate(
    { _id: ticket._id, version: expectedVersion },
    { $set: set, $push: { history: { $each: events } }, $inc: { version: 1 } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) throw new HttpError(409, 'This ticket was changed by someone else. Reload and try again');
  return { ...updated, customer: ticket.customer, assignee };
}

router.get('/', async (req, res) => {
  const { status, priority, category, assignee, days, overdue, sort, q, page } = listSchema.parse(req.query);
  const filter = { ...visibleTickets(req.user) };
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (category) filter.category = category;
  // Admin only: for anyone else this would overwrite the visibility filter.
  if (req.user.role === 'admin') filter.flag = assignee === 'flagged' ? { $ne: null } : null;
  if (assignee && assignee !== 'flagged' && req.user.role === 'admin') {
    const groups = { me: req.user._id, assigned: { $ne: null }, unassigned: null };
    filter.assignee = assignee in groups ? groups[assignee] : assignee;
  }
  if (days) filter.createdAt = { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) };
  if (q) {
    const customers = isStaff(req.user) ? await User.find(nameFilter(q)).distinct('_id') : [];
    Object.assign(filter, searchFilter(q, customers));
  }
  // $and keeps these conditions separate from the search and status filters above.
  if (overdue && isStaff(req.user)) filter.$and = [overdueFilter()];
  const order = {
    updated: isStaff(req.user) ? { updatedAt: -1 } : { lastPublicActivityAt: -1 },
    newest: { createdAt: -1 },
    oldest: { createdAt: 1 },
  }[sort];

  const limit = 20;
  const [tickets, total] = await Promise.all([
    Ticket.find(filter)
      .select(isStaff(req.user) ? '-description' : '-description -history') // not shown in lists
      .sort({ ...order, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate('customer', 'name')
      .populate('assignee', 'name')
      .lean(),
    Ticket.countDocuments(filter),
  ]);
  res.json({ tickets: tickets.map((t) => serialize(t, req.user)), total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// Each new ticket makes an AI call, so cap how fast one customer can create them.
const createLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  keyGenerator: (req) => String(req.user._id),
  message: { error: 'Too many new tickets. Wait a minute and try again' },
});

router.post('/', requireRole('customer'), createLimiter, async (req, res) => {
  const data = createSchema.parse(req.body); // any priority sent by the customer is dropped here
  const screen = await screenTicket(data);
  const { priority } = screen;
  const ticket = await Ticket.create({
    ...data,
    priority,
    flag: screen.flagged ? { reason: screen.reason, deleteAt: new Date(Date.now() + FLAG_DAYS * 24 * 60 * 60 * 1000) } : null,
    customer: req.user._id,
    number: await nextTicketNumber(),
    history: [
      event(req.user, 'created', 'Ticket created'),
      event({ name: 'AI', role: 'ai' }, screen.flagged ? 'flagged' : 'priority', screen.detail, true),
      ...(screen.flagged ? [] : [welcome()]), // flagged tickets get it once approved
    ],
  });
  const recipients = await admins();
  await Promise.all([
    notify(req.user, ticket, 'We received your ticket'),
    ...recipients.map((admin) => notify(admin, ticket, screen.flagged ? 'Ticket flagged for your review' : `New ${ticket.priority} ticket needs assigning`)),
    alertStaff(recipients, req.user, ticket, screen.flagged ? 'flagged' : 'new', screen.flagged ? 'A ticket was flagged for your review' : `New ${ticket.priority} ticket from ${req.user.name}`),
  ]);
  const created = { ...ticket.toObject(), customer: req.user };
  res.status(201).json({ ticket: serialize(created, req.user, { withHistory: true }), messages: [] });
});

router.get('/:id', async (req, res) => {
  res.json(await detail(req.user, await findTicket(req.user, req.params.id)));
});

// Admin accepts a flagged ticket as a normal query. Clearing the flag also cancels its deletion.
router.post('/:id/approve', requireRole('admin'), async (req, res) => {
  const { version, priority } = approveSchema.parse(req.body);
  const ticket = await findTicket(req.user, req.params.id);
  if (!ticket.flag) throw new HttpError(409, 'This ticket is not flagged');
  const updated = await applyUpdate(ticket, version, { flag: null, priority, lastPublicActivityAt: new Date() }, [
    event(req.user, 'reviewed', `Marked as a normal query with ${priority} priority`, true),
    welcome(),
  ]);
  res.json(await detail(req.user, updated));
});

// Customers may delete their own tickets; admins only flagged ones; agents none.
// Refused if the ticket changed in the meantime, so an unseen reply is never lost.
router.delete('/:id', requireRole('customer', 'admin'), async (req, res) => {
  const { version } = deleteSchema.parse(req.body);
  const ticket = await findTicket(req.user, req.params.id);
  const admin = req.user.role === 'admin';
  if (admin && !ticket.flag) throw new HttpError(409, 'Only flagged tickets can be deleted');
  const { deletedCount } = await Ticket.deleteOne({ _id: ticket._id, version, ...(admin && { flag: { $ne: null } }) });
  if (!deletedCount) throw new HttpError(409, 'This ticket was changed by someone else. Reload and try again');
  await Message.deleteMany({ ticket: ticket._id });
  res.json({ deleted: true });
});

router.patch('/:id', async (req, res) => {
  const { version, fromAiSuggestion, ...changes } = updateSchema.parse(req.body);
  const ticket = await findTicket(req.user, req.params.id);
  assertReviewed(ticket);
  const user = req.user;
  assertNotLockedOut(user, ticket);
  const set = {};
  const events = [];
  let newAssignee = null;

  if (changes.status && changes.status !== ticket.status) {
    if (!allowedStatuses(user, ticket).includes(changes.status)) {
      throw new HttpError(403, `You cannot move this ticket from ${ticket.status} to ${changes.status}`);
    }
    set.status = changes.status;
    set.lastPublicActivityAt = new Date();
    events.push(event(user, 'status', `${ticket.status} → ${changes.status}`));
  }

  for (const field of ['priority', 'category']) {
    if (!changes[field] || changes[field] === ticket[field]) continue;
    const allowed = field === 'priority' ? canSetPriority(user, ticket) : canManage(user, ticket) && ticket.status !== 'Closed';
    if (!allowed) {
      throw new HttpError(403, `You cannot change the ${field} of this ticket`);
    }
    set[field] = changes[field];
    set.lastPublicActivityAt = new Date();
    const note = fromAiSuggestion ? ' (accepted from AI suggestion)' : '';
    events.push(event(user, field, `${ticket[field]} → ${changes[field]}${note}`));
  }

  const currentAssignee = ticket.assignee ? String(ticket.assignee._id) : null;
  if (changes.assignee !== undefined && changes.assignee !== currentAssignee) {
    if (!isStaff(user) || !canAssign(user, ticket, changes.assignee)) {
      throw new HttpError(403, 'You cannot assign this ticket');
    }
    if (changes.assignee) {
      newAssignee = await User.findOne({ _id: changes.assignee, role: { $in: ['agent', 'admin'] } });
      if (!newAssignee) throw new HttpError(400, 'Tickets can only be assigned to support staff');
    }
    set.assignee = newAssignee?._id ?? null;
    events.push(event(user, 'assignee', newAssignee ? `Assigned to ${newAssignee.name}` : 'Unassigned', true));
  }

  if (!events.length) return res.json(await detail(user, ticket));
  // A new assignee or a closed ticket starts unlocked.
  if (set.assignee !== undefined || set.status === 'Closed') set.lock = null;

  const updated = await applyUpdate(ticket, version, set, events, set.assignee === undefined ? ticket.assignee : newAssignee);
  const mail = [];
  if (set.status && ['Resolved', 'Closed'].includes(set.status)) {
    mail.push(notify(ticket.customer, updated, `Your ticket is ${set.status.toLowerCase()}`));
  }
  if (newAssignee && String(newAssignee._id) !== String(user._id)) {
    mail.push(notify(newAssignee, updated, 'A ticket was assigned to you'));
  }
  if (newAssignee) {
    mail.push(alertStaff([newAssignee], user, ticket, 'assigned', `${user.name} assigned a ticket to you`));
  } else if (set.assignee === null && user.role === 'agent') {
    mail.push(alertStaff(await admins(), user, ticket, 'released', `${user.name} released a ticket`));
  } else if (ticket.assignee) {
    const changed = ['status', 'priority', 'category'].filter((field) => set[field]).map((field) => `${field} to ${set[field]}`);
    if (changed.length) mail.push(alertStaff([ticket.assignee], user, ticket, 'updated', `${user.name} changed ${changed.join(' and ')}`));
  }
  await Promise.all(mail);
  // An agent who releases a ticket can no longer see it.
  if (user.role === 'agent' && set.assignee === null) return res.json({ released: true });
  res.json(await detail(user, updated));
});

// An admin locks a ticket to reply to it. Calling it again keeps the lock going.
router.post('/:id/lock', requireRole('admin'), async (req, res) => {
  const ticket = await findTicket(req.user, req.params.id);
  assertReviewed(ticket);
  if (ticket.status === 'Closed') throw new HttpError(409, 'This ticket is closed');
  const lock = activeLock(ticket);
  const mine = lock && String(lock.by) === String(req.user._id);
  const updated = await applyUpdate(ticket, ticket.version, { lock: newLock(req.user) }, mine ? [] : [event(req.user, 'lock', `${req.user.name} locked the chat to reply`, true)]);
  if (!mine) await alertStaff([ticket.assignee], req.user, ticket, 'lock', `${req.user.name} is replying, so your chat is locked`);
  res.json(await detail(req.user, updated));
});

// Any admin can unlock, in case the one who locked it is away.
router.post('/:id/unlock', requireRole('admin'), async (req, res) => {
  let ticket = await findTicket(req.user, req.params.id);
  if (activeLock(ticket)) {
    ticket = await applyUpdate(ticket, ticket.version, { lock: null }, [event(req.user, 'lock', `${req.user.name} unlocked the chat`, true)]);
    await alertStaff([ticket.assignee], req.user, ticket, 'unlock', 'Your chat is unlocked again');
  }
  res.json(await detail(req.user, ticket));
});

router.post('/:id/messages', async (req, res) => {
  const { body, internal } = messageSchema.parse(req.body);
  const ticket = await findTicket(req.user, req.params.id);
  assertReviewed(ticket);
  const user = req.user;
  assertNotLockedOut(user, ticket);
  let updated;

  if (internal) {
    if (!isStaff(user)) throw new HttpError(403, 'Customers cannot add internal notes');
    updated = await applyUpdate(ticket, ticket.version, {}, [event(user, 'note', 'Internal note added', true)]);
    await Message.create({ ticket: ticket._id, author: user._id, body, internal: true });
    await alertStaff([ticket.assignee], user, ticket, 'note', `${user.name} left an internal note`);
  } else {
    if (ticket.status === 'Closed') throw new HttpError(409, 'This ticket is closed. Please open a new one');
    if (isStaff(user) && !canManage(user, ticket)) {
      throw new HttpError(403, 'This ticket is assigned to another agent');
    }
    if (isStaff(user) && !canReply(user, ticket)) throw new HttpError(423, 'Unlock the chat before replying');
    const changes = afterReply(user, ticket);
    if (user.role === 'admin' && activeLock(ticket)) changes.lock = newLock(user);
    const events = [event(user, 'reply', isStaff(user) ? 'Support replied' : 'Customer replied')];
    if (changes.status) events.push(event(user, 'status', `${ticket.status} → ${changes.status} (automatic)`));
    if (changes.assignee) events.push(event(user, 'assignee', `Assigned to ${user.name} (automatic)`, true));

    updated = await applyUpdate(ticket, ticket.version, { ...changes, lastPublicActivityAt: new Date() }, events, changes.assignee ? user : ticket.assignee);
    await Message.create({ ticket: ticket._id, author: user._id, body, internal: false });
    if (isStaff(user)) await notify(ticket.customer, updated, 'Support replied to your ticket');
    else {
      if (ticket.assignee) await notify(ticket.assignee, updated, 'The customer replied');
      const readers = ticket.assignee ? [ticket.assignee] : await admins();
      await alertStaff(readers, user, ticket, 'reply', `${user.name} replied`);
    }
  }
  res.status(201).json(await detail(user, updated));
});

// Suggestions are returned to the agent and never applied automatically.
router.post('/:id/ai/:task', requireRole('agent', 'admin'), aiLimiter, async (req, res) => {
  const task = z.enum(['summary', 'triage', 'reply']).parse(req.params.task);
  const ticket = await findTicket(req.user, req.params.id);
  assertReviewed(ticket);
  const messages = await messagesFor(req.user, ticket);
  res.json(await runAi(task, ticket, messages));
});

export default router;
