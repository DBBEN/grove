import { useEffect } from 'react';
import { api } from '../api/client.js';
import { useData, useToast } from '../context/AppProviders.jsx';
import { useActions } from '../context/actions.js';
import { useConfig } from '../context/config.js';
import { useFetch } from '../hooks/useFetch.js';
import { KINDS } from '../lib/dues.js';
import { fmtDate, money } from '../lib/format.js';
import { navigate, setQuery } from '../lib/router.js';
import { AgendaRow } from '../components/notifications/AgendaRow.jsx';
import { Badge, Empty, Icon, Loading, Seg } from '../components/ui/index.js';

const TABS = [
  { id: 'all', label: 'All' },
  { id: 'task', label: 'Tasks' },
  { id: 'payment', label: 'Payments' },
  { id: 'collection', label: 'Collections' },
  { id: 'reminder', label: 'Reminders' },
  { id: 'history', label: 'History' },
];
const GROUPS = [
  { stage: 'overdue', label: 'Overdue' },
  { stage: 'today', label: 'Today' },
  { stage: 'soon', label: 'Coming up' },
  { stage: 'later', label: 'Later' },
];

function History() {
  const { data, error } = useFetch('/dues?status=closed');
  const { editDue } = useActions();
  const { bump } = useData();
  const toast = useToast();
  if (!data) return <Loading error={error} />;
  const reopen = async (d) => {
    try { await api.post(`/dues/${d.id}/reopen`); toast(d.status === 'done' ? 'Undone' : 'Restored'); bump(); } catch (e) { toast(e.message, 'err'); }
  };
  if (!data.length) return <div className="card"><Empty icon="clock" title="No history yet">Items you mark paid, received or done show up here.</Empty></div>;
  return (
    <div className="card agenda">
      {data.map((d) => (
        <div key={d.id} className="agenda-row">
          <button type="button" className="agenda-main" onClick={() => editDue(d.id)}>
            <span className="agenda-text">
              <span className="agenda-title">{d.title}</span>
              <span className="agenda-meta">Due {fmtDate(d.due_date)}{d.settled_on ? ` · ${KINDS[d.kind].done} ${fmtDate(d.settled_on)}` : ''}{d.entry_id ? ' · in ledger' : ''}</span>
            </span>
            {d.status === 'cancelled' && <Badge tone="void">cancelled</Badge>}
            {d.settled_amount != null && <span className="agenda-amount num">{money(d.settled_amount)}</span>}
          </button>
          <button type="button" className="btn sm agenda-act" onClick={() => reopen(d)}><Icon name="undo" size={14} /> {d.status === 'done' ? 'Undo' : 'Restore'}</button>
        </div>
      ))}
    </div>
  );
}

const sum = (items) => items.reduce((s, i) => s + Math.round((i.amount ?? 0) * 100), 0) / 100;

export default function Upcoming({ route }) {
  const { data, error } = useFetch('/agenda');
  const { newDue, editDue } = useActions();
  const { today } = useConfig();
  const tab = route.query.get('tab') || 'all';
  const linked = route.query.get('due');

  // deep link: #/upcoming?due=5 opens that item
  useEffect(() => {
    if (!linked) return;
    editDue(Number(linked));
    setQuery({ due: null });
  }, [linked]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data) return <Loading error={error} />;
  const items = data.items.filter((i) => tab === 'all' || i.type === tab);
  const month = data.items.filter((i) => i.days <= 30);
  const pay = month.filter((i) => i.type === 'payment');
  const collect = month.filter((i) => i.type === 'collection');
  const overdue = data.items.filter((i) => i.stage === 'overdue').length;
  const unpriced = (list) => { const n = list.filter((i) => i.amount == null).length; return n ? ` · ${n} without amount` : ''; };
  const open = (item) => (item.type === 'task' ? navigate(item.link) : editDue(item.id));

  return (
    <>
      <div className="page-head">
        <div className="titles"><h1>Upcoming</h1><p className="sub">Deadlines, payments, collections and reminders · {fmtDate(data.today || today)}</p></div>
        <div className="actions">
          <button className="btn" onClick={() => newDue({ kind: 'collection' })}><Icon name="downLeft" size={16} /> Add collection</button>
          <button className="btn primary" onClick={() => newDue({ kind: tab === 'reminder' ? 'reminder' : 'payment' })}><Icon name="plus" size={16} /> {tab === 'reminder' ? 'Add reminder' : 'Add payment'}</button>
        </div>
      </div>

      <div className="grid cols-3" style={{ marginBottom: 16 }}>
        <div className="card stat"><div className="label">To pay</div><div className="value">{money(sum(pay))}</div><div className="hint">Overdue + next 30 days{unpriced(pay)}</div></div>
        <div className="card stat"><div className="label">To collect</div><div className="value pos">{money(sum(collect))}</div><div className="hint">Overdue + next 30 days{unpriced(collect)}</div></div>
        <div className="card stat"><div className="label">Overdue</div><div className={`value ${overdue ? 'neg' : ''}`}>{overdue}</div><div className="hint">Tasks and scheduled items</div></div>
      </div>

      <div className="filters"><Seg value={tab} onChange={(t) => setQuery({ tab: t === 'all' ? null : t })} options={TABS} /></div>

      {tab === 'history' ? <History /> : items.length === 0 ? (
        <div className="card"><Empty icon="calendar" title="Nothing scheduled">{tab === 'task' ? 'Tasks with a due date appear here.' : 'Add a bill, money you expect, or a reminder.'}</Empty></div>
      ) : (
        <div className="card agenda">
          {GROUPS.map((g) => {
            const list = items.filter((i) => i.stage === g.stage);
            if (!list.length) return null;
            return (
              <section key={g.stage}>
                <h3 className="notif-group">{g.label} <span className="muted">{list.length}</span></h3>
                {list.map((i) => <AgendaRow key={i.key} item={i} today={data.today} onOpen={open} />)}
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
