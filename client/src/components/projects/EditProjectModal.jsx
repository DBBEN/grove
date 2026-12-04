import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { PROJECT_COLORS } from '../../lib/constants.js';
import { EmojiPicker, Field, Modal } from '../ui/index.js';

export function EditProjectModal({ project, onClose, onSaved }) {
  const toast = useToast();
  const [f, setF] = useState({ name: project.name, emoji: project.emoji, color: project.color, description: project.description, status: project.status });
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const save = async () => {
    try { await api.patch(`/projects/${project.id}`, f); onSaved(); } catch (e) { toast(e.message, 'err'); }
  };
  return (
    <Modal title="Edit project" onClose={onClose} footer={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" onClick={save} disabled={!f.name.trim()}>Save</button></>}>
      <div className="form-grid">
        <Field label="Name" className="full">
          <div className="row">
            <EmojiPicker value={f.emoji} onChange={(emoji) => set({ emoji })} label="Project icon" />
            <input className="input" value={f.name} onChange={(e) => set({ name: e.target.value })} maxLength={120} />
          </div>
        </Field>
        <Field label="Description" className="full"><textarea className="textarea" value={f.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="Status">
          <select className="select" value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="active">Active</option><option value="paused">Paused</option><option value="completed">Completed</option><option value="archived">Archived</option>
          </select>
        </Field>
        <Field label="Color">
          <div className="swatches">{PROJECT_COLORS.map((c) => <button key={c} type="button" className={`swatch ${f.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ color: c })} aria-label={c} />)}</div>
        </Field>
      </div>
    </Modal>
  );
}
