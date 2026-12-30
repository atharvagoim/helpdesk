import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { ZodError } from 'zod';
import { connectDb } from './db.js';
import { requireAuth } from './auth.js';
import authRoutes from './routes/auth.js';
import ticketRoutes from './routes/tickets.js';
import helpRoutes from './routes/help.js';
import staffRoutes from './routes/staff.js';

const app = express();
app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': null } } }));
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());

app.use('/api', async (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  await connectDb();
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/tickets', requireAuth, ticketRoutes);
app.use('/api/help', requireAuth, helpRoutes);
app.use('/api/staff', requireAuth, staffRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

export function errorHandler(err, _req, res, _next) {
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    return res.status(400).json({ error: issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message });
  }
  if (err.code === 11000) return res.status(409).json({ error: 'That record already exists' });
  const status = err.status || err.statusCode || 500;
  if (status >= 500 && status !== 502 && status !== 503) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Something went wrong. Please try again' : err.message });
}
app.use(errorHandler);

export default app;
