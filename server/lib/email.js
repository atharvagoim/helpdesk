import { ticketRef } from './search.js';

// Notifications through Brevo's HTTP API. A mail failure never fails the request.
const escape = (s) =>
  String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function notify(user, ticket, headline) {
  if (!user?.email) return;
  const subject = `[${ticketRef(ticket)}] ${headline}`;
  const { BREVO_API_KEY, EMAIL_FROM, APP_URL } = process.env;

  // Seeded demo accounts use example.com, which must never receive real mail.
  if (!BREVO_API_KEY || !EMAIL_FROM || user.email.endsWith('@example.com')) {
    if (process.env.NODE_ENV !== 'test') console.log(`[email skipped] to=${user.email} ${subject}`);
    return;
  }

  // Message bodies are deliberately left out so private text never travels by email.
  const link = APP_URL ? `<p><a href="${escape(APP_URL)}/tickets/${ticket._id}">View the ticket</a></p>` : '';
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': BREVO_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sender: { email: EMAIL_FROM, name: 'HelpDesk' },
        to: [{ email: user.email, name: user.name }],
        subject,
        htmlContent: `<p>Hi ${escape(user.name)},</p><p>${escape(headline)}: ${escape(ticket.subject)}</p>${link}`,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) console.error('Email failed:', res.status);
  } catch (err) {
    console.error('Email failed:', err.message);
  }
}
