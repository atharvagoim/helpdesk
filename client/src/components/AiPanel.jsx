import { useState } from 'react';
import { api, CATEGORIES, PRIORITIES } from '../api.js';
import { useAutoHeight } from '../useAutoHeight.js';
import Icon from './Icon.jsx';
import PropertyMenu from './PropertyMenu.jsx';

const TOOLS = [
  { task: 'summary', icon: 'tickets', label: 'Summarise', title: 'Summary' },
  { task: 'triage', icon: 'tag', label: 'Triage', title: 'Suggested triage' },
  { task: 'reply', icon: 'contact', label: 'Draft reply', title: 'Suggested reply' },
];
const same = (list) => list.map((v) => [v, v]);

function EditableText({ label, value, onChange }) {
  const box = useAutoHeight(value, 280);
  return <label>{label}<textarea ref={box} rows={1} value={value} onChange={(e) => onChange(e.target.value)} /></label>;
}

// AI tools for one ticket. Results are kept, and one is shown at a time.
export default function AiPanel({ ticket, enabled, onUseReply, onApply, onAddNote }) {
  const [results, setResults] = useState({});
  const [active, setActive] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  async function run(task) {
    setActive(task);
    setBusy(task);
    setError('');
    try {
      const data = await api(`/tickets/${ticket.id}/ai/${task}`, { method: 'POST' });
      setResults((r) => ({ ...r, [task]: data }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }
  function choose(task) {
    setError('');
    if (results[task]) setActive(task);
    else run(task);
  }

  const result = results[active];
  const s = result?.suggestion;
  const edit = (key, value) => setResults((r) => ({ ...r, [active]: { ...r[active], suggestion: { ...r[active].suggestion, [key]: value } } }));
  const text = (key, label) => <EditableText label={label} value={s[key]} onChange={(v) => edit(key, v)} />;
  const perms = ticket.permissions;
  const canApply = perms.manage && ticket.status !== 'Closed';

  function details() {
    if (active === 'summary') {
      return (
        <>
          {text('summary', 'What happened')}
          {text('nextStep', 'Next step')}
          <button disabled={!perms.note} onClick={() => onAddNote(`AI summary (reviewed): ${s.summary}\nNext step: ${s.nextStep}`)}>Copy to internal note</button>
        </>
      );
    }
    if (active === 'reply') {
      return (
        <>
          {text('reply', 'Message to the customer')}
          <button disabled={!perms.reply && !perms.takeOver} onClick={() => onUseReply(s.reply)}>Put in reply box</button>
        </>
      );
    }
    const applied = s.category === ticket.category && (!perms.priority || s.priority === ticket.priority);
    return (
      <>
        <p className="ai-reason">{s.reason}</p>
        <div className="ai-fields">
          <PropertyMenu label="Category" value={s.category} options={same(CATEGORIES)} onChange={(v) => edit('category', v)} />
          {perms.priority && <PropertyMenu label="Priority" value={s.priority} options={same(PRIORITIES)} onChange={(v) => edit('priority', v)} />}
        </div>
        <button disabled={!canApply || applied} onClick={() => onApply({ category: s.category, ...(perms.priority && { priority: s.priority }), fromAiSuggestion: true })}>
          {applied ? 'Ticket already matches' : 'Apply to ticket'}
        </button>
      </>
    );
  }

  return (
    <section className="card ai">
      <h3>AI assistant</h3>
      {!enabled && <p className="muted small">Not configured. Add a Gemini or Groq key on the server.</p>}
      <div className="ai-tools">
        {TOOLS.map((t) => (
          <button key={t.task} aria-pressed={active === t.task} disabled={!enabled || Boolean(busy)} onClick={() => choose(t.task)}>
            <Icon name={t.icon} />{t.label}
          </button>
        ))}
      </div>
      {busy && <p className="ai-result ai-thinking" role="status">Reading the ticket…</p>}
      {error && <p className="error small" role="alert">{error}</p>}
      {result && !busy && (
        <div className="ai-result">
          <div className="row spread">
            <strong>{TOOLS.find((t) => t.task === active).title}</strong>
            <button className="ai-again" onClick={() => run(active)}>Try again</button>
          </div>
          {details()}
        </div>
      )}
    </section>
  );
}
