import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { ActionsProvider, ConfigProvider, useData, useFetch, useRoute, navigate } from './store.jsx';
import { Icon, Loading, setCurrency } from './ui.jsx';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Project from './pages/Project.jsx';
import NewProject from './pages/NewProject.jsx';
import TxModal from './pages/finance/TxModal.jsx';
import FinanceOverview from './pages/finance/Overview.jsx';
import Transactions from './pages/finance/Transactions.jsx';
import Ledger from './pages/finance/Ledger.jsx';
import Accounts from './pages/finance/Accounts.jsx';
import Budgets from './pages/finance/Budgets.jsx';
import Reports from './pages/finance/Reports.jsx';
import Settings from './pages/Settings.jsx';

const FIN_NAV = [
  { to: '/finance', label: 'Overview', icon: 'wallet', match: (p) => p[0] === 'finance' && !p[1] },
  { to: '/finance/transactions', label: 'Transactions', icon: 'list', match: (p) => p[1] === 'transactions' },
  { to: '/finance/ledger', label: 'Ledger', icon: 'book', match: (p) => p[1] === 'ledger' },
  { to: '/finance/accounts', label: 'Accounts', icon: 'bank', match: (p) => p[1] === 'accounts' },
  { to: '/finance/budgets', label: 'Budgets', icon: 'target', match: (p) => p[1] === 'budgets' },
  { to: '/finance/reports', label: 'Reports', icon: 'chart', match: (p) => p[1] === 'reports' },
];

function Sidebar({ route, onNewProject, onNavigate, theme, setTheme, onLogout }) {
  const { data: projects } = useFetch('/projects');
  const p = route.path;
  const go = (to) => (e) => { e.preventDefault(); navigate(to); onNavigate(); };
  return (
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Icon name="sprout" size={17} /></span> Grove</div>
      <a href="#/" className={`nav-item ${p.length === 0 ? 'active' : ''}`} onClick={go('/')}>
        <Icon name="home" /> <span className="name">Dashboard</span>
      </a>

      <div className="nav-label">
        Projects
        <button onClick={onNewProject} aria-label="New project" title="New project"><Icon name="plus" size={16} /></button>
      </div>
      {(projects ?? []).map((pr) => {
        const open = pr.task_count - pr.done_count;
        return (
          <a key={pr.id} href={`#/p/${pr.id}`} className={`nav-item ${p[0] === 'p' && Number(p[1]) === pr.id ? 'active' : ''}`} onClick={go(`/p/${pr.id}`)}>
            <span className="emoji">{pr.emoji}</span>
            <span className="name">{pr.name}</span>
            {open > 0 && <span className="count">{open}</span>}
          </a>
        );
      })}
      {projects && projects.length === 0 && <div className="faint" style={{ padding: '4px 10px', fontSize: 13 }}>No projects yet</div>}

      <div className="nav-label">Finance</div>
      {FIN_NAV.map((n) => (
        <a key={n.to} href={`#${n.to}`} className={`nav-item ${n.match(p) ? 'active' : ''}`} onClick={go(n.to)}>
          <Icon name={n.icon} /> <span className="name">{n.label}</span>
        </a>
      ))}

      <a href="#/settings" className={`nav-item ${p[0] === 'settings' ? 'active' : ''}`} onClick={go('/settings')} style={{ marginTop: 'auto' }}>
        <Icon name="settings" /> <span className="name">Settings</span>
      </a>
      <div className="sidebar-foot" style={{ marginTop: 8 }}>
        <button className="btn ghost sm" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} title="Toggle theme">
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} /> {theme === 'dark' ? 'Light' : 'Dark'}
        </button>
        <button className="btn ghost sm" onClick={onLogout} title="Sign out"><Icon name="logout" size={16} /> Sign out</button>
      </div>
    </aside>
  );
}

function Shell({ config, reloadConfig }) {
  const route = useRoute();
  const { bump } = useData();
  const [navOpen, setNavOpen] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [tx, setTx] = useState(null); // null | {} | {entry}
  const [theme, setThemeState] = useState(document.documentElement.dataset.theme || 'light');
  const setTheme = (t) => {
    document.documentElement.dataset.theme = t;
    localStorage.setItem('grove-theme', t);
    setThemeState(t);
  };

  useEffect(() => { setNavOpen(false); window.scrollTo(0, 0); }, [route.path.join('/')]);

  const logout = async () => {
    await api.post('/auth/logout');
    window.dispatchEvent(new Event('grove:unauthorized'));
  };

  const actions = {
    newProject: () => setNewProject(true),
    newTransaction: (preset) => setTx({ preset }),
    editTransaction: (entry) => setTx({ entry }),
  };

  const [a, b] = route.path;
  let page;
  if (a === 'p' && b) page = <Project key={b} id={Number(b)} route={route} />;
  else if (a === 'finance') {
    page =
      b === 'transactions' ? <Transactions route={route} /> :
      b === 'ledger' ? <Ledger route={route} /> :
      b === 'accounts' ? <Accounts /> :
      b === 'budgets' ? <Budgets /> :
      b === 'reports' ? <Reports route={route} /> :
      <FinanceOverview />;
  } else if (a === 'settings') page = <Settings theme={theme} setTheme={setTheme} reloadConfig={reloadConfig} />;
  else page = <Dashboard />;

  return (
    <ActionsProvider value={actions}>
      <div className={`app ${navOpen ? 'nav-open' : ''}`}>
        <Sidebar route={route} onNewProject={() => setNewProject(true)} onNavigate={() => setNavOpen(false)} theme={theme} setTheme={setTheme} onLogout={logout} />
        {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
        <main className="main">
          <div className="topbar">
            <button className="icon-btn" onClick={() => setNavOpen(true)} aria-label="Open menu"><Icon name="menu" /></button>
            <strong className="row" style={{ gap: 8 }}><span className="brand-mark" style={{ width: 24, height: 24 }}><Icon name="sprout" size={15} /></span> Grove</strong>
          </div>
          <div className="page">{page}</div>
        </main>
        {newProject && (
          <NewProject
            onClose={() => setNewProject(false)}
            onCreated={(p) => { setNewProject(false); bump(); navigate(`/p/${p.id}`); }}
          />
        )}
        {tx && <TxModal {...tx} onClose={() => setTx(null)} onSaved={() => { setTx(null); bump(); }} />}
      </div>
    </ActionsProvider>
  );
}

export default function App() {
  const [authed, setAuthed] = useState(null);
  const [config, setConfig] = useState(null);

  const loadConfig = useCallback(async () => {
    const c = await api.get('/config');
    setCurrency(c.currency);
    setConfig(c);
  }, []);

  useEffect(() => {
    api.get('/auth/me').then((r) => setAuthed(r.authenticated)).catch(() => setAuthed(false));
    const off = () => setAuthed(false);
    window.addEventListener('grove:unauthorized', off);
    return () => window.removeEventListener('grove:unauthorized', off);
  }, []);

  useEffect(() => {
    if (authed) loadConfig().catch(() => setAuthed(false));
    else setConfig(null);
  }, [authed, loadConfig]);

  if (authed === null) return <Loading />;
  if (!authed) return <Login onSuccess={() => setAuthed(true)} />;
  if (!config) return <Loading />;
  return (
    <ConfigProvider value={config}>
      <Shell config={config} reloadConfig={loadConfig} />
    </ConfigProvider>
  );
}
