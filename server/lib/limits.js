import { rateLimit } from 'express-rate-limit';

// One allowance per person for every AI tool staff use.
export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => String(req.user._id),
  message: { error: 'AI limit reached. Wait a minute and try again' },
});
