import { useDemoSwitch } from '../useDemoSwitch.js';
import Icon from './Icon.jsx';

const ROLES = [['customer', 'Customer', 'Account'], ['agent', 'Agent', 'headset'], ['admin', 'Admin', 'dashboard']];

// One-click sign-in as any role. Only there when the server has the demo switch turned on.
export default function DemoLogin({ onSignedIn }) {
  const { users, busy, error, change } = useDemoSwitch(onSignedIn);
  if (!users.length) return null;
  return (
    <div className="demo">
      <p className="demo-title">or try the demo as</p>
      <div className="demo-roles">
        {ROLES.map(([role, label, icon]) => {
          const account = users.find((u) => u.role === role);
          return account && <button key={role} disabled={busy} title={`Sign in as ${account.name}`} onClick={() => change(account.email)}><Icon name={icon} size={18} />{label}</button>;
        })}
      </div>
      {error && <p className="error small" role="alert">{error}</p>}
      <p className="demo-note"><strong>For demonstration only.</strong> This is a mock login that skips the password. A real help desk always asks for one.</p>
    </div>
  );
}
