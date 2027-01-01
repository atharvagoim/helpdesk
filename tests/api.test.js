import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-that-is-long-enough-123456';
for (const key of ['GEMINI_API_KEY', 'GROQ_API_KEY', 'BREVO_API_KEY']) delete process.env[key];

const { default: app } = await import('../server/app.js');
const { connectDb } = await import('../server/db.js');
const { seed } = await import('../scripts/seed-data.js');
const { Ticket } = await import('../server/models.js');

const PASSWORD = 'test-pass-123';
let mongo, neha, kabir, ravi, meera, admin, ticketId;

const login = async (email) => {
  const agent = request.agent(app);
  await agent.post('/api/auth/login').send({ email, password: PASSWORD }).expect(200);
  return agent;
};
const get = async (who, id) => (await who.get(`/api/tickets/${id}`).expect(200)).body;

before(async () => {
  // Run MongoDB's expiry check every second instead of every minute.
  mongo = await MongoMemoryServer.create({ instance: { args: ['--setParameter', 'ttlMonitorSleepSecs=1'] } });
  process.env.MONGODB_URI = mongo.getUri('test');
  await connectDb();
  await seed(PASSWORD);
  [neha, kabir, ravi, meera, admin] = await Promise.all(
    ['neha', 'kabir', 'ravi', 'meera', 'admin'].map((n) => login(`${n}@example.com`))
  );
});
after(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

test('requests without a session are rejected', async () => {
  await request(app).get('/api/tickets').expect(401);
});

test('sign-up cannot create a staff account', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Mallory', email: 'mallory@example.com', password: PASSWORD, role: 'admin' })
    .expect(201);
  assert.equal(res.body.user.role, 'customer');
});

test('login fails with a wrong password and rejects query objects', async () => {
  await request(app).post('/api/auth/login').send({ email: 'neha@example.com', password: 'nope' }).expect(401);
  await request(app).post('/api/auth/login').send({ email: { $ne: null }, password: 'x' }).expect(400);
});

test('customer creates a ticket; input is validated', async () => {
  await neha.post('/api/tickets').send({ subject: 'x' }).expect(400);
  const res = await neha
    .post('/api/tickets')
    .send({ subject: 'Refund not received', description: 'I returned the item two weeks ago.', category: 'Billing' })
    .expect(201);
  ticketId = res.body.ticket.id;
  assert.equal(res.body.ticket.status, 'Open');
  assert.equal(res.body.ticket.history[0].type, 'created');
});

test('customers see only their own tickets', async () => {
  const mine = (await neha.get('/api/tickets').expect(200)).body.tickets;
  const theirs = (await kabir.get('/api/tickets').expect(200)).body.tickets;
  assert.ok(mine.some((t) => t.id === ticketId));
  assert.ok(!theirs.some((t) => t.id === ticketId));
  await kabir.get(`/api/tickets/${ticketId}`).expect(404);
  await kabir.post(`/api/tickets/${ticketId}/messages`).send({ body: 'hi' }).expect(404);
  await kabir.patch(`/api/tickets/${ticketId}`).send({ version: 0, status: 'Closed' }).expect(404);
  await neha.get('/api/staff/dashboard').expect(403);
  await neha.post(`/api/tickets/${ticketId}/ai/summary`).expect(403);
});

test('unassigned tickets are hidden from agents until an admin assigns them', async () => {
  const url = `/api/tickets/${ticketId}`;
  const { version } = (await get(admin, ticketId)).ticket;
  const raviId = (await ravi.get('/api/auth/me')).body.user.id;
  await ravi.get(url).expect(404);
  await ravi.patch(url).send({ version, assignee: raviId }).expect(404);
  await ravi.post(`${url}/messages`).send({ body: 'hello' }).expect(404);
  await admin.patch(url).send({ version, assignee: raviId }).expect(200);
  await ravi.get(url).expect(200);
});

test('an agent can release a ticket and then loses sight of it', async () => {
  const url = `/api/tickets/${ticketId}`;
  const raviId = (await ravi.get('/api/auth/me')).body.user.id;
  const { version } = (await get(ravi, ticketId)).ticket;
  const res = await ravi.patch(url).send({ version, assignee: null }).expect(200);
  assert.deepEqual(res.body, { released: true });
  await ravi.get(url).expect(404);
  const { ticket } = await get(admin, ticketId);
  assert.equal(ticket.assignee, null);
  await admin.patch(url).send({ version: ticket.version, assignee: raviId }).expect(200);
});

test('agent reply moves the ticket to In Progress', async () => {
  const res = await ravi.post(`/api/tickets/${ticketId}/messages`).send({ body: 'Checking now.' }).expect(201);
  assert.equal(res.body.ticket.status, 'In Progress');
  assert.equal(res.body.ticket.assignee.name, 'Ravi Agent');
});

