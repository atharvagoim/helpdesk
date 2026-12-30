import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, chatTime } from '../api.js';

// The last summary of each person, kept until the page is reloaded.
const kept = new Map();

// AI summary of everything that is open. Runs only when asked.
export default function Briefing({ user, enabled }) {
  const [result, setResult] = useState(kept.get(user.id));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    setBusy(true);
    setError('');
    try {
      const next = await api('/staff/briefing', { method: 'POST' });
      kept.set(user.id, next);
      setResult(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const note = !enabled ? 'Not configured. Add a Gemini or Groq key on the server.'
    : result ? `Written ${chatTime(result.at)}`
      : `A short AI summary of ${user.role === 'admin' ? 'all open tickets' : 'your open tickets'} and what to do first.`;
  return (
    <section className="panel briefing dash-all">
      <div className="briefing-head">
        <div>
          <h3>What’s going on</h3>
          <p className="panel-note">{note}</p>
        </div>
        <button disabled={!enabled || busy} onClick={run}>{busy ? 'Summarising…' : result ? 'Update summary' : 'Summarise with AI'}</button>
      </div>
      {busy && !result && <p className="ai-thinking" role="status">Reading the tickets…</p>}
      {error && <p className="error small" role="alert">{error}</p>}
      {result && (
        <div className="briefing-body">
          <div>
            <h4>Overview</h4>
            <p>{result.overview}</p>
            {result.themes.length > 0 && <ul className="themes" aria-label="Shared problems">{result.themes.map((t) => <li key={t}>{t}</li>)}</ul>}
          </div>
          {result.actions.length > 0 && (
            <div>
              <h4>Do first</h4>
              <ul className="todo">
                {result.actions.map(({ action, ticket }) => (
                  <li key={ticket.id}>
                    <Link to={`/tickets/${ticket.id}`} state={{ back: '/dashboard' }}>{action}<small>{ticket.ref} · {ticket.subject}</small></Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
