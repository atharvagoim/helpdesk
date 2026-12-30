import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { requireRole } from '../auth.js';
import { answerQuestion } from '../lib/ai.js';
import { FAQS } from '../../client/src/faqs.js';

const router = Router();

const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  message: { error: 'Too many questions. Wait a minute, or start a ticket' },
});

const askSchema = z.object({ question: z.string().trim().min(3, 'Please type a longer question').max(500) });

// Nothing is stored: a question only reaches the team if the customer starts a ticket.
router.post('/ask', requireRole('customer'), limiter, async (req, res) => {
  const { question } = askSchema.parse(req.body);
  res.json(await answerQuestion(question, FAQS));
});

export default router;