test('internal notes and internal history never reach the customer', async () => {
  const before = (await get(neha, ticketId)).ticket;
  await ravi.post(`/api/tickets/${ticketId}/messages`).send({ body: 'SECRET-NOTE', internal: true }).expect(201);
  const view = await get(neha, ticketId);
  const raw = JSON.stringify(view);
  assert.ok(!raw.includes('SECRET-NOTE'));
  assert.ok(!raw.includes('Internal note added'));
  assert.ok(!raw.includes('Assigned to'));
  assert.equal(view.ticket.assignee, undefined);
  assert.equal(view.ticket.updatedAt, before.updatedAt);
  assert.ok(JSON.stringify(await get(ravi, ticketId)).includes('SECRET-NOTE'));
  await neha.post(`/api/tickets/${ticketId}/messages`).send({ body: 'x', internal: true }).expect(403);
});

test('another agent cannot open, note, reply to, update, take over or run AI on it', async () => {
  const { version } = (await get(ravi, ticketId)).ticket;
  const me = (await meera.get('/api/auth/me')).body.user.id;
  const url = `/api/tickets/${ticketId}`;
  await meera.get(url).expect(404);
  await meera.post(`${url}/messages`).send({ body: 'note', internal: true }).expect(404);
  await meera.post(`${url}/messages`).send({ body: 'hello' }).expect(404);
  await meera.patch(url).send({ version, status: 'Resolved' }).expect(404);
  await meera.patch(url).send({ version, assignee: me }).expect(404);
  await meera.post(`${url}/ai/summary`).expect(404);
});

test('stale updates are rejected', async () => {
  const { ticket } = await get(ravi, ticketId);
  await ravi.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, category: 'Account' }).expect(200);
  await ravi.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, category: 'General' }).expect(409);
});

test('status is persisted with history; a customer reply reopens', async () => {
  let { ticket } = await get(ravi, ticketId);
  await ravi.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, status: 'Resolved' }).expect(200);
  const stored = await Ticket.findById(ticketId);
  assert.equal(stored.status, 'Resolved');
  assert.ok(stored.history.some((e) => e.detail === 'In Progress → Resolved'));

  const res = await neha.post(`/api/tickets/${ticketId}/messages`).send({ body: 'Still missing.' }).expect(201);
  assert.equal(res.body.ticket.status, 'In Progress');
});

test('customer may only close a resolved ticket; closed tickets take no replies', async () => {
  let { ticket } = await get(neha, ticketId);
  await neha.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, status: 'Closed' }).expect(403);
  await neha.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, priority: 'Low' }).expect(403);
  ticket = (await get(ravi, ticketId)).ticket;
  await ravi.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, status: 'Resolved' }).expect(200);
  ticket = (await get(neha, ticketId)).ticket;
  await neha.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, status: 'Closed' }).expect(200);
  await neha.post(`/api/tickets/${ticketId}/messages`).send({ body: 'hi' }).expect(409);
});

test('admin can assign and reopen; assignee must be staff', async () => {
  const agents = (await admin.get('/api/staff/agents').expect(200)).body.agents;
  const meeraId = agents.find((a) => a.name === 'Meera Agent').id;
  const customerId = (await neha.get('/api/auth/me')).body.user.id;
  let { ticket } = await get(admin, ticketId);
  await admin.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, assignee: customerId }).expect(400);
  const res = await admin.patch(`/api/tickets/${ticketId}`).send({ version: ticket.version, status: 'Open', assignee: meeraId }).expect(200);
  assert.equal(res.body.ticket.assignee.name, 'Meera Agent');
});

test('dashboard counts add up', async () => {
  const { body } = await ravi.get('/api/staff/dashboard').expect(200);
  for (const key of ['byStatus', 'byPriority', 'byAssignee']) {
    assert.equal(body[key].reduce((s, r) => s + r.count, 0), body.total, key);
  }
});

test('dashboard: waiting tickets, trend and numbers match the lists', async () => {
  const { body } = await admin.get('/api/staff/dashboard?tz=Asia/Kolkata').expect(200);
  const list = async (query) => (await admin.get(`/api/tickets?${query}`).expect(200)).body.total;
  assert.equal(body.overdue, await list('overdue=true'));
  assert.equal(body.open, (await list('status=Open')) + (await list('status=In%20Progress')));
  assert.equal(body.open, body.byPriority.reduce((sum, r) => sum + r.open, 0));
  assert.equal(body.waitingTickets.length, Math.min(6, body.waiting));
  assert.equal(body.trend.length, 14);
  assert.ok(body.trend.at(-1).count > 0, 'tickets created today are missing');
  // An unknown time zone falls back instead of failing.
  await admin.get('/api/staff/dashboard?tz=Nowhere/Land').expect(200);

  // A staff reply takes a ticket off the list and a customer reply puts it back.
  const { id } = (await neha.post('/api/tickets').send({ subject: 'Waiting list ticket', description: 'Is anybody there?', category: 'General' }).expect(201)).body.ticket;
  const { agents } = (await admin.get('/api/staff/agents')).body;
  const { version } = (await get(admin, id)).ticket;
  await admin.patch(`/api/tickets/${id}`).send({ version, assignee: agents.find((a) => a.name === 'Ravi Agent').id }).expect(200);
  const waiting = async () => (await ravi.get('/api/staff/dashboard')).body.waiting;
  const before = await waiting();
  await ravi.post(`/api/tickets/${id}/messages`).send({ body: 'Hello, we are here.' }).expect(201);
  assert.equal(await waiting(), before - 1);
  await neha.post(`/api/tickets/${id}/messages`).send({ body: 'Thank you, one more thing.' }).expect(201);
  assert.equal(await waiting(), before);
  assert.ok((await ravi.get('/api/staff/dashboard')).body.waitingTickets.every((t) => t.assignee === 'Ravi Agent'));
});

