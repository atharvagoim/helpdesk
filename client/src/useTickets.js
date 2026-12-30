import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

// Loads a ticket list, and again when `params` or `refresh` change. Empty params are left out.
// The first load is immediate; later ones wait briefly, so typing does not send a request per key.
export function useTickets(params, refresh) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const started = useRef(false);
  const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value)).toString();

  useEffect(() => {
    let stale = false;
    const timer = setTimeout(() => {
      started.current = true;
      api(`/tickets?${query}`)
        .then((next) => { if (!stale) { setData(next); setError(''); } })
        .catch((err) => { if (!stale) setError(err.message); });
    }, started.current ? 200 : 0);
    return () => { stale = true; clearTimeout(timer); };
  }, [query, refresh]);

  return { data, setData, error, setError };
}
