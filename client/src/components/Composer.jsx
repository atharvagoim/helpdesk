import { useAutoHeight } from '../useAutoHeight.js';
import Icon from './Icon.jsx';

// Message box: Enter sends, Shift+Enter starts a new line.
export default function Composer({ value, onChange, onSend, busy, minLength = 1, placeholder }) {
  const ready = !busy && value.trim().length >= minLength;
  const box = useAutoHeight(value, 160);
  function keyDown(e) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (ready) onSend();
  }
  return (
    <form className="composer" onSubmit={(e) => { e.preventDefault(); if (ready) onSend(); }}>
      <textarea ref={box} rows={1} maxLength={5000} value={value} placeholder={placeholder}
        aria-label={placeholder} onChange={(e) => onChange(e.target.value)} onKeyDown={keyDown} />
      <button className="send" aria-label="Send" disabled={!ready}><Icon name="send" /></button>
    </form>
  );
}