test('AI dashboard summary covers only visible tickets and drops invented ones', async (t) => {
  await neha.post('/api/staff/briefing').expect(403);
  await ravi.post('/api/staff/briefing').expect(503);
  process.env.GROQ_API_KEY = 'fake-groq';
  t.after(() => { delete process.env.GROQ_API_KEY; });
  let sent;
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sent = JSON.parse(options.body).messages[1].content;
    const { ref } = JSON.parse(sent).tickets[0];
    const actions = [{ ref: 'HD-9999', action: 'Invented' }, { ref, action: 'Reply first' }, { ref, action: 'Repeated' }];
    return Response.json({ choices: [{ message: { content: JSON.stringify({ overview: 'Busy.', themes: ['Billing'], actions }) } }] });
  });

  const { body } = await ravi.post('/api/staff/briefing').expect(200);
  assert.equal(body.overview, 'Busy.');
  assert.deepEqual(body.actions.map((a) => a.action), ['Reply first']);
  await ravi.get(`/api/tickets/${body.actions[0].ticket.id}`).expect(200);
  const own = new Set((await ravi.get('/api/tickets')).body.tickets.map((x) => x.ref));
  assert.ok(JSON.parse(sent).tickets.every((x) => own.has(x.ref)), 'another ticket reached the summary');
  assert.ok(!sent.includes('flaggedForAdminReview'));
  assert.ok(!sent.includes('SECRET-NOTE') && !sent.includes('Neha Customer'));

  await admin.post('/api/staff/briefing').expect(200);
  assert.ok('flaggedForAdminReview' in JSON.parse(sent));
  assert.ok(!sent.includes('Write my history essay'), 'flagged ticket reached the summary');
});

test('without an API key, AI says it is not configured', async () => {
  const res = await meera.post(`/api/tickets/${ticketId}/ai/summary`).expect(503);
  assert.match(res.body.error, /not configured/);
});

test('AI: validated, redacted, falls back, and never applied automatically', async (t) => {
  process.env.GEMINI_API_KEY = 'fake-gemini';
  process.env.GROQ_API_KEY = 'fake-groq';
  t.after(() => {
    delete process.env.GEMINI_API_KEY;
    delete process.env.GROQ_API_KEY;
  });
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    sent.push(options.body);
    if (String(url).includes('googleapis')) return new Response('down', { status: 500 });
    const content = JSON.stringify({ reply: 'We are checking this for you.' });
    return Response.json({ choices: [{ message: { content } }] });
  });
  await admin.post(`/api/tickets/${ticketId}/lock`).expect(200);
  await admin.post(`/api/tickets/${ticketId}/messages`).send({ body: 'Mail me at neha@example.com', internal: false }).expect(201);
  await admin.post(`/api/tickets/${ticketId}/unlock`).expect(200);
  const before = (await get(admin, ticketId)).messages.length;

  const res = await admin.post(`/api/tickets/${ticketId}/ai/reply`).expect(200);
  assert.equal(res.body.provider, 'Groq');
  assert.equal(res.body.suggestion.reply, 'We are checking this for you.');
  const payload = sent.join(' ');
  assert.ok(!payload.includes('SECRET-NOTE'), 'internal note leaked into reply prompt');
  assert.ok(!payload.includes('neha@example.com'), 'email not redacted');
  assert.equal((await get(admin, ticketId)).messages.length, before);

  // Output that breaks the schema is refused.
  await admin.post(`/api/tickets/${ticketId}/ai/triage`).expect(502);
});

test('demo switch is off by default, limited to demo accounts and never on in production', async (t) => {
  const env = { DEMO_SWITCH: process.env.DEMO_SWITCH, NODE_ENV: process.env.NODE_ENV, VERCEL: process.env.VERCEL };
  t.after(() => {
    for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : (process.env[key] = value);
  });
  const agent = request.agent(app);
  const pick = (email) => agent.post('/api/auth/demo').send({ email });

  delete process.env.DEMO_SWITCH;
  await pick('admin@example.com').expect(404);
  assert.deepEqual((await agent.get('/api/auth/demo').expect(200)).body.users, []);

  process.env.DEMO_SWITCH = 'true';
  delete process.env.VERCEL;
  assert.equal((await agent.get('/api/auth/demo').expect(200)).body.users.length, 5);
  for (const [email, role] of [['admin@example.com', 'admin'], ['ravi@example.com', 'agent'], ['neha@example.com', 'customer']]) {
    await pick(email).expect(200);
    assert.equal((await agent.get('/api/auth/me').expect(200)).body.user.role, role);
  }
  await pick('mallory@example.com').expect(400);

  process.env.VERCEL = '1';
  await pick('admin@example.com').expect(404);
  delete process.env.VERCEL;
  process.env.NODE_ENV = 'production';
  await pick('admin@example.com').expect(404);
});

