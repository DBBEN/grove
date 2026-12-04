import { useEffect, useState } from 'react';
import Dashboard from '../../pages/DashboardPage.jsx';
import Project from '../../pages/ProjectPage.jsx';
import Settings from '../../pages/SettingsPage.jsx';
import NewProject from '../projects/NewProjectModal.jsx';
import TxModal from '../finance/TransactionModal.jsx';
import FinanceOverview from '../../pages/finance/OverviewPage.jsx';
import Transactions from '../../pages/finance/TransactionsPage.jsx';
import Ledger from '../../pages/finance/LedgerPage.jsx';
import Accounts from '../../pages/finance/AccountsPage.jsx';
import Budgets from '../../pages/finance/BudgetsPage.jsx';
import Reports from '../../pages/finance/ReportsPage.jsx';
import { api } from '../../api/client.js';
import { useData } from '../../context/AppProviders.jsx';
import { ActionsProvider } from '../../context/actions.js';
import { navigate, useRoute } from '../../lib/router.js';
import { Sidebar } from './Sidebar.jsx';
import Upcoming from '../../pages/UpcomingPage.jsx';
import { useToast } from '../../context/AppProviders.jsx';
import { useNotifications } from '../../hooks/useNotifications.js';
import { DueModal } from '../dues/DueModal.jsx';
import { SettleModal } from '../dues/SettleModal.jsx';
import { NotificationBell } from '../notifications/NotificationBell.jsx';
import { Icon } from '../ui/index.js';

export function AppShell({ reloadConfig }) {
  const route = useRoute();
  const { bump } = useData();
  const [navOpen, setNavOpen] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [tx, setTx] = useState(null); // null | {} | {entry}
  const [due, setDue] = useState(null); // null | { id?, preset?, settle? }
  const notifications = useNotifications();
  const toast = useToast();
  const [theme, setThemeState] = useState(document.documentElement.dataset.theme || 'light');
  const setTheme = (t) => {
    document.documentElement.dataset.theme = t;
    localStorage.setItem('grove-theme', t);
    setThemeState(t);
  };

  useEffect(() => { setNavOpen(false); window.scrollTo(0, 0); }, [route.path.join('/')]);

  useEffect(() => {
    if (!navOpen) return undefined;
    const esc = (e) => e.key === 'Escape' && setNavOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [navOpen]);

  const logout = async () => {
    await api.post('/auth/logout');
    window.dispatchEvent(new Event('grove:unauthorized'));
  };

  const actions = {
    newProject: () => setNewProject(true),
    newTransaction: (preset) => setTx({ preset }),
    editTransaction: (entry) => setTx({ entry }),
    newDue: (preset) => setDue({ preset }),
    editDue: (id) => setDue({ id }),
    // reminders have no money to confirm, so they complete in one tap
    settleDue: async (id, kind) => {
      if (kind !== 'reminder') return setDue({ id, settle: true });
      try { await api.post(`/dues/${id}/settle`, {}); toast('Done'); bump(); } catch (e) { toast(e.message, 'err'); }
    },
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
  } else if (a === 'upcoming') page = <Upcoming route={route} />;
  else if (a === 'settings') page = <Settings theme={theme} setTheme={setTheme} reloadConfig={reloadConfig} />;
  else page = <Dashboard />;

  return (
    <ActionsProvider value={actions}>
      <div className={`app ${navOpen ? 'nav-open' : ''}`}>
        <Sidebar route={route} overdue={notifications.data?.overdue ?? 0} onNewProject={() => setNewProject(true)} onNavigate={() => setNavOpen(false)} theme={theme} setTheme={setTheme} onLogout={logout} />
        {navOpen && <div className="scrim" onClick={() => setNavOpen(false)} />}
        <main className="main">
          <div className="topbar">
            <button className="icon-btn menu-btn" onClick={() => setNavOpen(true)} aria-label="Open menu" aria-expanded={navOpen}><Icon name="menu" /></button>
            <strong className="row topbar-brand" style={{ gap: 8 }}><span className="brand-mark" style={{ width: 24, height: 24 }}><Icon name="sprout" size={15} /></span> Grove</strong>
            <span className="spacer" />
            <NotificationBell feed={notifications.data} markRead={notifications.markRead} reload={notifications.reload} route={route} />
          </div>
          <div className="page">{page}</div>
        </main>
        {newProject && (
          <NewProject
            onClose={() => setNewProject(false)}
            onCreated={(p) => { setNewProject(false); bump(); navigate(`/p/${p.id}`); }}
          />
        )}
        {due && (due.settle
          ? <SettleModal key={due.id} id={due.id} onClose={() => setDue(null)} />
          : <DueModal key={due.id ?? 'new'} {...due} onClose={() => setDue(null)} />)}
        {tx && <TxModal {...tx} onClose={() => setTx(null)} onSaved={() => { setTx(null); bump(); }} />}
      </div>
    </ActionsProvider>
  );
}
