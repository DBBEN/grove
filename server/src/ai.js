import { HttpError, bad, today } from './db.js';
import { getProject } from './projects.js';
import { listAccounts } from './finance.js';

import { aiConfig, hasCredential } from './settings.js';
import { runClaude } from './claude.js';

// Anthropic API version header (matches the current docs for output_config.effort).
const ANTHROPIC_VERSION = '2026-10-21';

export const aiStatus = () => {
  const c = aiConfig();
  return { enabled: hasCredential(c), provider: c.provider, model: c.model, effort: c.provider === 'rkllama' ? null : c.effort };
};

async function post(cfg, body) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 90_000);
  try {
    return await fetch(`${cfg.base}/v1/messages`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json', 'x-api-key': cfg.apiKey, 'anthropic-version': ANTHROPIC_VERSION },
      body: JSON.stringify(body),
    });
  } catch (e) {
    throw new HttpError(502, e.name === 'AbortError' ? 'AI request timed out' : `AI request failed: ${e.message}`);
  } finally {
    clearTimeout(timer);
  }
}

/** POST /v1/messages with the configured model + effort. Retries once without `effort` if the model rejects it. */
async function messages(cfg, body) {
  const withEffort = { ...body, output_config: { effort: cfg.effort } };
  let res = await post(cfg, withEffort);
  if (res.status === 400) {
    const err = await res.clone().json().catch(() => null);
    if (/effort/i.test(err?.error?.message ?? '')) res = await post(cfg, body);
  }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json())?.error?.message ?? ''; } catch { /* ignore */ }
    throw new HttpError(502, `AI provider returned ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return res.json();
}

const needKey = (cfg) => {
  if (!hasCredential(cfg)) {
    throw new HttpError(503, `AI is not configured. Add your ${cfg.provider === 'claude-code' ? 'Claude setup-token' : 'Anthropic API key'} in Settings → AI assistant.`);
  }
};

// ---- Local provider: RKLLama (OpenAI-compatible) on the NPU -------------------------------------
// The NPU runs one request at a time, so local calls are queued. A 2B model is slow (~9 tok/s), hence the long timeout.
let localQueue = Promise.resolve();
const LOCAL_TIMEOUT_MS = 300_000;

function extractJson(text) {
  const t = String(text ?? '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/gi, '').trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}

async function localChat(cfg, { system, prompt }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LOCAL_TIMEOUT_MS);
  try {
    const res = await fetch(`${cfg.localBase}/v1/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: cfg.model, stream: false, temperature: 0.2, max_tokens: 2048,
        messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }],
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new HttpError(502, `Local model returned ${res.status}${data?.error ? `: ${String(data.error?.message ?? data.error).slice(0, 200)}` : ''}`);
    return { text: data?.choices?.[0]?.message?.content ?? '', model: data?.model };
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(502, e.name === 'AbortError'
      ? 'Local model timed out (the NPU is slow; try a shorter request)'
      : `Cannot reach the local model at ${cfg.localBase}: ${e.message}. Is the rkllama container running and on the llm-net network?`);
  } finally {
    clearTimeout(timer);
  }
}

/** Ask the local model for one JSON object matching `schema`; retries once if the reply is not valid JSON. */
export function runLocal(cfg, { system, prompt, schema }) {
  const job = async () => {
    const sys = `${system}\n\nReply with ONLY a single JSON object that matches this JSON schema. No explanation, no markdown, no code fences.\nSchema: ${JSON.stringify(schema)}`;
    let model;
    for (let attempt = 0; attempt < 2; attempt++) {
      const r = await localChat(cfg, { system: sys, prompt });
      model = r.model ?? model;
      const obj = extractJson(r.text);
      const missing = (schema.required ?? []).filter((k) => obj?.[k] === undefined);
      if (obj && !missing.length) return { data: obj, model };
    }
    throw new HttpError(502, 'The local model did not return a usable answer. Try rephrasing, or switch to a Claude provider for complex requests.');
  };
  const run = localQueue.then(job, job);
  localQueue = run.catch(() => {});
  return run;
}

/** Cheap connectivity check used by Settings → "Test connection". */
export async function testConnection() {
  const cfg = aiConfig();
  needKey(cfg);
  const t0 = Date.now();
  if (cfg.provider === 'rkllama') {
    const r = await runLocal(cfg, {
      system: 'You are a connectivity check.', prompt: 'Set ok to true.',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    });
    return { ok: true, provider: 'rkllama', model: r.model ?? cfg.model, effort: null, ms: Date.now() - t0, reply: JSON.stringify(r.data).slice(0, 40) };
  }
  if (cfg.provider === 'claude-code') {
    const r = await runClaude({
      token: cfg.oauthToken, model: cfg.model, effort: cfg.effort, system: 'You are a connectivity check.', prompt: 'Set ok to true.',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'] },
    });
    return { ok: true, provider: 'claude-code', model: r.model ?? cfg.model, effort: cfg.effort, ms: Date.now() - t0, reply: JSON.stringify(r.data).slice(0, 40) };
  }
  const data = await messages(cfg, { model: cfg.model, max_tokens: 32, messages: [{ role: 'user', content: 'Reply with the single word: ok' }] });
  const text = (data.content ?? []).find((b) => b.type === 'text')?.text?.trim() ?? '';
  return { ok: true, provider: 'api', model: data.model ?? cfg.model, effort: cfg.effort, ms: Date.now() - t0, reply: text.slice(0, 40) };
}

// Sonnet 5.5 / Opus 5.5 reject forced tool use (400), so we use tool_choice "auto" and instruct the model to call the tool.
async function callTool({ system, prompt, tool }) {
  const cfg = aiConfig();
  needKey(cfg);
  if (cfg.provider === 'rkllama') return (await runLocal(cfg, { system, prompt, schema: tool.input_schema })).data;
  if (cfg.provider === 'claude-code') {
    return (await runClaude({ token: cfg.oauthToken, model: cfg.model, effort: cfg.effort, system, prompt, schema: tool.input_schema })).data;
  }
  const body = {
    model: cfg.model,
    max_tokens: 8192,
    system: `${system}\n\nReturn your answer by calling the \`${tool.name}\` tool exactly once. Do not reply with plain text.`,
    tools: [tool],
    tool_choice: { type: 'auto' },
    messages: [{ role: 'user', content: prompt }],
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    const data = await messages(cfg, body);
    const block = (data.content ?? []).find((b) => b.type === 'tool_use' && b.name === tool.name);
    if (block) return block.input;
    if (data.stop_reason === 'max_tokens') throw new HttpError(502, 'AI response was cut off; try a shorter request');
  }
  throw new HttpError(502, 'AI returned no structured result');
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
  return { ...rest, due_date };
};

const plannerSystem = () => `You are a pragmatic project planner inside a personal project-management app.
${aiConfig().context}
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
  const existing = p.tasks.map((t) => `- [${t.status_name ?? t.status}] ${t.title}`).join('\n') || '(none yet)';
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
