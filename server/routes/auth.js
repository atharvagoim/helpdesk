import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { User } from '../models.js';
import { startSession, endSession, requireAuth, publicUser } from '../auth.js';
import { HttpError } from '../lib/errors.js';
import { aiEnabled } from '../lib/ai.js';
import { demoEmails } from '../lib/demo.js';

const router = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: 'Too many attempts. Try again in a few minutes' },
});

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email'));
const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name is too short').max(60),
  email,
  password: z.string().min(8, 'Password needs at least 8 characters').max(72),
});
const loginSchema = z.object({ email, password: z.string().min(1).max(72) });

// Public sign-up always creates a customer. Staff accounts come from the seed script.
router.post('/register', limiter, async (req, res) => {
  const { name, email, password } = registerSchema.parse(req.body);
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');
  const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10), role: 'customer' });
  startSession(res, user);
  res.status(201).json({ user: publicUser(user), aiEnabled: aiEnabled() });
});

router.post('/login', limiter, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new HttpError(401, 'Wrong email or password');
  }
  startSession(res, user);
  res.json({ user: publicUser(user), aiEnabled: aiEnabled() });
});

router.get('/demo', async (req, res) => {
  const allowed = demoEmails(req);
  if (!allowed.length) return res.json({ users: [] });
  const users = await User.find({ email: { $in: allowed } });
  users.sort((a, b) => allowed.indexOf(a.email) - allowed.indexOf(b.email));
  res.json({ users: users.map(publicUser) });
});

router.post('/demo', async (req, res) => {
  const allowed = demoEmails(req);
  if (!allowed.length) throw new HttpError(404, 'Not found');
  const { email } = z.object({ email: z.enum(allowed) }).parse(req.body);
  const user = await User.findOne({ email });
  if (!user) throw new HttpError(404, 'Demo account not found. Run the seed script first');
  startSession(res, user);
  res.json({ user: publicUser(user), aiEnabled: aiEnabled() });
});

router.post('/logout', (_req, res) => {
  endSession(res);
  res.status(204).end();
});

// Being signed out is a normal answer here, not an error.
router.get('/me', async (req, res) => {
  try {
    await requireAuth(req, res, () => {});
  } catch (err) {
    if (err.status !== 401) throw err;
    return res.json({ user: null });
  }
  res.json({ user: publicUser(req.user), aiEnabled: aiEnabled() });
});

export default router;