test('public demo login works when deployed: customer only, or every demo account with "all"', async (t) => {
  const env = { DEMO_SWITCH: process.env.DEMO_SWITCH, DEMO_PUBLIC: process.env.DEMO_PUBLIC, VERCEL: process.env.VERCEL };
  t.after(() => {
    for (const [key, value] of Object.entries(env)) value === undefined ? delete process.env[key] : (process.env[key] = value);
  });
  const visitor = request.agent(app);
  const pick = (email) => visitor.post('/api/auth/demo').send({ email });

  process.env.VERCEL = '1';
  process.env.DEMO_SWITCH = 'true';
  delete process.env.DEMO_PUBLIC;
  await pick('neha@example.com').expect(404);

  process.env.DEMO_PUBLIC = 'true';
  const { users } = (await visitor.get('/api/auth/demo').expect(200)).body;
  assert.deepEqual(users.map((u) => u.email), ['neha@example.com']);
  for (const email of ['admin@example.com', 'ravi@example.com', 'meera@example.com', 'kabir@example.com']) await pick(email).expect(400);
  await pick('neha@example.com').expect(200);
  assert.equal((await visitor.get('/api/auth/me').expect(200)).body.user.role, 'customer');
  await visitor.get('/api/staff/dashboard').expect(403);

  process.env.DEMO_PUBLIC = 'all';
  assert.equal((await visitor.get('/api/auth/demo').expect(200)).body.users.length, 5);
  for (const [email, role] of [['admin@example.com', 'admin'], ['ravi@example.com', 'agent'], ['neha@example.com', 'customer']]) {
    await pick(email).expect(200);
    assert.equal((await visitor.get('/api/auth/me').expect(200)).body.user.role, role);
  }
  await pick('mallory@example.com').expect(400);
});

test('agents see only their own tickets; admins see all, including unassigned', async () => {
  const list = async (who, query = '') => (await who.get(`/api/tickets${query}`).expect(200)).body;
  const all = await list(admin);
  for (const [viewer, name] of [[ravi, 'Ravi Agent'], [meera, 'Meera Agent']]) {
    const seen = await list(viewer);
    const expected = all.tickets.filter((t) => t.assignee?.name === name);
    assert.ok(expected.length > 0 && expected.length < all.total);
    assert.deepEqual(seen.tickets.map((t) => t.id).sort(), expected.map((t) => t.id).sort());
    // The filter must not widen what an agent can see.
    for (const value of ['unassigned', 'assigned']) assert.equal((await list(viewer, `?assignee=${value}`)).total, seen.total);

    const dashboard = (await viewer.get('/api/staff/dashboard').expect(200)).body;
    assert.equal(dashboard.total, seen.total);
    assert.deepEqual(dashboard.byAssignee.map((r) => r.label), [name]);
  }
  const unassigned = await list(admin, '?assignee=unassigned');
  const assigned = await list(admin, '?assignee=assigned');
  assert.ok(unassigned.total > 0 && unassigned.tickets.every((t) => !t.assignee));
  assert.ok(assigned.total > 0 && assigned.tickets.every((t) => t.assignee));
  assert.equal(unassigned.total + assigned.total, all.total);
  assert.equal((await admin.get('/api/staff/dashboard').expect(200)).body.total, all.total);
});

test('every ticket has a unique ID; search, date filter and sort respect visibility', async () => {
  const list = async (who, params = {}) => (await who.get('/api/tickets').query(params).expect(200)).body;
  const all = (await list(admin)).tickets;
  assert.ok(all.length >= 12);
  assert.equal(new Set(all.map((t) => t.ref)).size, all.length);

  const target = all.find((t) => t.subject === 'Parcel arrived damaged');
  for (const q of [target.ref, target.ref.toLowerCase(), `#${target.number}`, String(target.number), 'lamp inside']) {
    assert.deepEqual((await list(admin, { q })).tickets.map((t) => t.id), [target.id], q);
  }
  for (const q of ['HD', 'hd-', '#', 'HD-1']) assert.equal((await list(admin, { q })).total, all.length, q);
  assert.equal((await list(ravi, { q: 'HD-' })).total, (await list(ravi)).total);
  assert.equal((await list(admin, { q: '.*' })).total, 0);

  // Kabir's unassigned ticket stays hidden from agents and other customers.
  for (const who of [ravi, meera, neha]) assert.equal((await list(who, { q: target.ref })).total, 0);
  assert.equal((await list(kabir, { q: target.ref })).total, 1);

  const byCustomer = await list(admin, { q: 'kabir' });
  assert.ok(byCustomer.total > 0 && byCustomer.tickets.every((t) => t.customer.name === 'Kabir Customer'));

  const recent = await list(admin, { days: 7 });
  assert.ok(recent.total > 0 && recent.total < all.length);
  const dates = (await list(admin, { sort: 'oldest' })).tickets.map((t) => Date.parse(t.createdAt));
  assert.deepEqual(dates, [...dates].sort((a, b) => a - b));

  const meeraId = (await meera.get('/api/auth/me')).body.user.id;
  const hers = await list(admin, { assignee: meeraId });
  assert.ok(hers.total > 0 && hers.tickets.every((t) => t.assignee.name === 'Meera Agent'));
  assert.ok((await list(ravi, { assignee: meeraId })).tickets.every((t) => t.assignee.name === 'Ravi Agent'));
});

