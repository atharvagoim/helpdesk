import { useEffect, useState } from 'react';
import { api } from './api.js';

// Demo accounts to switch to without a password. Empty unless the server has this turned on.
export function useDemoSwitch(onSwitch) {
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/auth/demo').then((data) => setUsers(data.users)).catch(() => {});
  }, []);

  async function change(email) {
    setBusy(true);
    setError('');
    try {
      onSwitch(await api('/auth/demo', { method: 'POST', body: { email } }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return { users, busy, error, change };
}
