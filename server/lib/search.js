// The ID people see and search for, built from the unique ticket number.
export const ticketRef = (ticket) => `HD-${ticket.number}`;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// "HD-1004", "HD1004" and "#1004" search by ID only. A bare "1004" also searches the text.
// Partial IDs match from the start. `customerIds` are customers whose name matched.
export function searchFilter(q, customerIds = []) {
  // Search runs on every keystroke: an ID prefix with no digits yet must not empty the list.
  if (/^(hd-?|#)$/i.test(q)) return {};
  const id = /^(hd-?|#)?(\d+)$/i.exec(q);
  const byId = id && { $expr: { $regexMatch: { input: { $toString: '$number' }, regex: `^${id[2]}` } } };
  if (id?.[1]) return byId;
  const text = { $regex: escapeRegex(q), $options: 'i' };
  const or = [{ subject: text }, { description: text }];
  if (byId) or.push(byId);
  if (customerIds.length) or.push({ customer: { $in: customerIds } });
  return { $or: or };
}

export const nameFilter = (q) => ({ role: 'customer', name: { $regex: escapeRegex(q), $options: 'i' } });
