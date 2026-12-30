import { useEffect, useRef } from 'react';
import Icon from './Icon.jsx';

// Asks before a change is made. `danger` is for things that cannot be undone. Escape, Cancel or a click outside all leave things as they were.
export default function ConfirmDialog({ title, confirmText, danger, onConfirm, onCancel, children }) {
  const dialog = useRef(null);
  useEffect(() => {
    const el = dialog.current;
    el.showModal(); // the browser keeps keyboard focus inside and blocks the page behind
    return () => el.close(); // also returns focus to where it was
  }, []);
  return (
    <dialog className={`confirm ${danger ? 'confirm-danger' : ''}`} ref={dialog} aria-labelledby="confirm-title"
      onCancel={(e) => { e.preventDefault(); onCancel(); }}
      onClick={(e) => { if (e.target === dialog.current) onCancel(); }}>
      <div className="confirm-box">
        <span className="confirm-icon"><Icon name={danger ? 'trash' : 'warning'} size={34} /></span>
        <h3 id="confirm-title">{title}</h3>
        {children}
        <div className="confirm-actions">
          <button className="ghost" autoFocus onClick={onCancel}>Cancel</button>
          <button className="confirm-yes" onClick={onConfirm}>{confirmText}</button>
        </div>
      </div>
    </dialog>
  );
}
