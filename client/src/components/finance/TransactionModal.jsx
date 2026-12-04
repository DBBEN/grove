import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { useConfig } from '../../context/config.js';
import { useFetch } from '../../hooks/useFetch.js';
import { money } from '../../lib/format.js';
import { AccountSelect, kindOf } from './common.jsx';
import { Field, Icon, Modal, Seg, Spinner } from '../ui/index.js';

const cents = (v) => Math.round((Number(String(v).replace(/,/g, '')) || 0) * 100);
const blankLine = () => ({ account: '', debit: '', credit: '', memo: '' });

function fromEntry(e) {
  const kind = kindOf(e);
  const base = { date: e.date, description: e.description, payee: e.payee, project_id: e.project_id ?? '', amount: String(e.amount) };
  if (e.lines.length === 2 && ['expense', 'income', 'transfer'].includes(kind)) {
    const dr = e.lines.find((l) => l.debit > 0);
    const cr = e.lines.find((l) => l.credit > 0);
    if (kind === 'expense') return { ...base, tab: 'expense', category: dr.account_id, account: cr.account_id };
    if (kind === 'income') return { ...base, tab: 'income', category: cr.account_id, account: dr.account_id };
    return { ...base, tab: 'transfer', account: cr.account_id, to_account: dr.account_id };
  }
  return {
    ...base, tab: 'journal',
    lines: e.lines.map((l) => ({ account: l.account_id, debit: l.debit ? String(l.debit) : '', credit: l.credit ? String(l.credit) : '', memo: l.memo })),
  };
}

