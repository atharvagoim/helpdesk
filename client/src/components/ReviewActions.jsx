import { useState } from 'react';
import { PRIORITIES } from '../api.js';
import ConfirmDialog from './ConfirmDialog.jsx';
import SelectMenu from './SelectMenu.jsx';

// The admin's decision on a flagged ticket: accept it with a priority, or delete it.
export default function ReviewActions({ ticket, busy, onApprove, onDelete }) {
  const [priority, setPriority] = useState(ticket.priority);
  const [deleting, setDeleting] = useState(false);
  return (
    <div className="row">
      <SelectMenu label={`Priority for ${ticket.ref}`} value={priority} options={PRIORITIES.map((p) => ({ value: p, text: p }))} disabled={busy} onChange={setPriority} />
      <button disabled={busy} onClick={() => onApprove(priority)}>Mark as normal</button>
      <button className="ghost danger" disabled={busy} onClick={() => setDeleting(true)}>Delete</button>
      {deleting && (
        <ConfirmDialog danger title="Delete this ticket?" confirmText="Delete ticket" onCancel={() => setDeleting(false)} onConfirm={() => { setDeleting(false); onDelete(); }}>
          <p className="confirm-change"><strong>{ticket.subject}</strong><br /><span className="muted small">{ticket.ref}</span></p>
          <p className="muted small">The customer will no longer see it either. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </div>
  );
}
