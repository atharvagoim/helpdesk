import bcrypt from 'bcryptjs';
import { User, Ticket, Message, Notification, Counter, nextTicketNumber } from '../server/models.js';
import { FLAG_DAYS } from '../server/lib/workflow.js';

// Synthetic data only.
export async function seed(password) {
  await Promise.all([User.deleteMany(), Ticket.deleteMany(), Message.deleteMany(), Notification.deleteMany(), Counter.deleteMany()]);
  await Promise.all([User.init(), Ticket.init()]);
  const passwordHash = await bcrypt.hash(password, 10);
  const add = (name, email, role) => User.create({ name, email, role, passwordHash });

  const admin = await add('Asha Admin', 'admin@example.com', 'admin');
  const ravi = await add('Ravi Agent', 'ravi@example.com', 'agent');
  const meera = await add('Meera Agent', 'meera@example.com', 'agent');
  const neha = await add('Neha Customer', 'neha@example.com', 'customer');
  const kabir = await add('Kabir Customer', 'kabir@example.com', 'customer');

  // Last value: how many days ago the ticket was created.
  const rows = [
    [neha, 'Charged twice for one order', 'My card shows two charges for the same order placed yesterday.', 'Billing', 'High', 'In Progress', ravi, 2],
    [neha, 'Cannot reset my password', 'The reset link says it has expired as soon as I open it.', 'Account', 'Medium', 'Open', null, 0],
    [kabir, 'App crashes on checkout', 'The app closes every time I press Pay on my phone.', 'Technical', 'Urgent', 'Open', null, 1],
    [kabir, 'Where is my parcel?', 'Tracking has not moved for five days.', 'Shipping', 'Medium', 'Resolved', meera, 6],
    [neha, 'Change the invoice address', 'Please update the billing address on my last invoice.', 'Billing', 'Low', 'Closed', ravi, 40],
    [kabir, 'Question about warranty', 'How long is the warranty on accessories?', 'General', 'Low', 'In Progress', meera, 9],
    [neha, 'Discount code not accepted', 'The code from your newsletter says it is not valid at checkout.', 'Billing', 'Medium', 'Open', null, 3],
    [kabir, 'Received the wrong item', 'I ordered a blue jacket but a black one arrived.', 'Shipping', 'High', 'In Progress', ravi, 4],
    [neha, 'Search page shows an error', 'Searching for any product shows a blank page with an error code.', 'Technical', 'High', 'In Progress', meera, 5],
    [kabir, 'Change my account email', 'I no longer use my old email and want to move to a new one.', 'Account', 'Low', 'Resolved', ravi, 12],
    [neha, 'Do you offer gift wrapping?', 'I would like an order wrapped as a birthday present.', 'General', 'Low', 'Closed', meera, 60],
    [kabir, 'Parcel arrived damaged', 'The box was crushed and the lamp inside is broken.', 'Shipping', 'Urgent', 'Open', null, 0],
  ];

  // Flagged examples, waiting for the admin.
  for (const [customer, subject, description, reason, daysAgo] of [
    [kabir, 'Write my history essay', 'Please write 500 words about the Roman Empire for my homework.', 'Homework help, not a support request.', 0],
    [neha, 'You are all useless', 'You are a bunch of clowns and I hope your shop fails.', 'Insults with no support request.', 3],
  ]) {
    const at = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    await Ticket.create([{
      number: await nextTicketNumber(),
      customer: customer._id,
      subject, description, category: 'General', priority: 'Low',
      flag: { reason, deleteAt: new Date(at.getTime() + FLAG_DAYS * 24 * 60 * 60 * 1000) },
      history: [
        { type: 'created', detail: 'Ticket created', actorName: customer.name, actorRole: 'customer', at },
        { type: 'flagged', detail: `Flagged for review by AI (demo): ${reason}`, actorName: 'AI', actorRole: 'ai', internal: true, at },
      ],
      lastPublicActivityAt: at, createdAt: at, updatedAt: at,
    }], { timestamps: false });
  }

  for (const [customer, subject, description, category, priority, status, assignee, daysAgo] of rows) {
    const at = new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);
    const dates = { createdAt: at, updatedAt: at };
    const history = [{ type: 'created', detail: 'Ticket created', actorName: customer.name, actorRole: 'customer' }];
    if (assignee) history.push({ type: 'assignee', detail: `Assigned to ${assignee.name}`, actorName: admin.name, actorRole: 'admin', internal: true });
    if (status !== 'Open') history.push({ type: 'status', detail: `Open → ${status}`, actorName: assignee.name, actorRole: 'agent' });
    if (status === 'In Progress') history.push({ type: 'reply', detail: 'Support replied', actorName: assignee.name, actorRole: 'agent' });
    const [ticket] = await Ticket.create([{
      number: await nextTicketNumber(),
      customer: customer._id,
      assignee: assignee?._id ?? null,
      subject, description, category, priority, status,
      history: history.map((e) => ({ ...e, at })),
      lastPublicActivityAt: at,
      ...dates,
    }], { timestamps: false });
    if (status === 'In Progress') {
      await Message.create([{ ticket: ticket._id, author: assignee._id, body: 'Thanks for reaching out. I am looking into this now.', ...dates }], { timestamps: false });
      await Message.create([{ ticket: ticket._id, author: assignee._id, body: 'Check the order details before replying further.', internal: true, ...dates }], { timestamps: false });
    }
  }
}
