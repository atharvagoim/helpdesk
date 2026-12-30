// Passwordless switching between the seeded demo accounts, for local use only.
export const DEMO_EMAILS = ['admin@example.com', 'ravi@example.com', 'meera@example.com', 'neha@example.com', 'kabir@example.com'];

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// Needs an explicit opt-in, is never on when deployed, and checks the raw socket
// address because req.ip can be set by the caller through X-Forwarded-For.
export function demoSwitchAllowed(req) {
  return (
    process.env.DEMO_SWITCH === 'true' &&
    process.env.NODE_ENV !== 'production' &&
    !process.env.VERCEL &&
    LOOPBACK.has(req.socket.remoteAddress)
  );
}
