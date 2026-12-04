import { api } from '../../api/client.js';
import { useData, useToast } from '../../context/AppProviders.jsx';

const WINDOWS = [0, 1, 3, 7, 14, 30];

export function NotificationSettings({ value }) {
  const { bump } = useData();
  const toast = useToast();
  const save = async (patch) => {
    try { await api.put('/settings', { notifications: patch }); toast('Settings saved'); bump(); } catch (e) { toast(e.message, 'err'); }
  };
  const options = WINDOWS.includes(value.days) ? WINDOWS : [...WINDOWS, value.days].sort((a, b) => a - b);
  return (
    <div className="card">
      <div className="card-head col"><h3 style={{ fontSize: 16 }}>Notifications</h3><p className="card-desc">What the bell shows. Overdue and due-today items always appear.</p></div>
      <div className="card-body">
        <div className="setting-row">
          <div className="lbl">Look ahead<small>Items can override this individually</small></div>
          <select className="select" value={value.days} onChange={(e) => save({ days: Number(e.target.value) })} aria-label="Look ahead">
            {options.map((d) => <option key={d} value={d}>{d === 0 ? 'Only today and overdue' : `${d} day${d === 1 ? '' : 's'} ahead`}</option>)}
          </select>
        </div>
        <div className="setting-row">
          <div className="lbl">Budget alerts<small>At 80% of a monthly budget, and when over</small></div>
          <label className="row" style={{ gap: 8 }}><input type="checkbox" checked={value.budgets} onChange={(e) => save({ budgets: e.target.checked })} /> Show budget alerts</label>
        </div>
      </div>
    </div>
  );
}