test('admins are emailed about new tickets and see the unassigned count', async (t) => {
  const { User } = await import('../server/models.js');
  const boss = await User.create({ name: 'Real Admin', email: 'boss@helpdesk.test', passwordHash: 'x', role: 'admin' });
  Object.assign(process.env, { BREVO_API_KEY: 'x', EMAIL_FROM: 'support@helpdesk.test' });
  t.after(async () => {
    delete process.env.BREVO_API_KEY;
    delete process.env.EMAIL_FROM;
    await User.deleteOne({ _id: boss._id });
  });
  const mails = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    mails.push(JSON.parse(options.body));
    return Response.json({});
  });
  const count = async () => (await admin.get('/api/staff/unassigned-count').expect(200)).body.count;
  const before = await count();
  const { ticket } = (await neha.post('/api/tickets')
    .send({ subject: 'Alert test ticket', description: 'Please look at this soon.', category: 'General' })
    .expect(201)).body;
  assert.equal(await count(), before + 1);
  assert.deepEqual(mails.map((m) => [m.to[0].email, m.subject]), [['boss@helpdesk.test', `[${ticket.ref}] New Medium ticket needs assigning`]]);
  assert.equal(ticket.sla, undefined);
  for (const who of [ravi, neha]) {
    await who.get('/api/staff/unassigned-count').expect(403);
    await who.get('/api/staff/agents').expect(403);
  }
});

test('first-response deadline: overdue until staff reply, notes do not count', async () => {
  const workload = async () => (await admin.get('/api/staff/agents').expect(200)).body.agents.find((a) => a.name === 'Ravi Agent');
  const overdue = async (who) => (await who.get('/api/tickets?overdue=true').expect(200)).body.tickets;
  const { id } = (await neha.post('/api/tickets')
    .send({ subject: 'Deadline test ticket', description: 'Waiting for an answer.', category: 'General' })
    .expect(201)).body.ticket;
  let { ticket } = await get(admin, id);
  ({ ticket } = (await admin.patch(`/api/tickets/${id}`).send({ version: ticket.version, priority: 'Urgent' }).expect(200)).body);
  assert.equal(ticket.sla.state, 'pending');
  assert.equal(Date.parse(ticket.sla.dueAt) - Date.parse(ticket.createdAt), 4 * 3600 * 1000);
  assert.ok(!(await overdue(admin)).some((t) => t.id === id));

  await Ticket.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - 5 * 3600 * 1000) } });
  assert.ok((await overdue(admin)).some((t) => t.id === id));
  assert.ok(!(await overdue(ravi)).some((t) => t.id === id), 'unassigned overdue ticket leaked to an agent');

  const before = await workload();
  await admin.patch(`/api/tickets/${id}`).send({ version: ticket.version, assignee: before.id }).expect(200);
  assert.equal((await workload()).openTickets, before.openTickets + 1);
  await ravi.post(`/api/tickets/${id}/messages`).send({ body: 'note', internal: true }).expect(201);
  assert.ok((await overdue(ravi)).some((t) => t.id === id));
  assert.equal((await ravi.get('/api/staff/dashboard')).body.overdue, (await overdue(ravi)).length);

  // A lower priority allows more time.
  ticket = (await get(ravi, id)).ticket;
  await admin.patch(`/api/tickets/${id}`).send({ version: ticket.version, priority: 'Low' }).expect(200);
  assert.ok(!(await overdue(ravi)).some((t) => t.id === id));
  ticket = (await get(ravi, id)).ticket;
  await admin.patch(`/api/tickets/${id}`).send({ version: ticket.version, priority: 'Urgent' }).expect(200);

  const res = await ravi.post(`/api/tickets/${id}/messages`).send({ body: 'Sorry for the wait.' }).expect(201);
  assert.equal(res.body.ticket.sla.state, 'late');
  assert.ok(!(await overdue(ravi)).some((t) => t.id === id));
});

test('priority: AI decides first, customers and agents cannot, admins can while assigning', async (t) => {
  t.after(() => delete process.env.GROQ_API_KEY);
  let answer = { priority: 'High', reason: 'REASON-TEXT blocks payment.' };
  t.mock.method(globalThis, 'fetch', async () => Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] }));
  const create = async () => (await neha.post('/api/tickets')
    .send({ subject: 'Priority test ticket', description: 'I cannot pay for my order.', category: 'Billing', priority: 'Urgent' })
    .expect(201)).body.ticket;

  process.env.GROQ_API_KEY = 'fake-groq';
  const { id, priority, history } = await create();
  assert.equal(priority, 'High');
  assert.ok(!JSON.stringify(history).includes('REASON-TEXT'), 'AI reason leaked to the customer');
  let { ticket } = await get(admin, id);
  assert.ok(ticket.history.some((e) => e.by === 'AI' && e.internal && e.detail.includes('REASON-TEXT')));

  // An invalid answer or no key falls back to Medium; the ticket is still accepted.
  answer = { priority: 'Critical', reason: 'x' };
  assert.equal((await create()).priority, 'Medium');
  delete process.env.GROQ_API_KEY;
  assert.equal((await create()).priority, 'Medium');

  const url = `/api/tickets/${id}`;
  const raviId = (await ravi.get('/api/auth/me')).body.user.id;
  await neha.patch(url).send({ version: ticket.version, priority: 'Urgent' }).expect(403);
  ({ ticket } = (await admin.patch(url).send({ version: ticket.version, priority: 'Low', assignee: raviId }).expect(200)).body);
  assert.deepEqual([ticket.priority, ticket.assignee.name], ['Low', 'Ravi Agent']);
  await ravi.patch(url).send({ version: ticket.version, priority: 'Urgent' }).expect(403);
  ({ ticket } = (await admin.patch(url).send({ version: ticket.version, priority: 'High', status: 'Resolved' }).expect(200)).body);
  assert.deepEqual([ticket.priority, ticket.status], ['High', 'Resolved']);
});

