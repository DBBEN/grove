import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { useConfig } from '../../context/config.js';
import { Field, Modal } from '../ui/index.js';

export function OpeningModal({ account, onClose, onSaved }) {
  const { today } = useConfig();
  const toast = useToast();
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today);
  const save = async () => {
    try {
      await api.post('/finance/entries', { type: 'opening', account: account.id, amount: Number(amount), date, description: `Opening balance: ${account.name}` });
      onSaved();
    } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <Modal title={`Opening balance · ${account.name}`} onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!(Number(amount) > 0)} onClick={save}>Post</button></>}>
      <p className="muted" style={{ marginBottom: 14 }}>
        Posts a balanced entry against “Opening Balances” equity, so the balance sheet stays in balance.
        {account.type === 'liability' ? ' Enter the amount you currently owe.' : ' Enter what this account holds right now.'}
      </p>
      <div className="form-grid">
        <Field label="Amount"><input className="input money num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus placeholder="0.00" /></Field>
        <Field label="As of"><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
    </Modal>
  );
}