export default function TxModal({ entry, preset, onClose, onSaved }) {
  const { currency, ai, today } = useConfig();
  const toast = useToast();
  const { data: accounts } = useFetch('/finance/accounts');
  const { data: projects } = useFetch('/projects');
  const editing = !!entry;

  const [f, setF] = useState(() =>
    entry
      ? fromEntry(entry)
      : {
          tab: preset?.type ?? 'expense', date: today, amount: '', category: '', account: '', to_account: '',
          description: '', payee: '', project_id: preset?.project_id ?? '', lines: [blankLine(), blankLine()],
        },
  );
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const [busy, setBusy] = useState(false);
  const [aiText, setAiText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const symbol = useMemo(() => new Intl.NumberFormat('en-PH', { style: 'currency', currency }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? '', [currency]);

  // default the "paid from" account to Cash on Hand for new transactions
  useEffect(() => {
    if (!accounts || editing || f.account) return;
    const cash = accounts.find((a) => a.code === '1000') ?? accounts.find((a) => a.type === 'asset');
    if (cash) set({ account: cash.id });
  }, [accounts]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!accounts) return <Modal title="Transaction" onClose={onClose}><div className="center-pad"><Spinner /></div></Modal>;

  const isSimple = f.tab !== 'journal';
  const lines = f.lines ?? [blankLine(), blankLine()];
  const dr = lines.reduce((s, l) => s + cents(l.debit), 0);
  const cr = lines.reduce((s, l) => s + cents(l.credit), 0);
  const balanced = dr === cr && dr > 0;

  const canSave = (() => {
    if (!f.date) return false;
    if (f.tab === 'journal') return balanced && lines.filter((l) => l.account).length >= 2 && lines.every((l) => !(cents(l.debit) || cents(l.credit)) || l.account);
    if (!(cents(f.amount) > 0) || !f.account) return false;
    if (f.tab === 'transfer') return !!f.to_account && String(f.to_account) !== String(f.account);
    return !!f.category;
  })();

  const payload = () => {
    const common = { date: f.date, description: f.description, payee: f.payee, project_id: f.project_id ? Number(f.project_id) : null };
    if (f.tab === 'journal') {
      return { ...common, lines: lines.filter((l) => l.account && (cents(l.debit) || cents(l.credit))).map((l) => ({ account: Number(l.account), debit: cents(l.debit) / 100 || undefined, credit: cents(l.credit) / 100 || undefined, memo: l.memo })) };
    }
    return { ...common, type: f.tab, amount: cents(f.amount) / 100, account: Number(f.account), ...(f.tab === 'transfer' ? { to_account: Number(f.to_account) } : { category: Number(f.category) }) };
  };

  const save = async () => {
    setBusy(true);
    try {
      if (editing) await api.patch(`/finance/entries/${entry.id}`, payload());
      else await api.post('/finance/entries', payload());
      toast(editing ? 'Transaction updated' : 'Transaction saved');
      onSaved();
    } catch (e) {
      toast(e.message, 'err');
      setBusy(false);
    }
  };

  const toggleVoid = async () => {
    try {
      await api.post(`/finance/entries/${entry.id}/void`, { voided: !entry.voided });
      toast(entry.voided ? 'Transaction restored' : 'Transaction voided');
      onSaved();
    } catch (e) { toast(e.message, 'err'); }
  };

  const parseWithAi = async () => {
    setAiBusy(true);
    try {
      const r = await api.post('/ai/parse-transaction', { text: aiText });
      const byCode = (c) => accounts.find((a) => a.code === String(c))?.id ?? '';
      set({
        tab: r.type, date: r.date || f.date, amount: String(r.amount ?? ''), description: r.description ?? '', payee: r.payee ?? '',
        account: byCode(r.account) || f.account, category: r.category ? byCode(r.category) : '', to_account: r.to_account ? byCode(r.to_account) : '',
      });
    } catch (e) { toast(e.message, 'err'); }
    finally { setAiBusy(false); }
  };

  const setLine = (i, p) => set({ lines: lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const fillBalance = (i) => {
    const diff = dr - cr;
    if (!diff) return;
    setLine(i, diff > 0 ? { credit: (diff / 100).toFixed(2), debit: '' } : { debit: (-diff / 100).toFixed(2), credit: '' });
  };

  const catType = f.tab === 'income' ? ['income'] : ['expense'];
  const label = { expense: ['Category', 'Paid from'], income: ['Category', 'Deposit to'], transfer: [null, 'From'] }[f.tab] ?? [];

  return (
    <Modal
      title={editing ? `Edit transaction #${entry.id}` : 'New transaction'} onClose={onClose} wide={f.tab === 'journal'}
      footer={
        <>
          {editing && <button className="btn danger" onClick={toggleVoid}><Icon name={entry.voided ? 'undo' : 'ban'} size={15} /> {entry.voided ? 'Restore' : 'Void'}</button>}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={!canSave || busy} onClick={save}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save'}</button>
        </>
      }
    >
      <div className="stack">
        {entry?.voided && <div className="notice warn"><Icon name="ban" /> This transaction is voided and excluded from balances and reports.</div>}
        <Seg value={f.tab} onChange={(tab) => set(tab === 'expense' || tab === 'income' ? { tab, category: '' } : { tab })} options={[{ id: 'expense', label: 'Expense' }, { id: 'income', label: 'Income' }, { id: 'transfer', label: 'Transfer' }, { id: 'journal', label: 'Journal' }]} />

        {ai.enabled && !editing && (
          <div className="row">
            <input className="input" placeholder="✨ Describe it: “bought ESP32 boards 1,250 gcash”" value={aiText} onChange={(e) => setAiText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && aiText.trim() && !aiBusy && parseWithAi()} />
            <button className="btn ai" onClick={parseWithAi} disabled={!aiText.trim() || aiBusy}>{aiBusy ? <Spinner /> : 'Fill'}</button>
          </div>
        )}

        {isSimple ? (
          <div className="form-grid">
            <Field label="Amount">
              <div className="row" style={{ gap: 0 }}>
                <span className="input" style={{ width: 'auto', borderRight: 0, borderRadius: '6px 0 0 6px', background: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))', display: 'inline-flex', alignItems: 'center' }}>{symbol}</span>
                <input className="input money num" style={{ borderRadius: '0 9px 9px 0', fontSize: 18, fontWeight: 650 }} inputMode="decimal" placeholder="0.00" value={f.amount} onChange={(e) => set({ amount: e.target.value })} autoFocus={!editing} />
              </div>
            </Field>
            <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
            {f.tab !== 'transfer' && (
              <Field label={label[0]}><AccountSelect accounts={accounts} types={catType} value={f.category} onChange={(v) => set({ category: v })} placeholder="Select category…" /></Field>
            )}
            <Field label={label[1]}><AccountSelect accounts={accounts} types={['asset', 'liability']} value={f.account} onChange={(v) => set({ account: v })} /></Field>
            {f.tab === 'transfer' && <Field label="To"><AccountSelect accounts={accounts} types={['asset', 'liability']} value={f.to_account} onChange={(v) => set({ to_account: v })} /></Field>}
            <Field label="Description" className="full"><input className="input" value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={300} placeholder={f.tab === 'transfer' ? 'e.g. Pay credit card' : 'What was it for?'} /></Field>
            {f.tab !== 'transfer' && <Field label={f.tab === 'income' ? 'Payer' : 'Payee'}><input className="input" value={f.payee} onChange={(e) => set({ payee: e.target.value })} maxLength={120} /></Field>}
            <Field label="Project" hint="Optional: tie this to a project's spending"><ProjectSelect projects={projects} value={f.project_id} onChange={(v) => set({ project_id: v })} /></Field>
          </div>
        ) : (
          <>
            <div className="form-grid">
              <Field label="Date"><input className="input" type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} /></Field>
              <Field label="Project"><ProjectSelect projects={projects} value={f.project_id} onChange={(v) => set({ project_id: v })} /></Field>
              <Field label="Description" className="full"><input className="input" value={f.description} onChange={(e) => set({ description: e.target.value })} maxLength={300} /></Field>
            </div>
            <div className="journal-lines">
              <div className="h">Account</div><div className="h right">Debit</div><div className="h right">Credit</div><div />
              {lines.map((l, i) => (
                <LineRow key={i} line={l} accounts={accounts} onChange={(p) => setLine(i, p)} onFill={() => fillBalance(i)} canFill={dr !== cr && !(l.debit || l.credit)}
                  onRemove={lines.length > 2 ? () => set({ lines: lines.filter((_, j) => j !== i) }) : null} />
              ))}
            </div>
            <div className="row wrap">
              <button className="btn sm" onClick={() => set({ lines: [...lines, blankLine()] })}><Icon name="plus" size={14} /> Add line</button>
              <span className="spacer" />
              <span className="num muted">Dr {money(dr / 100)} · Cr {money(cr / 100)}</span>
              <span className={`balance-pill ${balanced ? 'ok' : 'off'}`}>
                <Icon name={balanced ? 'checkCircle' : 'alert'} size={14} /> {balanced ? 'Balanced' : dr === cr ? 'Enter amounts' : `Off by ${money(Math.abs(dr - cr) / 100)}`}
              </span>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

function ProjectSelect({ projects, value, onChange }) {
  return (
    <select className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      <option value="">None</option>
      {(projects ?? []).map((p) => <option key={p.id} value={p.id}>{p.emoji} {p.name}</option>)}
    </select>
  );
}

function LineRow({ line, accounts, onChange, onRemove, onFill, canFill }) {
  return (
    <>
      <div className="stack jl-account" style={{ gap: 4 }}>
        <AccountSelect accounts={accounts} value={line.account} onChange={(v) => onChange({ account: v })} aria-label="Account" />
        <input className="input" style={{ padding: '4px 9px', fontSize: 13 }} placeholder="Memo (optional)" value={line.memo} onChange={(e) => onChange({ memo: e.target.value })} />
      </div>
      <input className="input money num" inputMode="decimal" placeholder="Debit 0.00" value={line.debit} aria-label="Debit" onChange={(e) => onChange({ debit: e.target.value, credit: e.target.value ? '' : line.credit })} />
      <input className="input money num" inputMode="decimal" placeholder="Credit 0.00" value={line.credit} aria-label="Credit" onChange={(e) => onChange({ credit: e.target.value, debit: e.target.value ? '' : line.debit })} />
      {onRemove ? <button className="icon-btn" onClick={onRemove} aria-label="Remove line"><Icon name="x" size={16} /></button>
        : canFill ? <button className="icon-btn" onClick={onFill} title="Fill the balancing amount" aria-label="Fill balance"><Icon name="check" size={16} /></button> : <div />}
    </>
  );
}
