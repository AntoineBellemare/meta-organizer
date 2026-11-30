import { CalendarCheck, FolderKanban, History as HistoryIcon, LayoutDashboard, Settings as SettingsIcon, Tags as TagsIcon, Waypoints } from 'lucide-react';
import { Navigate, NavLink, Route, Routes } from 'react-router';
import type { Bootstrap } from '../shared/types';
import { Avatar, SessionEnded, Toasts } from './components/ui';
import { useBootstrap } from './lib/api';
import { todayIso } from './lib/dates';
import { useModel, type Model } from './lib/model';
import { SessionEndedError, useSessionEnded } from './lib/session';
import { Agenda } from './pages/Agenda';
import { History } from './pages/History';
import { Overview } from './pages/Overview';
import { ProjectDetail } from './pages/ProjectDetail';
import { Projects } from './pages/Projects';
import { Settings } from './pages/Settings';
import { Tags } from './pages/Tags';

export function App() {
  const sessionEnded = useSessionEnded();
  return (
    <>
      <Content />
      {sessionEnded && <SessionEnded />}
    </>
  );
}

function Content() {
  const { data, error, isPending, refetch } = useBootstrap();
  // After the sign-in expires, the last loaded data stays visible behind the sign-in dialog.
  if (data && (!error || error instanceof SessionEndedError)) return <Shell data={data} />;
  if (isPending) return <div className="empty" style={{ paddingTop: '30vh' }}>Loading…</div>;
  return (
    <div className="empty" style={{ paddingTop: '30vh' }}>
      <p>{error instanceof Error ? error.message : 'Could not load your projects.'}</p>
      <button className="btn" onClick={() => refetch()}>
        Try again
      </button>
    </div>
  );
}

function Shell({ data }: { data: Bootstrap }) {
  const model = useModel(data);
  return (
    <div className="app">
      <Sidebar model={model} />
      <main className="main">
        <Routes>
          <Route path="/" element={<Overview model={model} />} />
          <Route path="/projects" element={<Projects model={model} />} />
          <Route path="/projects/:id" element={<ProjectDetail model={model} />} />
          <Route path="/agenda" element={<Agenda model={model} />} />
          <Route path="/tags" element={<Tags model={model} />} />
          <Route path="/history" element={<History model={model} />} />
          <Route path="/settings" element={<Settings model={model} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Toasts />
    </div>
  );
}

function Sidebar({ model }: { model: Model }) {
  const me = model.data.me;
  const today = todayIso();
  const late = model.data.todos.filter(
    (t) => t.status !== 'done' && t.dueDate && t.dueDate < today && (t.assigneeId === me.id || t.assigneeId === null),
  ).length;
  const items = [
    { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
    { to: '/projects', label: 'Projects', icon: FolderKanban },
    { to: '/agenda', label: 'Agenda', icon: CalendarCheck, badge: late },
    { to: '/tags', label: 'Tags', icon: TagsIcon },
    { to: '/history', label: 'History', icon: HistoryIcon },
    { to: '/settings', label: 'Settings', icon: SettingsIcon },
  ];
  return (
    <aside className="sidebar">
      <div className="brand">
        <Waypoints size={18} aria-hidden />
        <span>Organizer</span>
      </div>
      <nav className="nav" aria-label="Main">
        {items.map(({ to, label, icon: Icon, end, badge }) => (
          <NavLink key={to} to={to} end={end} aria-label={label}>
            <Icon size={16} aria-hidden />
            <span>{label}</span>
            {badge ? (
              <span className="pill" style={{ marginLeft: 'auto', height: 18, padding: '0 6px' }} title={`${badge} late`}>
                {badge}
              </span>
            ) : null}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-foot">
        <Avatar user={me} />
        <span className="who">
          {me.name}
          {me.dev && <span className="muted small"> · dev</span>}
        </span>
      </div>
    </aside>
  );
}
