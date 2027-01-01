// Passwordless sign-in to the seeded demo accounts.
const DEMO_EMAILS = ['admin@example.com', 'ravi@example.com', 'meera@example.com', 'neha@example.com', 'kabir@example.com'];

// The only account visitors of a deployed site may use. Never add staff here: anyone can sign in as it.
const PUBLIC_DEMO_EMAILS = ['neha@example.com'];

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

// All accounts, staff included. Needs an explicit opt-in, is never on when deployed, and checks the raw socket
// address because req.ip can be set by the caller through X-Forwarded-For.
function demoSwitchAllowed(req) {
  return (
    process.env.DEMO_SWITCH === 'true' &&
    process.env.NODE_ENV !== 'production' &&
    !process.env.VERCEL &&
    LOOPBACK.has(req.socket.remoteAddress)
  );
}

// The accounts this caller may use without a password. Empty when the demo login is off.
export function demoEmails(req) {
  if (demoSwitchAllowed(req)) return DEMO_EMAILS;
  return process.env.DEMO_PUBLIC === 'true' ? PUBLIC_DEMO_EMAILS : [];
}
