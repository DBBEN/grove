import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { useConfig } from '../../context/config.js';
import { PROJECT_COLORS } from '../../lib/constants.js';
import { AiUnavailable, DraftTasks, fromDraft, toDraft } from './AiDraft.jsx';
import { EmojiPicker, Field, Icon, Modal, Seg, Spinner } from '../ui/index.js';

export default function NewProject({ onClose, onCreated }) {
  const { ai } = useConfig();
  const toast = useToast();
  const [mode, setMode] = useState(ai.enabled ? 'ai' : 'blank');
  const [goal, setGoal] = useState('');
  const [thinking, setThinking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ name: '', emoji: '📁', color: PROJECT_COLORS[0], description: '' });
  const [tasks, setTasks] = useState(null); // AI draft
  const set = (p) => setForm((f) => ({ ...f, ...p }));

  const suggest = async () => {
    setThinking(true);
    try {
      const r = await api.post('/ai/suggest-project', { goal });
      set({ name: r.name, emoji: r.emoji || '📁', description: r.description });
      setTasks(toDraft(r.tasks));
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      setThinking(false);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      const body = { ...form, tasks: mode === 'ai' && tasks ? fromDraft(tasks) : [] };
      const p = await api.post('/projects', body);
      toast(`Created “${p.name}”${body.tasks.length ? ` with ${body.tasks.length} tasks` : ''}`);
      onCreated(p);
    } catch (e) {
      toast(e.message, 'err');
      setBusy(false);
    }
  };

  const showForm = mode === 'blank' || tasks;
  const picked = tasks ? tasks.filter((t) => t.selected).length : 0;

  return (
    <Modal
      title="New project"
      onClose={onClose}
      wide={mode === 'ai' && !!tasks}
      footer={
        <>
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn primary" disabled={busy || !showForm || !form.name.trim()} onClick={create}>
            {busy ? 'Creating…' : mode === 'ai' ? `Create project${picked ? ` + ${picked} tasks` : ''}` : 'Create project'}
          </button>
        </>
      }
    >
      <div className="stack">
        <Seg value={mode} onChange={setMode} options={[{ id: 'ai', label: 'Plan with AI', icon: 'sparkles' }, { id: 'blank', label: 'Blank project', icon: 'folder' }]} />

        {mode === 'ai' && !ai.enabled && <AiUnavailable />}
        {mode === 'ai' && ai.enabled && (
          <>
            <Field label="What do you want to do?" hint="e.g. “Build an ESP32 weather station with a custom PCB and a 3D-printed enclosure”">
              <textarea className="textarea" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="Describe the goal in a sentence or two…" disabled={thinking} />
            </Field>
            <div className="row">
              <button className="btn ai" onClick={suggest} disabled={thinking || goal.trim().length < 3}>
                {thinking ? <Spinner /> : <Icon name="sparkles" size={16} />} {tasks ? 'Regenerate' : 'Suggest project & tasks'}
              </button>
              {thinking && <span className="muted">Planning…</span>}
            </div>
          </>
        )}

        {showForm && (
          <>
            <div className="form-grid">
              <Field label="Name" className="full">
                <div className="row">
                  <EmojiPicker value={form.emoji} onChange={(emoji) => set({ emoji })} label="Project icon" />
                  <input className="input" value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="Project name" maxLength={120} />
                </div>
              </Field>
              <Field label="Description" className="full">
                <textarea className="textarea" style={{ minHeight: 64 }} value={form.description} onChange={(e) => set({ description: e.target.value })} />
              </Field>
              <Field label="Color" className="full">
                <div className="swatches">
                  {PROJECT_COLORS.map((c) => (
                    <button key={c} type="button" className={`swatch ${form.color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => set({ color: c })} aria-label={`Color ${c}`} />
                  ))}
                </div>
              </Field>
            </div>
            {mode === 'ai' && tasks && (
              <div>
                <div className="section-title">Suggested tasks · {picked} of {tasks.length} selected</div>
                <DraftTasks tasks={tasks} setTasks={setTasks} />
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
