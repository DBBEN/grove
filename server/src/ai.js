import { HttpError, bad, today } from './db.js';
import { getProject } from './projects.js';
import { listAccounts } from './finance.js';

const API_KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const CONTEXT = process.env.AI_CONTEXT || 'The user is a hardware / embedded-systems developer who also does mechanical and electronics design.';

export const aiStatus = () => ({ enabled: !!API_KEY, model: MODEL });

async function callTool({ system, prompt, tool }) {
  if (!API_KEY) {
    throw new HttpError(503, 'AI is not configured. Set ANTHROPIC_API_KEY in the Grove .env file and restart the container.');
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  let res;
  try {
    res = await fetch(`${BASE}/v1/messages`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4096,
        system,
        tools: [tool],
        tool_choice: { type: 'tool', name: tool.name },
        messages: [{ role: 'user', content: prompt }],
      }),
    });
  } catch (e) {
    throw new HttpError(502, e.name === 'AbortError' ? 'AI request timed out' : `AI request failed: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json())?.error?.message ?? ''; } catch { /* ignore */ }
    throw new HttpError(502, `AI provider returned ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  const data = await res.json();
  const block = (data.content ?? []).find((b) => b.type === 'tool_use');
  if (!block) throw new HttpError(502, 'AI returned no structured result');
  return block.input;
}

const TASK_SCHEMA = {
  type: 'object',
  properties: {
    title: { type: 'string', description: 'Short, action-oriented task title (verb first).' },
    description: { type: 'string', description: 'One to three sentences with the concrete detail needed to do the task.' },
    priority: { type: 'string', enum: ['low', 'medium', 'high', 'urgent'] },
    due_in_days: { type: 'integer', description: 'Optional suggested due date as days from today. Omit if there is no natural deadline.' },
    labels: { type: 'array', items: { type: 'string' }, description: 'Up to 3 short lowercase labels, e.g. firmware, pcb, research.' },
    checklist: { type: 'array', items: { type: 'string' }, description: 'Optional 0-6 concrete sub-steps.' },
  },
  required: ['title', 'description', 'priority'],
};

const withDates = (t) => {
  const { due_in_days, ...rest } = t;
  let due_date = null;
  if (Number.isInteger(due_in_days) && due_in_days >= 0 && due_in_days < 730) {
    const d = new Date(`${today()}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + due_in_days);
    due_date = d.toISOString().slice(0, 10);
  }
  return { ...rest, due_date, status: 'todo' };
};

const plannerSystem = () => `You are a pragmatic project planner inside a personal project-management app.
${CONTEXT}
Turn the user's goal into a project: a concise name, one fitting emoji, a 1-2 sentence description, and an ordered list of 5-12 concrete tasks that together deliver the goal. Order tasks in the sequence they would be done. Avoid vague filler tasks. Today is ${today()}.`;

export async function suggestProject(goal) {
  const g = String(goal ?? '').trim();
  if (!g) throw bad('Describe what you want to do');
  const out = await callTool({
    system: plannerSystem(),
    prompt: `Goal: ${g.slice(0, 4000)}`,
    tool: {
      name: 'propose_project',
      description: 'Propose a project with tasks.',
      input_schema: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          emoji: { type: 'string', description: 'A single emoji.' },
          description: { type: 'string' },
          tasks: { type: 'array', items: TASK_SCHEMA },
        },
        required: ['name', 'emoji', 'description', 'tasks'],
      },
    },
  });
  return { name: out.name, emoji: out.emoji, description: out.description, tasks: (out.tasks ?? []).map(withDates) };
}

export async function suggestTasks(projectId, instruction) {
  const p = getProject(projectId);
  const existing = p.tasks.map((t) => `- [${t.status}] ${t.title}`).join('\n') || '(none yet)';
  const out = await callTool({
    system: `${plannerSystem()}\nYou are extending an existing project. Never repeat existing tasks. Suggest 3-8 new tasks that fill real gaps or are the natural next steps. Today is ${today()}.`,
    prompt: `Project: ${p.name}\nDescription: ${p.description || '(none)'}\nExisting tasks:\n${existing}\n\n${
      instruction ? `What the user wants now: ${String(instruction).slice(0, 2000)}` : 'Suggest the most useful next tasks.'
    }`,
    tool: {
      name: 'propose_tasks',
      description: 'Propose additional tasks for the project.',
      input_schema: { type: 'object', properties: { tasks: { type: 'array', items: TASK_SCHEMA } }, required: ['tasks'] },
    },
  });
  return { tasks: (out.tasks ?? []).map(withDates) };
}

export async function parseTransaction(text) {
  const t = String(text ?? '').trim();
  if (!t) throw bad('Describe the transaction');
  const accounts = listAccounts();
  const list = accounts.map((a) => `${a.code} ${a.name} (${a.type})`).join('\n');
  const out = await callTool({
    system: `You convert a short natural-language note into a bookkeeping transaction for a personal double-entry ledger. Currency is PHP unless stated. Today is ${today()}.
Use ONLY these accounts (by code):
${list}
Rules: 'expense' = money spent (category is an expense account; account is where the money came from: cash, bank, e-wallet or credit card). 'income' = money received (category is an income account; account is where it was deposited). 'transfer' = moving money between asset/liability accounts. If the payment method is not stated, use 1000 (Cash on Hand).`,
    prompt: t.slice(0, 1000),
    tool: {
      name: 'propose_transaction',
      description: 'Propose a transaction.',
      input_schema: {
        type: 'object',
        properties: {
          type: { type: 'string', enum: ['expense', 'income', 'transfer'] },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          amount: { type: 'number', description: 'Positive amount in major units.' },
          category: { type: 'string', description: 'Account code for the expense/income category (omit for transfer).' },
          account: { type: 'string', description: 'Account code the money moved from (expense/transfer) or into (income).' },
          to_account: { type: 'string', description: 'Destination account code (transfer only).' },
          description: { type: 'string' },
          payee: { type: 'string' },
        },
        required: ['type', 'amount', 'account', 'description'],
      },
    },
  });
  return { date: today(), ...out };
}
