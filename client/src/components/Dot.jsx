import { PRIORITIES, STATUSES } from '../api.js';

const COLOURED = new Set([...STATUSES, ...PRIORITIES]);

// A value with its coloured dot. Anything that is not a status or priority is plain text.
export default function Dot({ text }) {
  return COLOURED.has(text) ? <span className={`dot ${text.toLowerCase().replace(' ', '-')}`}>{text}</span> : <span>{text}</span>;
}
