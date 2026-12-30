import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

const TYPING_MS = 2000;

// A common question whose answer is typed out each time it is opened.
export default function Faq({ question, answer }) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(0);
  const done = shown >= answer.length;

  useEffect(() => {
    if (!open) return undefined;
    // People who turn animations off in their system settings see the answer at once.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setShown(answer.length);
      return undefined;
    }
    setShown(0);
    const start = performance.now();
    let frame = requestAnimationFrame(function type(now) {
      const progress = Math.min(1, Math.max(0, now - start) / TYPING_MS);
      setShown(Math.floor(progress * answer.length));
      if (progress < 1) frame = requestAnimationFrame(type);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, answer]);

  // The untyped part is invisible but keeps its space, so the page does not jump.
  return (
    <details className="faq" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{question}<Icon name="chevron" size={18} /></summary>
      <p className="sr-only">{answer}</p>
      <p aria-hidden="true">{answer.slice(0, shown)}{!done && <span className="caret" />}<span className="untyped">{answer.slice(shown)}</span></p>
      <p className={done ? '' : 'untyped'}>Still not resolved? <Link to="/new" state={{ raise: question }}>Raise a ticket</Link></p>
    </details>
  );
}
