import { useFetch } from '../../hooks/useFetch.js';
import { navigate } from '../../lib/router.js';
import { Icon } from '../ui/index.js';

const FIN_NAV = [
  { to: '/finance', label: 'Overview', icon: 'wallet', match: (p) => p[0] === 'finance' && !p[1] },
  { to: '/finance/transactions', label: 'Transactions', icon: 'list', match: (p) => p[1] === 'transactions' },
  { to: '/finance/ledger', label: 'Ledger', icon: 'book', match: (p) => p[1] === 'ledger' },
  { to: '/finance/accounts', label: 'Accounts', icon: 'bank', match: (p) => p[1] === 'accounts' },
  { to: '/finance/budgets', label: 'Budgets', icon: 'target', match: (p) => p[1] === 'budgets' },
  { to: '/finance/reports', label: 'Reports', icon: 'chart', match: (p) => p[1] === 'reports' },
];

export function Sidebar({ route, overdue, onNewProject, onNavigate, theme, setTheme, onLogout }) {
  const { data: projects } = useFetch('/projects');
  const p = route.path;
  const go = (to) => (e) => { e.preventDefault(); navigate(to); onNavigate(); };
  return (
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Icon name="sprout" size={17} /></span> Grove</div>
      <a href="#/" className={`nav-item ${p.length === 0 ? 'active' : ''}`} onClick={go('/')}>
        <Icon name="home" /> <span className="name">Dashboard</span>
      </a>
      <a href="#/upcoming" className={`nav-item ${p[0] === 'upcoming' ? 'active' : ''}`} onClick={go('/upcoming')}>
        <Icon name="calendar" /> <span className="name">Upcoming</span>
        {overdue > 0 && <span className="count alert" title={`${overdue} overdue`}>{overdue}</span>}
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