test('flagged tickets: admin-only queue, approve, delete, and automatic deletion', async (t) => {
  t.after(() => delete process.env.GROQ_API_KEY);
  process.env.GROQ_API_KEY = 'fake-groq';
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ flagged: true, priority: 'Low', reason: 'FLAG-REASON' }) } }] }));
  const create = async () => (await neha.post('/api/tickets')
    .send({ subject: 'Unrelated ticket', description: 'Tell me a long joke please.', category: 'General' }).expect(201)).body.ticket;
  const ids = async (who, query = '') => (await who.get(`/api/tickets${query}`).expect(200)).body.tickets.map((x) => x.id);

  const a = await create();
  const url = `/api/tickets/${a.id}`;
  assert.equal(a.underReview, true);
  assert.ok(!JSON.stringify(a).includes('FLAG-REASON'), 'reason leaked to the customer');
  assert.ok((await ids(admin, '?assignee=flagged')).includes(a.id));
  assert.ok(!(await ids(admin, '?assignee=unassigned')).includes(a.id));
  assert.ok(!(await ids(ravi, '?assignee=flagged')).includes(a.id));
  await ravi.get(url).expect(404);

  let { ticket } = await get(admin, a.id);
  assert.equal(Math.round((Date.parse(ticket.flag.deleteAt) - Date.now()) / 86400000), 5);
  const raviId = (await ravi.get('/api/auth/me')).body.user.id;
  await neha.post(`${url}/messages`).send({ body: 'hello' }).expect(409);
  await admin.patch(url).send({ version: ticket.version, assignee: raviId }).expect(409);
  for (const who of [ravi, neha]) {
    await who.post(`${url}/approve`).send({ version: ticket.version, priority: 'High' }).expect(403);
  }
  await ravi.delete(url).send({ version: ticket.version }).expect(403);

  // Approving makes it an ordinary ticket that can no longer be deleted.
  ({ ticket } = (await admin.post(`${url}/approve`).send({ version: ticket.version, priority: 'High' }).expect(200)).body);
  assert.deepEqual([ticket.flag, ticket.priority], [null, 'High']);
  assert.ok((await ids(admin, '?assignee=unassigned')).includes(a.id));
  await admin.delete(url).send({ version: ticket.version }).expect(409);

  const b = await create();
  await admin.delete(`/api/tickets/${b.id}`).send({ version: 99 }).expect(409);
  await admin.delete(`/api/tickets/${b.id}`).send({ version: b.version }).expect(200);
  await admin.get(`/api/tickets/${b.id}`).expect(404);

  // Real expiry by MongoDB: only the overdue flagged ticket goes.
  const [expired, waiting] = [await create(), await create()];
  const total = await Ticket.countDocuments();
  await Ticket.updateOne({ _id: expired.id }, { 'flag.deleteAt': new Date(Date.now() - 1000) });
  for (let i = 0; i < 40 && (await Ticket.exists({ _id: expired.id })); i++) await new Promise((r) => setTimeout(r, 250));
  assert.equal(await Ticket.exists({ _id: expired.id }), null);
  assert.equal(await Ticket.countDocuments(), total - 1);
  assert.ok(await Ticket.exists({ _id: waiting.id }));
});

test('help: AI answers customers from the help articles, or hands over to a ticket', async (t) => {
  t.after(() => delete process.env.GROQ_API_KEY);
  process.env.GROQ_API_KEY = 'fake-groq';
  let answer = { answered: true, answer: 'Reply to the ticket and it reopens.', category: 'General' };
  const sent = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    sent.push(options.body);
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] });
  });
  const ask = async (question) => (await neha.post('/api/help/ask').send({ question }).expect(200)).body;

  assert.deepEqual(await ask('How do I reopen it? Mail neha@example.com'), answer);
  assert.ok(sent[0].includes('If the ticket is Resolved, reply to it'), 'help articles missing from the prompt');
  assert.ok(!sent[0].includes('neha@example.com'), 'email not redacted');

  const handover = { answered: false, answer: '', category: 'Billing' };
  answer = { ...handover, answer: 'You will get a refund in 2 days.' };
  assert.deepEqual(await ask('When is my refund?'), handover);
  answer = { nonsense: true };
  assert.equal((await ask('When is my refund?')).answered, false);
  delete process.env.GROQ_API_KEY;
  assert.equal((await ask('When is my refund?')).answered, false);

  await neha.post('/api/help/ask').send({ question: 'x' }).expect(400);
  await ravi.post('/api/help/ask').send({ question: 'How do I reopen it?' }).expect(403);
  await request(app).post('/api/help/ask').send({ question: 'How do I reopen it?' }).expect(401);
});

