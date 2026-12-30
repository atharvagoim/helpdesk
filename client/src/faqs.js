// Shown on the help page and used by the AI to answer customers, so keep them accurate.
// Only describes how this app behaves. Add your own policies (refunds, delivery times) here.
export const FAQS = [
  { q: 'How do I contact support?', a: 'Choose a category on the help page, or open “My tickets” and press “New ticket”. The AI assistant answers first. If that does not solve it, choose “Raise a ticket” and our team replies in the same place. Every ticket has its own ID, such as HD-1001.' },
  { q: 'Where can I see replies to my ticket?', a: 'Open “My tickets” and select the ticket. The whole conversation and its current status are on that page.' },
  { q: 'What do the ticket statuses mean?', a: 'Open: we have received it. In Progress: someone is working on it. Resolved: we think it is fixed. Closed: it is finished and takes no more replies.' },
  { q: 'My problem came back. What should I do?', a: 'If the ticket is Resolved, reply to it and it reopens. If it is Closed, please create a new ticket and mention the old ID.' },
  { q: 'How is the priority of my ticket decided?', a: 'It is set automatically from your description, and our team can change it. Explaining how the problem affects you helps us get it right.' },
  { q: 'Why does my ticket say “Under review”?', a: 'Our team is checking the ticket before it goes to an agent. You can reply once the review is done. Tickets that are not support requests may be removed.' },
  { q: 'Can I delete a ticket?', a: 'Yes. Open the ticket and select the bin icon at the top. The ticket and all its messages are removed permanently, for our team too. If you still need help, keep the ticket open.' },
  { q: 'Who can see my tickets?', a: 'Only you and our support team. Other customers cannot see them.' },
];
