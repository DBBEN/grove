import { useState } from 'react';
import { api } from '../api/client.js';
import { Icon } from '../components/ui/index.js';

export default function Login({ onSuccess }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api.post('/auth/login', { password: pw });
      onSuccess();
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <div className="card login-card">
        <div className="brand-mark"><Icon name="sprout" size={24} /></div>
        <h1>Grove</h1>
        <p className="muted" style={{ marginTop: 4 }}>Projects & personal finance</p>
        <form onSubmit={submit}>
          <label className="field">
            <span className="field-label">Password</span>
            <input className="input" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
          </label>
          {err && <div className="notice danger">{err}</div>}
          <button className="btn primary" disabled={busy || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </div>
    </div>
  );
}
