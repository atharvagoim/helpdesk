import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { Routes, Route, NavLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api.js';
import CustomerLayout from './components/CustomerLayout.jsx';
import Icon from './components/Icon.jsx';
import TopBar from './components/TopBar.jsx';
import Chat from './pages/Chat.jsx';
import Conversation, { ChatEmpty } from './pages/Conversation.jsx';
import Help from './pages/Help.jsx';
import Landing from './pages/Landing.jsx';
import TicketList from './pages/TicketList.jsx';
import NewTicket from './pages/NewTicket.jsx';
import TicketDetail from './pages/TicketDetail.jsx';
import Dashboard from './pages/Dashboard.jsx';

export default function App() {
  const [session, setSession] = useState(undefined);
  const [offline, setOffline] = useState(false);
  const navigate = useNavigate();
  const { pathname, search, state } = useLocation();
  const isAdmin = session?.user.role === 'admin';

  useEffect(() => {
    api('/auth/me').then((me) => setSession(me.user ? me : null)).catch(() => setOffline(true));
  }, []);

  // `news` goes up when something changed that the open list should show.
  const [news, setNews] = useState(0);
  const known = useRef(null);
  const refreshUnassigned = useCallback(() => {
    if (!isAdmin) return;
    api('/staff/unassigned-count').then((next) => {
      const old = known.current;
      known.current = next;
      if (old && (old.count !== next.count || old.flagged !== next.flagged)) setNews((n) => n + 1);
    }).catch(() => {});
  }, [isAdmin]);

  // Something new arrived: refresh the counts and the lists.
  const onNews = useCallback(() => { setNews((n) => n + 1); refreshUnassigned(); }, [refreshUnassigned]);

  // Notice new unassigned or flagged tickets: on every page change and once a minute.
  useEffect(() => {
    refreshUnassigned();
    const timer = setInterval(refreshUnassigned, 60000);
    return () => clearInterval(timer);
  }, [refreshUnassigned, pathname]);

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  if (offline) {
    return (
      <div className="center">
        <p>Cannot reach the server.</p>
        <button onClick={() => window.location.reload()}>Try again</button>
      </div>
    );
  }
  if (session === undefined) return <p className="center muted">Loading…</p>;
  // Any address shows the home page until signing in, and then opens.
  if (!session) return <Landing onSignedIn={setSession} />;

  const { user, aiEnabled } = session;
  const staff = user.role !== 'customer';

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    startTransition(() => { setSession(null); navigate('/'); });
  }

  // Both changes happen together, so the new user never loads the previous user's page.
  const onSwitch = (next) => startTransition(() => {
    setSession(next);
    navigate(next.user.role === 'customer' ? '/help' : '/tickets');
  });

  if (!staff) {
    return (
      <CustomerLayout user={user} onSwitch={onSwitch} onLogout={logout}>
        <Routes>
          <Route path="/help" element={<Help />} />
          <Route element={<Chat />}>
            <Route path="/tickets" element={<ChatEmpty />} />
            <Route path="/tickets/:id" element={<Conversation />} />
            <Route path="/new" element={<NewTicket key={`${search}${state?.raise ?? ''}`} user={user} />} />
          </Route>
          <Route path="*" element={<Navigate to="/help" replace />} />
        </Routes>
      </CustomerLayout>
    );
  }

  return (
    <div className={`staff ${isAdmin ? 'admin' : ''}`}>
      <TopBar user={user} onSwitch={onSwitch} onLogout={logout} onNews={onNews}>
        <nav className="topnav">
          <NavLink to="/tickets"><Icon name="tickets" />{isAdmin ? 'All tickets' : 'My tickets'}</NavLink>
          <NavLink to="/dashboard"><Icon name="dashboard" />Dashboard</NavLink>
        </nav>
      </TopBar>
      {/* Remount on user change so one role's data is never shown to another. */}
      <main key={user.id}>
        <Routes>
          <Route path="/tickets" element={<TicketList role={user.role} news={news} onAssigned={refreshUnassigned} />} />
          <Route path="/tickets/:id" element={<TicketDetail user={user} aiEnabled={aiEnabled} onChanged={refreshUnassigned} />} />
          <Route path="/dashboard" element={<Dashboard user={user} aiEnabled={aiEnabled} news={news} />} />
          <Route path="*" element={<Navigate to="/tickets" replace />} />
        </Routes>
      </main>
    </div>
  );
}
