import { Notification } from '../models.js';

// In-app notifications for staff, shown under the bell. Nobody is told about their own actions.
// An unread one of the same kind for the same ticket is refreshed, so ten replies do not make ten entries.
// A failure here never fails the request.
export async function alertStaff(recipients, actor, ticket, type, text) {
  const ids = new Set(recipients.filter(Boolean).map((u) => String(u._id ?? u)));
  ids.delete(String(actor._id));
  if (!ids.size) return;
  const update = { $set: { text, at: new Date() } };
  try {
    // One database call, however many people are told.
    await Notification.bulkWrite([...ids].map((user) =>
      ({ updateOne: { filter: { user, ticket: ticket._id, type, read: false }, update, upsert: true } })), { ordered: false });
  } catch (err) {
    console.error('Notification failed:', err.message);
  }
}
