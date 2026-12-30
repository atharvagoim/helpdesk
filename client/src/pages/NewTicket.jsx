import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { api, CATEGORIES } from '../api.js';
import Composer from '../components/Composer.jsx';
import Icon from '../components/Icon.jsx';

// What the assistant asks once the customer picks a category.
const QUESTIONS = {
  Billing: 'Okay, a billing issue. What happened? For example, were you charged twice, or is something wrong on an invoice?',
  Technical: 'Okay, something is not working. What were you trying to do, and what did you see instead?',
  Account: 'Okay, your account. What are you having trouble with? For example, signing in or changing your details.',
  Shipping: 'Okay, a delivery issue. What is going on with your order? For example, is it late, damaged or the wrong item?',
  General: 'Sure, tell me what is on your mind.',
};

// A support chat: AI answers first, and the customer can raise a ticket at any point.
export default function NewTicket({ user }) {
  const navigate = useNavigate();
  const refreshList = useOutletContext();
  const [params] = useSearchParams();
  const [picked, setPicked] = useState(CATEGORIES.includes(params.get('category')) ? params.get('category') : '');
  const [guess, setGuess] = useState(''); // the AI's category, used until the customer picks one
  const category = picked || guess;
  const [chat, setChat] = useState([]); // [{ question, result }]; no result while waiting
  const [solvedCount, setSolvedCount] = useState(0); // questions up to here are solved
  const unresolved = useLocation().state?.raise; // a common question that did not help
  const [raising, setRaising] = useState(Boolean(unresolved));
  const [subject, setSubject] = useState(unresolved ?? '');
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const end = useRef(null);

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [chat, solvedCount, raising]);

  async function ask() {
    const question = text.trim();
    setText('');
    setError('');
    setBusy(true);
    setChat([...chat, { question }]);
    try {
      const result = await api('/help/ask', { method: 'POST', body: { question: question.slice(0, 500) } });
      setChat([...chat, { question, result }]);
      setGuess(result.category);
    } catch (err) {
      setChat(chat);
      setText(question);
      setError(err.message);
    }
    setBusy(false);
  }

  // Carry over the unsolved part of what the customer already typed so they never repeat themselves.
  function raise() {
    const typed = [...chat.slice(solvedCount).map((c) => c.question), text.trim()].filter(Boolean);
    setSubject((typed[0] ?? '').split('\n')[0].slice(0, 150));
    setText(typed.join('\n').slice(0, 5000));
    setError('');
    setRaising(true);
  }

  async function submit() {
    if (subject.trim().length < 5) return setError('Please write the problem in a few words (at least 5 characters).');
    if (text.trim().length < 10) return setError('Please tell us a little more about the problem (at least 10 characters).');
    setBusy(true);
    setError('');
    try {
      const { ticket } = await api('/tickets', { method: 'POST', body: { subject, description: text, category: category || 'General' } });
      refreshList();
      navigate(`/tickets/${ticket.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  const last = chat.at(-1);
  const solved = solvedCount === chat.length;
  return (
    <>
      <div className="chat-head">
        <Link className="round back" to="/tickets" aria-label="Back to tickets"><Icon name="back" /></Link>
        <span className="avatar soft"><Icon name="headset" /></span>
        <div className="chat-title">
          <strong>{raising ? 'New ticket' : 'Support assistant'}</strong>
          <span className="muted small">{raising ? 'Our support team will reply here' : 'AI answers first and may make mistakes'}</span>
        </div>
        {!raising && <button className="ghost" disabled={busy} onClick={raise}>Raise a ticket</button>}
      </div>
      <div className="chat-body" aria-live="polite">
        <div className="bubble">
          <p>Hi {user.name.split(' ')[0]}, what problem are you facing today?</p>
          <p className="muted small">Pick what it is about, or just type it below in your own words.</p>
          <div className="chips">
            {CATEGORIES.map((c) => <button key={c} className="chip" aria-pressed={category === c} onClick={() => setPicked(c)}>{c}</button>)}
          </div>
        </div>
        {picked && <div className="bubble"><p>{QUESTIONS[picked]}</p></div>}
        {chat.map((c, i) => (
          <div className="exchange" key={i}>
            <div className="bubble mine"><p className="pre">{c.question}</p></div>
            <div className="bubble">
              <strong className="small">AI assistant</strong>
              <p className="pre">{!c.result ? 'Typing…' : c.result.answered ? c.result.answer : 'I do not have an answer for that, but our support team can look into it for you.'}</p>
            </div>
          </div>
        ))}
        {last?.result && !raising && (solved ? <p className="pill">Glad that helped! You can ask something else any time.</p> : (
          <div className="bubble">
            <p>{last.result.answered ? 'Did this solve the problem you are facing?' : 'Shall I pass this on to our team?'}</p>
            <div className="row">
              {last.result.answered && <button className="ghost" onClick={() => setSolvedCount(chat.length)}>Yes, solved</button>}
              <button onClick={raise}>{last.result.answered ? 'No, raise a ticket' : 'Raise a ticket'}</button>
            </div>
          </div>
        ))}
        {raising && (
          <div className="bubble">
            <label>In a few words, what is the problem?
              <input name="subject" maxLength={150} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="For example: My parcel has not arrived" />
            </label>
            <p>Now tell us more in the box below. When did it start, what have you tried, and how is it affecting you? The more we know, the faster we can help.</p>
          </div>
        )}
        {raising && busy && <p className="pill">Sending…</p>}
        <span ref={end} />
      </div>
      {error && <p className="error chat-foot" role="alert">{error}</p>}
      <Composer value={text} onChange={setText} onSend={raising ? submit : ask} busy={busy} minLength={raising ? 1 : 3}
        placeholder={raising ? 'Tell us more about what you are facing' : 'Tell us what you are facing'} />
    </>
  );
}
