import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, when } from '../api.js';
import { FAQS } from '../faqs.js';
import Badge from '../components/Badge.jsx';
import Faq from '../components/Faq.jsx';
import Icon from '../components/Icon.jsx';

const TOPICS = [
  { category: 'Billing', text: 'Charges, invoices and payments' },
  { category: 'Shipping', text: 'Deliveries, tracking and damaged parcels' },
  { category: 'Technical', text: 'Errors, crashes and things not working' },
  { category: 'Account', text: 'Sign-in, email and account details' },
  { category: 'General', text: 'Anything else you want to ask' },
];

export default function Help() {
  const [tickets, setTickets] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api('/tickets').then((d) => setTickets(d.tickets.slice(0, 3))).catch((e) => setError(e.message)); }, []);

  return (
    <div className="help">
      <section className="hero">
        <h1>Hello, how can we help?</h1>
        <p>What are you facing a problem with? Choose a category and tell us about it.</p>
      </section>

      <section className="topics">
        {TOPICS.map((t) => (
          <Link key={t.category} className="topic" to={`/new?category=${t.category}`}>
            <Icon name={t.category} size={24} />
            <strong>{t.category}</strong>
            <span className="small">{t.text}</span>
          </Link>
        ))}
      </section>

      <section>
        <h2>Common Questions</h2>
        {FAQS.map((f) => <Faq key={f.q} question={f.q} answer={f.a} />)}
        <p>Not what you are looking for? <Link to="/new">Ask the support assistant</Link></p>
      </section>

      <section>
        <div className="row spread">
          <h2>Your Recent Tickets</h2>
          <Link to="/tickets">View all</Link>
        </div>
        {error && <p className="error" role="alert">{error}</p>}
        {!tickets ? !error && <p className="muted">Loading…</p> : tickets.length === 0 ? <p className="muted">You have no tickets yet.</p> : tickets.map((t) => (
          <Link key={t.id} className="ticket-link" to={`/tickets/${t.id}`}>
            <span>{t.subject} <span className="muted small">{t.ref} · {when(t.updatedAt)}</span></span>
            {t.underReview ? <span className="badge note">Under review</span> : <Badge value={t.status} />}
          </Link>
        ))}
      </section>
    </div>
  );
}
