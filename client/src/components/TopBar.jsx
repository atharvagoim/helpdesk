import { Link } from 'react-router-dom';
import AccountMenu from './AccountMenu.jsx';
import Icon from './Icon.jsx';
import NotificationBell from './NotificationBell.jsx';
import ThemeButton from './ThemeButton.jsx';

// The same top bar for customers, agents and admins. `children` is optional navigation.
export default function TopBar({ user, onSwitch, onLogout, onNews, children }) {
  return (
    <header className="topbar">
      <Link className="brand" to="/"><span className="logo"><Icon name="headset" size={22} /></span>HelpDesk</Link>
      {children}
      <ThemeButton />
      {user.role !== 'customer' && <NotificationBell key={user.id} onNews={onNews} />}
      <AccountMenu user={user} onSwitch={onSwitch} onLogout={onLogout} />
    </header>
  );
}