test('new tickets get one automatic reply that does not stop the deadline', async (t) => {
  t.after(() => delete process.env.GROQ_API_KEY);
  let flagged = false;
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ flagged, priority: 'High', reason: 'x' }) } }] }));
  process.env.GROQ_API_KEY = 'fake-groq';
  const create = async () => (await neha.post('/api/tickets')
    .send({ subject: 'Automatic reply test', description: 'Please help me with this.', category: 'General' }).expect(201)).body.ticket;
  const autos = (ticket) => ticket.history.filter((e) => e.type === 'auto');

  const normal = await create();
  assert.equal(autos(normal).length, 1);
  assert.match(autos(normal)[0].detail, /assign an agent/);
  assert.equal((await get(admin, normal.id)).ticket.sla.state, 'pending');

  flagged = true;
  const held = await create();
  assert.equal(autos(held).length, 0);
  await admin.post(`/api/tickets/${held.id}/approve`).send({ version: held.version, priority: 'Low' }).expect(200);
  assert.equal(autos((await get(neha, held.id)).ticket).length, 1);
});

test('customers can delete only their own tickets, with all messages', async () => {
  const { Message } = await import('../server/models.js');
  const { id } = (await neha.post('/api/tickets')
    .send({ subject: 'Delete me please', description: 'I no longer need this.', category: 'General' }).expect(201)).body.ticket;
  const url = `/api/tickets/${id}`;
  const { version } = (await get(neha, id)).ticket;
  await neha.post(`${url}/messages`).send({ body: 'one more thing' }).expect(201);

  await neha.delete(url).send({ version }).expect(409); // changed since the page was loaded
  const fresh = { version: version + 1 };
  await kabir.delete(url).send(fresh).expect(404);
  await ravi.delete(url).send(fresh).expect(403);
  await admin.delete(url).send(fresh).expect(409);
  assert.equal(await Message.countDocuments({ ticket: id }), 1);

  const others = await Ticket.countDocuments();
  await neha.delete(url).send(fresh).expect(200);
  for (const who of [neha, admin]) await who.get(url).expect(404);
  assert.equal(await Message.countDocuments({ ticket: id }), 0);
  assert.equal(await Ticket.countDocuments(), others - 1);
});

test('an admin locks the chat to reply; the agent can only read until it is unlocked', async () => {
  const created = await neha.post('/api/tickets')
    .send({ subject: 'Lock test ticket', description: 'Please help me with this order.', category: 'General' }).expect(201);
  const { id } = created.body.ticket;
  const url = `/api/tickets/${id}`;
  const users = (await admin.get('/api/staff/agents').expect(200)).body.agents;
  const agentId = (name) => users.find((u) => u.name.startsWith(name)).id;
  const patch = async (who, changes) => who.patch(url).send({ version: (await get(who, id)).ticket.version, ...changes });
  assert.equal((await patch(admin, { assignee: agentId('Ravi') })).status, 200);

  // Locked for the admin at first, but notes never need the lock.
  let { ticket } = await get(admin, id);
  assert.deepEqual([ticket.permissions.reply, ticket.permissions.takeOver, ticket.lock], [false, true, null]);
  await admin.post(`${url}/messages`).send({ body: 'Too early' }).expect(423);
  await admin.post(`${url}/messages`).send({ body: 'A note', internal: true }).expect(201);
  await ravi.post(`${url}/messages`).send({ body: 'Agent can reply' }).expect(201);

  // Only admins can lock or unlock.
  for (const who of [ravi, neha]) {
    for (const action of ['lock', 'unlock']) await who.post(`${url}/${action}`).expect(403);
  }

  ticket = (await admin.post(`${url}/lock`).expect(200)).body.ticket;
  assert.equal(ticket.lock.mine, true);
  assert.equal(ticket.permissions.reply, true);
  await admin.post(`${url}/messages`).send({ body: 'Admin reply' }).expect(201);

  // The agent can read, but every kind of writing is refused.
  ({ ticket } = await get(ravi, id));
  assert.equal(ticket.lock.mine, false);
  assert.deepEqual([ticket.permissions.reply, ticket.permissions.note, ticket.permissions.manage, ticket.permissions.statuses.length], [false, false, false, 0]);
  await ravi.post(`${url}/messages`).send({ body: 'Blocked' }).expect(423);
  await ravi.post(`${url}/messages`).send({ body: 'Blocked', internal: true }).expect(423);
  for (const changes of [{ status: 'Resolved' }, { category: 'Billing' }, { assignee: null }]) {
    assert.equal((await patch(ravi, changes)).status, 423);
  }

  // The customer is not affected and learns nothing about it.
  await neha.post(`${url}/messages`).send({ body: 'Thanks' }).expect(201);
  const seen = await get(neha, id);
  assert.equal('lock' in seen.ticket, false);
  assert.ok(!JSON.stringify(seen).includes('locked'));

  // Keeping the lock going adds no second history entry.
  await admin.post(`${url}/lock`).expect(200);
  assert.equal((await get(admin, id)).ticket.history.filter((e) => e.type === 'lock').length, 1);

  // Unlocked by the admin.
  await admin.post(`${url}/unlock`).expect(200);
  await ravi.post(`${url}/messages`).send({ body: 'Back again' }).expect(201);
  await admin.post(`${url}/messages`).send({ body: 'Locked again for the admin' }).expect(423);

  // One admin can remove another admin's lock.
  await admin.post(`${url}/lock`).expect(200);
  await Ticket.updateOne({ _id: id }, { 'lock.by': new mongoose.Types.ObjectId(), 'lock.name': 'Other Admin' });
  assert.deepEqual([(await get(admin, id)).ticket.lock.name, (await get(admin, id)).ticket.lock.mine], ['Other Admin', false]);
  assert.equal((await admin.post(`${url}/unlock`).expect(200)).body.ticket.lock, null);
  assert.equal((await get(ravi, id)).ticket.permissions.reply, true);

  // Unlocked by itself after a while.
  await admin.post(`${url}/lock`).expect(200);
  await ravi.post(`${url}/messages`).send({ body: 'Blocked' }).expect(423);
  await Ticket.updateOne({ _id: id }, { 'lock.until': new Date(Date.now() - 1000) });
  await ravi.post(`${url}/messages`).send({ body: 'Lock ran out' }).expect(201);
  await admin.post(`${url}/messages`).send({ body: 'Lock ran out' }).expect(423);

  // A new assignee starts unlocked.
  await admin.post(`${url}/lock`).expect(200);
  assert.equal((await patch(admin, { assignee: agentId('Meera') })).status, 200);
  await meera.post(`${url}/messages`).send({ body: 'My ticket now' }).expect(201);
});

