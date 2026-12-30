const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const RETRY_MS = [400, 1000, 2000];

// Loading data is retried while the server restarts. Changes are never repeated automatically,
// because the first attempt may have gone through.
export async function api(path, { method = 'GET', body } = {}, attempt = 0) {
  const retry = async () => {
    await wait(RETRY_MS[attempt]);
    return api(path, { method, body }, attempt + 1);
  };
  const canRetry = method === 'GET' && attempt < RETRY_MS.length;
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    if (canRetry) return retry();
    throw new Error('Cannot reach the server. Check your connection');
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => null);
  if (!data) {
    // Our API always answers in JSON, so this came from a proxy in front of a stopped server.
    if (canRetry) return retry();
    throw new Error('The server is not responding. Please try again in a moment');
  }
  if (!res.ok) {
    // A session that expired mid-use sends the user back to sign-in.
    if (res.status === 401 && !path.startsWith('/auth/')) window.location.assign('/');
    throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  }
  return data;
}

export const CATEGORIES = ['Billing', 'Technical', 'Account', 'Shipping', 'General'];
export const PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'];
export const STATUSES = ['Open', 'In Progress', 'Resolved', 'Closed'];
export const when = (d) => new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

export function duration(ms) {
  const minutes = Math.max(1, Math.round(ms / 60000));
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 48 * 60) return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
  return `${Math.floor(minutes / 1440)}d`;
}
export const timeLeft = (date) => {
  const left = new Date(date) - Date.now();
  return left > 0 ? duration(left) : 'any moment';
};

// Time for today, date for anything older.
export const chatTime = (d) => {
  const date = new Date(d);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString('en-IN', { timeStyle: 'short' })
    : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

// Repeat while the page is visible. Returns the function that stops it.
export function poll(fn, ms = 10000) {
  const timer = setInterval(() => { if (!document.hidden) fn(); }, ms);
  return () => clearInterval(timer);
}
