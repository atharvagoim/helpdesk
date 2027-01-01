import Avatar from './Avatar.jsx';
import Icon from './Icon.jsx';
import { useDemoSwitch } from '../useDemoSwitch.js';
import { useDropdown } from '../useDropdown.js';

// The signed-in user, with demo accounts to switch to (when the server allows it) and logout.
export default function AccountMenu({ user, onSwitch, onLogout }) {
  const { open, setOpen, root } = useDropdown();
  const { users, busy, error, change } = useDemoSwitch((next) => {
    setOpen(false);
    onSwitch(next);
  });

  return (
    <div className="account-menu" ref={root}>
      <button className="account-button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Avatar name={user.name} role={user.role} /><span>{user.name}</span><Icon name="chevron" size={18} />
      </button>
      {open && (
        <div className="account-panel">
          <p className="account-email muted small">Signed in as {user.email} ({user.role})</p>
          {users.length > 1 && <p className="account-label">Switch demo account</p>}
          {users.length > 1 && users.map((u) => (
            <button key={u.id} className="account-item" disabled={busy} aria-current={u.id === user.id || undefined}
              onClick={() => (u.id === user.id ? setOpen(false) : change(u.email))}>
              <Avatar name={u.name} role={u.role} />
              <span className="account-name">{u.name}<br /><span className="muted small">{u.role[0].toUpperCase() + u.role.slice(1)}</span></span>
              {u.id === user.id && <Icon name="check" size={18} />}
            </button>
          ))}
          {error && <p className="error small" role="alert">{error}</p>}
          <button className="account-item account-logout" onClick={onLogout}><Icon name="logout" size={18} />Logout</button>
        </div>
      )}
    </div>
  );
}
