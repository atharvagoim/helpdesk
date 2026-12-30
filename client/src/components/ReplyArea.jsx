import Composer from './Composer.jsx';
import Icon from './Icon.jsx';

// Below the chat: the message box, or who is replying when it is locked.
// `handler` is the name of someone else assigned to the ticket, if any.
export default function ReplyArea({ perms, lock, handler, busy, body, setBody, internal, setInternal, onAskLock, onUnlock, onSend }) {
  const asNote = internal || !perms.reply;

  // An admin is replying: the agent can only read.
  if (!perms.note) {
    return (
      <div className="lock-bar" role="status">
        <Icon name="lock" />
        <p><strong>{lock?.name ?? 'An admin'} is replying to this ticket</strong>
          <span>You can read the chat. It unlocks when they finish.{body && ' Your unsent text is kept.'}</span></p>
      </div>
    );
  }
  // Not locked by this admin yet: replying needs a confirmation, a note does not.
  if (perms.takeOver && !internal) {
    return (
      <div className="lock-bar">
        <Icon name="lock" />
        <p><strong>{lock ? `${lock.name} is replying to this ticket` : 'Replies are locked'}</strong>
          <span>{handler ? `${handler} is handling this ticket.` : 'Assign this ticket, or unlock it to reply yourself.'}</span></p>
        <button className="ghost" onClick={() => setInternal(true)}>Add a note</button>
        <button disabled={busy} onClick={() => onAskLock()}>Unlock and reply</button>
      </div>
    );
  }
  return (
    <>
      {lock?.mine && handler && (
        <div className="lock-bar" role="status">
          <Icon name="lock" />
          <p><strong>You are replying</strong><span>{handler}&apos;s chat is locked until you finish.</span></p>
          <button className="ghost" disabled={busy} onClick={onUnlock}>Finish and unlock</button>
        </div>
      )}
      <div className={`reply ${asNote ? 'as-note' : ''}`}>
        <div className="chips">
          <button className="chip" aria-pressed={!asNote} disabled={!perms.reply && !perms.takeOver} title="The customer will see this" onClick={() => (perms.reply ? setInternal(false) : onAskLock())}>Reply</button>
          <button className="chip" aria-pressed={asNote} title="Only support staff will see this" onClick={() => setInternal(true)}>Note</button>
        </div>
        <Composer value={body} onChange={setBody} onSend={onSend} busy={busy} placeholder={asNote ? 'Write a note only support staff can see' : 'Write a reply'} />
      </div>
    </>
  );
}
