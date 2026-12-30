import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import Avatar from './Avatar.jsx';
import Icon from './Icon.jsx';
import TopBar from './TopBar.jsx';

// Page frame for customers: top bar, sidebar and content panel.
export default function CustomerLayout({ user, onSwitch, onLogout, children }) {
  const chat = useLocation().pathname !== '/help';
  const [showSupport, setShowSupport] = useState(true);

  return (
    <div className={`shell ${chat ? 'shell-chat' : ''}`}>
      <TopBar user={user} onSwitch={onSwitch} onLogout={onLogout} />
      <div className="body">
        <aside className="sidebar">
          <nav>
            <NavLink to="/help"><Icon name="help" />Help &amp; Support</NavLink>
            <NavLink to="/tickets"><Icon name="contact" />My tickets</NavLink>
            <NavLink to="/new"><Icon name="plus" />New ticket</NavLink>
            <button onClick={onLogout}><Icon name="logout" />Logout</button>
          </nav>
          <div className="sidebar-foot">
            {showSupport && (
              <div className="support">
                <button className="close" aria-label="Hide this message" onClick={() => setShowSupport(false)}><Icon name="close" size={16} /></button>
                <strong><Icon name="headset" />Need Support?</strong>
                <Link to="/new">Connect with our team to get support.</Link>
              </div>
            )}
            <div className="profile account">
              <Avatar name={user.name} role={user.role} />
              <span><strong>{user.name}</strong><br /><span className="muted small">{user.email}</span></span>
            </div>
          </div>
        </aside>
        <main key={user.id}>{children}</main>
      </div>
    </div>
  );
}