test('notifications: the right staff are told, never the actor, and only about visible tickets', async () => {
  const bell = async (who, id) => (await who.get('/api/staff/notifications').expect(200)).body.items.filter((n) => n.ticket.id === id);
  const kinds = async (who, id) => (await bell(who, id)).map((n) => n.type).sort();
  const created = await neha.post('/api/tickets')
    .send({ subject: 'Bell test ticket', description: 'Please help me with this order.', category: 'General' }).expect(201);
  const { id } = created.body.ticket;
  const url = `/api/tickets/${id}`;
  const users = (await admin.get('/api/staff/agents').expect(200)).body.agents;
  const raviId = users.find((u) => u.name.startsWith('Ravi')).id;
  const patch = async (who, changes) => who.patch(url).send({ version: (await get(who, id)).ticket.version, ...changes }).expect(200);

  assert.deepEqual(await kinds(admin, id), ['new']);
  assert.deepEqual(await kinds(ravi, id), []);

  // Unassigned: a reply goes to admins. Assigned: to the agent only.
  await neha.post(`${url}/messages`).send({ body: 'Any news?' }).expect(201);
  assert.deepEqual(await kinds(admin, id), ['new', 'reply']);
  await patch(admin, { assignee: raviId });
  await neha.post(`${url}/messages`).send({ body: 'Hello?' }).expect(201);
  await neha.post(`${url}/messages`).send({ body: 'Hello again?' }).expect(201);
  assert.deepEqual(await kinds(ravi, id), ['assigned', 'reply']); // two replies, one entry
  assert.deepEqual(await kinds(meera, id), []);

  await patch(admin, { priority: 'Urgent' });
  await admin.post(`${url}/messages`).send({ body: 'See this', internal: true }).expect(201);
  await admin.post(`${url}/lock`).expect(200);
  await admin.post(`${url}/lock`).expect(200);
  await admin.post(`${url}/unlock`).expect(200);
  assert.deepEqual(await kinds(ravi, id), ['assigned', 'lock', 'note', 'reply', 'unlock', 'updated']);
  assert.deepEqual(await kinds(admin, id), ['new', 'reply']); // nothing about their own actions

  // Reading is per user and per ticket.
  await ravi.post('/api/staff/notifications/read').send({ ticket: 'x' }).expect(400);
  await ravi.post('/api/staff/notifications/read').send({ ticket: id }).expect(200);
  assert.ok((await bell(ravi, id)).every((n) => n.read));
  assert.ok((await bell(admin, id)).every((n) => !n.read));
  const all = await admin.post('/api/staff/notifications/read').send({}).expect(200);
  assert.equal(all.body.unread, 0);

  // Released: admins are told, and the agent keeps nothing about a ticket they cannot see.
  await patch(ravi, { assignee: null });
  assert.ok((await kinds(admin, id)).includes('released'));
  assert.deepEqual(await kinds(ravi, id), []);

  await neha.get('/api/staff/notifications').expect(403);
  await neha.post('/api/staff/notifications/read').send({}).expect(403);

  await neha.delete(url).send({ version: (await get(neha, id)).ticket.version }).expect(200);
  assert.deepEqual(await kinds(admin, id), []);
});

test('checking the session while signed out is not an error', async () => {
  assert.deepEqual((await request(app).get('/api/auth/me').expect(200)).body, { user: null });
  assert.deepEqual((await request(app).get('/api/auth/me').set('Cookie', 'session=broken').expect(200)).body, { user: null });
  assert.equal((await neha.get('/api/auth/me').expect(200)).body.user.role, 'customer');
});
