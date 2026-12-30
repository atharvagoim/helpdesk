import { Fragment, useEffect, useRef } from 'react';
import { when } from '../api.js';

const day = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
const time = (d) => new Date(d).toLocaleTimeString('en-IN', { timeStyle: 'short' });
const LABELS = { status: 'Status', priority: 'Priority', category: 'Category' };

// Messages and ticket changes in one list. The description is the first message.
// The viewer's own side is on the right: the customer's for customers, support's for staff.
function timeline({ ticket, messages }, staff) {
  const first = { at: ticket.createdAt, mine: !staff, name: ticket.customer?.name, body: ticket.description };
  const notice = (e) => (LABELS[e.type] && (!staff || e.detail.includes('→')) ? `${LABELS[e.type]}: ${e.detail}` : e.detail);
  const rest = [ // changes come first, so they stay above a message sent at the same moment
    ...ticket.history.filter((e) => LABELS[e.type] || (staff && ['assignee', 'lock'].includes(e.type))).map((e) => ({ at: e.at, notice: notice(e) })),
    ...messages.map((m) => ({ at: m.createdAt, mine: (m.author.role === 'customer') !== staff, name: m.author.name, body: m.body, internal: m.internal })),
    ...ticket.history.filter((e) => e.type === 'auto').map((e) => ({ at: e.at, mine: staff, name: 'HelpDesk · automatic reply', body: e.detail })),
  ];
  return [first, ...rest.sort((a, b) => new Date(a.at) - new Date(b.at))];
}

export default function Timeline({ data, staff = false }) {
  const body = useRef(null);
  const atBottom = useRef(true);
  const items = timeline(data, staff);

  // Show the newest message on opening and whenever something is added.
  useEffect(() => { body.current.scrollTop = body.current.scrollHeight; }, [items.length]);

  // Stay there when the message box below grows, unless the reader has scrolled up.
  useEffect(() => {
    const el = body.current;
    const observer = new ResizeObserver(() => { if (atBottom.current) el.scrollTop = el.scrollHeight; });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const onScroll = ({ currentTarget: el }) => { atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40; };

  return (
    <div className="chat-body" ref={body} onScroll={onScroll}>
      {items.map((item, i) => (
        <Fragment key={i}>
          {(i === 0 || day(items[i - 1].at) !== day(item.at)) && <p className="pill">{day(item.at)}</p>}
          {item.notice ? <p className="pill notice" title={when(item.at)}>{item.notice} · {time(item.at)}</p> : (
            <article className={`bubble ${item.mine ? 'mine' : ''} ${item.internal ? 'private' : ''}`}>
              {(staff || !item.mine) && <strong className="small">{item.name}</strong>}
              {item.internal && <span className="badge note">Internal note · hidden from customer</span>}
              <p className="pre">{item.body}</p>
              <span className="muted stamp">{time(item.at)}</span>
            </article>
          )}
        </Fragment>
      ))}
    </div>
  );
}
