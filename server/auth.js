import jwt from 'jsonwebtoken';
import { User } from './models.js';
import { HttpError } from './lib/errors.js';

const COOKIE = 'session';
const MAX_AGE_MS = 8 * 60 * 60 * 1000;

function secret() {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  return value;
}

const cookieOptions = () => ({
  httpOnly: true,
  sameSite: 'strict',
  secure: process.env.NODE_ENV === 'production',
  path: '/',
});

export function startSession(res, user) {
  const token = jwt.sign({ sub: String(user._id) }, secret(), { expiresIn: MAX_AGE_MS / 1000 });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MAX_AGE_MS });
}

export function endSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

// The role is read from the database on every request, never trusted from the client.
export async function requireAuth(req, _res, next) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, 'Please sign in');
  let payload;
  try {
    payload = jwt.verify(token, secret(), { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Your session has expired. Please sign in again');
  }
  const user = await User.findById(payload.sub).select('name email role').lean();
  if (!user) throw new HttpError(401, 'Please sign in');
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new HttpError(403, 'You do not have access to this');
  next();
};

export const isStaff = (user) => user.role === 'agent' || user.role === 'admin';
export const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role });
