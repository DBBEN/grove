import { useState } from 'react';
import { useActions } from '../context/actions.js';
import { useFetch } from '../hooks/useFetch.js';
import { dueInfo, money } from '../lib/format.js';
import { navigate } from '../lib/router.js';
import { HBars } from '../components/charts/HBars.jsx';
import { TrendChart } from '../components/charts/TrendChart.jsx';
import { RecentList } from '../components/finance/RecentList.jsx';
import { Empty, Icon, Loading, PriorityBadge, Progress } from '../components/ui/index.js';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

export default function Dashboard() {
  const { data, error } = useFetch('/overview');
  const { newProject, newTransaction } = useActions();
  const [showArchived, setShowArchived] = useState(false);
  const { data: archived } = useFetch(showArchived ? '/projects?status=archived' : null);
  if (!data) return <Loading error={error} />;
  const { tasks, projects, finance, trend, today } = data;
  const fmtToday = new Date(`${today}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric' });

  return (
    <>
      <div className="page-head">
        <div className="titles">
          <h1>{greeting()}, Dave</h1>
          <p className="sub">{fmtToday}</p>
        </div>
        <div className="actions">
          <button className="btn" onClick={() => newTransaction()}><Icon name="wallet" size={16} /> Add transaction</button>
          <button className="btn primary" onClick={newProject}><Icon name="plus" size={16} /> New project</button>
        </div>
      </div>

      <div className="grid cols-4">
        <div className="card stat"><div className="label"><span className="ico indigo"><Icon name="board" size={16} /></span> Open tasks</div><div className="value">{tasks.open}</div><div className="hint">{tasks.in_progress} in progress</div></div>
        <div className="card stat"><div className="label"><span className={`ico ${tasks.overdue ? 'red' : 'green'}`}><Icon name={tasks.overdue ? 'alert' : 'checkCircle'} size={16} /></span> Overdue</div><div className="value" style={tasks.overdue ? { color: 'hsl(var(--destructive))' } : undefined}>{tasks.overdue}</div><div className="hint">{tasks.done_week} completed this week</div></div>
        <div className="card stat"><div className="label"><span className="ico green"><Icon name="wallet" size={16} /></span> Net worth</div><div className="value">{money(finance.net_worth)}</div><div className="hint">Assets {money(finance.total_assets, { compact: true })} · Liabilities {money(finance.total_liabilities, { compact: true })}</div></div>
        <div className="card stat"><div className="label"><span className={`ico ${finance.net >= 0 ? 'blue' : 'red'}`}><Icon name="chart" size={16} /></span> This month</div><div className={`value ${finance.net >= 0 ? '' : 'neg'}`}>{money(finance.net, { sign: true })}</div><div className="hint">In {money(finance.income, { compact: true })} · Out {money(finance.expenses, { compact: true })}</div></div>
      </div>

      <div className="grid main-side mt">
        <div className="stack" style={{ gap: 16 }}>
          <div className="card">
            <div className="card-head"><h3>Due soon</h3><span className="muted">next 7 days & overdue</span></div>
            <div className="card-body">
              {tasks.upcoming.length === 0 && <Empty icon="checkCircle" title="Nothing due">You're clear for the next week.</Empty>}
              {tasks.upcoming.map((t) => {
                const due = dueInfo(t.due_date, today);
                return (
                  <div key={t.id} className="list-row link due-row" onClick={() => { navigate(`/p/${t.project_id}?task=${t.id}`); }}>
                    <span style={{ fontSize: 18 }}>{t.project_emoji}</span>
                    <div className="grow"><div className="t">{t.title}</div><div className="muted" style={{ fontSize: 12.5 }}>{t.project_name}</div></div>
                    <PriorityBadge p={t.priority} />
                    <span className={`chip ${due.tone === 'muted' ? '' : due.tone}`}><Icon name="calendar" size={12} /> {due.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <div className="row" style={{ marginBottom: 10 }}>
              <h2>Projects</h2><span className="spacer" />
              <button className="btn ghost sm" onClick={() => setShowArchived((v) => !v)}>{showArchived ? 'Hide' : 'Show'} archived</button>
            </div>
            {projects.length === 0 && <div className="card"><Empty icon="folder" title="No projects yet">Create one by hand or describe a goal and let AI plan it.</Empty></div>}
            <div className="grid cols-2">
              {[...projects, ...(showArchived ? archived ?? [] : [])].map((p) => {
                const pct = p.task_count ? Math.round((p.done_count / p.task_count) * 100) : 0;
                return (
                  <a key={p.id} href={`#/p/${p.id}`} className="card proj-card" style={p.status === 'archived' ? { opacity: 0.6 } : undefined}>
                    <div className="top">
                      <div className="proj-emoji" style={{ background: `${p.color}22`, width: 40, height: 40, fontSize: 21 }}>{p.emoji}</div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="name">{p.name}</div>
                        <div className="muted" style={{ fontSize: 12.5 }}>{p.task_count - p.done_count} open · {p.done_count} done{p.status !== 'active' ? ` · ${p.status}` : ''}</div>
                      </div>
                      {p.overdue_count > 0 && <span className="chip danger">{p.overdue_count} overdue</span>}
                    </div>
                    <Progress value={pct} tone={pct === 100 ? 'green' : ''} />
                  </a>
                );
              })}
            </div>
          </div>
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <div className="card">
            <div className="card-head"><h3>Income vs expenses</h3>
              <div className="legend"><span><i style={{ background: 'hsl(var(--green))' }} />In</span><span><i style={{ background: 'hsl(var(--foreground))' }} />Out</span></div>
            </div>
            <div className="card-body"><TrendChart data={trend} /></div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Top spending this month</h3><a href="#/finance/reports">Reports</a></div>
            <div className="card-body">
              {finance.top_spending.length ? <HBars rows={finance.top_spending} /> : <Empty icon="wallet" title="No spending yet" />}
            </div>
          </div>
          <div className="card">
            <div className="card-head"><h3>Recent transactions</h3><a href="#/finance/transactions">All</a></div>
            <div className="card-body"><RecentList entries={finance.recent.slice(0, 5)} /></div>
          </div>
        </div>
      </div>
    </>
  );
}
