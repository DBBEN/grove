import { useState } from 'react';
import { api } from '../../api/client.js';
import { useToast } from '../../context/AppProviders.jsx';
import { useConfig } from '../../context/config.js';
import { AiUnavailable, DraftTasks, fromDraft, toDraft } from './AiDraft.jsx';
import { Field, Icon, Modal, Spinner } from '../ui/index.js';

export function SuggestTasksModal({ project, onClose, onAdded }) {
  const { ai } = useConfig();
  const toast = useToast();
  const [instruction, setInstruction] = useState('');
  const [tasks, setTasks] = useState(null);
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

  const go = async () => {
    setBusy(true);
    try { setTasks(toDraft((await api.post(`/projects/${project.id}/ai/suggest-tasks`, { instruction })).tasks)); }
    catch (e) { toast(e.message, 'err'); }
    finally { setBusy(false); }
  };
  const add = async () => {
    setAdding(true);
    const picked = fromDraft(tasks);
    try {
      for (const t of picked) await api.post(`/projects/${project.id}/tasks`, t);
      toast(`Added ${picked.length} tasks`);
      onAdded();
    } catch (e) { toast(e.message, 'err'); setAdding(false); }
  };
  const n = tasks ? tasks.filter((t) => t.selected).length : 0;
  return (
    <Modal
      title={`Suggest tasks for ${project.name}`} wide onClose={onClose}
      footer={tasks && <><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!n || adding} onClick={add}>Add {n} task{n === 1 ? '' : 's'}</button></>}
    >
      <div className="stack">
        {!ai.enabled && <AiUnavailable />}
        {ai.enabled && (
          <>
            <Field label="Anything specific? (optional)" hint="Leave empty for general next steps based on the current tasks.">
              <input className="input" value={instruction} onChange={(e) => setInstruction(e.target.value)} placeholder="e.g. what do I need for manufacturing and testing?" onKeyDown={(e) => e.key === 'Enter' && !busy && go()} />
            </Field>
            <div><button className="btn ai" onClick={go} disabled={busy}>{busy ? <Spinner /> : <Icon name="sparkles" size={16} />} {tasks ? 'Regenerate' : 'Suggest tasks'}</button></div>
          </>
        )}
        {tasks && <DraftTasks tasks={tasks} setTasks={setTasks} />}
      </div>
    </Modal>
  );
}
