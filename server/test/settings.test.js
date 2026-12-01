import { test } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-test-'));
delete process.env.ANTHROPIC_API_KEY;
delete process.env.ANTHROPIC_MODEL;
const S = await import('../src/settings.js');
const AI = await import('../src/ai.js');

test('defaults: Claude Sonnet 5.5 at medium effort, AI disabled without a key', () => {
  const s = S.publicSettings();
  assert.equal(s.ai.model, 'claude-sonnet-5-5');
  assert.equal(s.ai.effort, 'medium');
  assert.equal(s.ai.provider, 'claude-code');
  assert.equal(s.ai.key_set, false);
  assert.equal(AI.aiStatus().enabled, false);
});

test('rejects subscription OAuth tokens and malformed keys', () => {
  assert.throws(() => S.updateSettings({ ai: { api_key: 'sk-ant-oat01-' + 'x'.repeat(40) } }), /subscription/i);
  assert.throws(() => S.updateSettings({ ai: { api_key: 'not-a-key' } }), /API key/);
  assert.throws(() => S.updateSettings({ ai: { effort: 'extreme' } }), /Effort/);
  assert.equal(S.publicSettings().ai.key_set, false);
});

test('saving a key never echoes it back, and can be cleared', () => {
  const key = 'sk-ant-api03-' + 'a'.repeat(30) + 'WXYZ';
  const out = S.updateSettings({ ai: { api_key: key } });
  assert.equal(out.ai.key_set, true);
  assert.equal(out.ai.key_hint, '…WXYZ');
  assert.ok(!JSON.stringify(out).includes(key));
  assert.equal(S.updateSettings({ ai: { clear_key: true } }).ai.key_set, false);
});

test('AI request uses configured model + effort and non-forced tool_choice', async () => {
  S.updateSettings({ ai: { provider: 'api', api_key: 'sk-ant-api03-' + 'b'.repeat(30), model: 'claude-opus-5-5', effort: 'low' } });
  const calls = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), headers: init.headers });
    return new Response(
      JSON.stringify({ model: 'claude-opus-5-5', content: [{ type: 'tool_use', name: 'propose_project', input: { name: 'X', emoji: '🔧', description: 'd', tasks: [] } }] }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    );
  };
  try {
    const r = await AI.suggestProject('build a thing');
    assert.equal(r.name, 'X');
  } finally {
    globalThis.fetch = realFetch;
  }
  const { body, headers } = calls[0];
  assert.equal(body.model, 'claude-opus-5-5');
  assert.deepEqual(body.output_config, { effort: 'low' });
  assert.deepEqual(body.tool_choice, { type: 'auto' });
  assert.ok(headers['x-api-key'].startsWith('sk-ant-api03-'));
});

test('retries without effort if the model rejects it', async () => {
  S.updateSettings({ ai: { provider: 'api', model: 'some-custom-model', effort: 'medium' } });
  let n = 0;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (_u, init) => {
    n++;
    const body = JSON.parse(init.body);
    if (body.output_config) return new Response(JSON.stringify({ error: { message: 'effort is not supported for this model' } }), { status: 400 });
    return new Response(JSON.stringify({ model: 'some-custom-model', content: [{ type: 'text', text: 'ok' }] }), { status: 200 });
  };
  try {
    const r = await AI.testConnection();
    assert.equal(r.ok, true);
    assert.equal(n, 2);
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ---- Claude subscription provider (claude -p with a setup-token) ---------------------------------
const fake = (body) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fake-claude-'));
  const bin = path.join(dir, 'claude');
  fs.writeFileSync(bin, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  return { bin, dir };
};
const TOKEN = 'sk-ant-oat01-' + 'c'.repeat(40) + 'QRST';

test('token validation is strict and never echoed', () => {
  assert.throws(() => S.updateSettings({ ai: { oauth_token: 'sk-ant-api03-' + 'a'.repeat(30) } }), /API key/);
  assert.throws(() => S.updateSettings({ ai: { oauth_token: 'garbage' } }), /setup-token/);
  assert.throws(() => S.updateSettings({ ai: { provider: 'openai' } }), /provider/);
  assert.throws(() => S.updateSettings({ ai: { api_key: TOKEN } }), /Subscription token field/);
  const out = S.updateSettings({ ai: { provider: 'claude-code', model: 'claude-sonnet-5-5', effort: 'medium', oauth_token: TOKEN } });
  assert.equal(out.ai.token_set, true);
  assert.equal(out.ai.token_hint, '…QRST');
  assert.ok(!JSON.stringify(out).includes(TOKEN));
  assert.equal(AI.aiStatus().enabled, true);
});

test('claude -p is invoked with model, effort, no tools, token via env and prompt via stdin', async () => {
  const log = path.join(os.tmpdir(), `claude-log-${process.pid}`);
  const { bin } = fake(`cat > "${log}.stdin"; printf '%s\\n' "$@" > "${log}.args"; env > "${log}.env"
echo '{"is_error":false,"structured_output":{"name":"P","emoji":"🛠️","description":"d","tasks":[]},"modelUsage":{"claude-sonnet-5-5":{}},"total_cost_usd":0.01}'`);
  process.env.CLAUDE_BIN = bin;
  process.env.ANTHROPIC_API_KEY = 'sk-ant-api03-must-not-leak-' + 'z'.repeat(20);
  try {
    const r = await AI.suggestProject('build a weather station');
    assert.equal(r.name, 'P');
  } finally {
    delete process.env.CLAUDE_BIN;
    delete process.env.ANTHROPIC_API_KEY;
  }
  const args = fs.readFileSync(`${log}.args`, 'utf8').split('\n');
  const at = (flag) => args[args.indexOf(flag) + 1];
  assert.ok(args.includes('-p'));
  assert.equal(at('--model'), 'claude-sonnet-5-5');
  assert.equal(at('--effort'), 'medium');
  assert.equal(at('--tools'), '');
  assert.equal(at('--output-format'), 'json');
  assert.equal(JSON.parse(at('--json-schema')).type, 'object');
  assert.ok(!args.join(' ').includes(TOKEN), 'token must not be in argv');
  const env = fs.readFileSync(`${log}.env`, 'utf8');
  assert.ok(env.includes(`CLAUDE_CODE_OAUTH_TOKEN=${TOKEN}`));
  assert.ok(!env.includes('ANTHROPIC_API_KEY'), 'API key must not leak into the subscription run');
  assert.match(fs.readFileSync(`${log}.stdin`, 'utf8'), /build a weather station/);
});

test('claude errors are mapped to actionable messages', async () => {
  const { bin } = fake(`cat >/dev/null; echo '{"is_error":true,"result":"Invalid authentication credentials · Please run /login"}'`);
  process.env.CLAUDE_BIN = bin;
  try {
    await assert.rejects(() => AI.testConnection(), /setup-token/);
  } finally { delete process.env.CLAUDE_BIN; }
  process.env.CLAUDE_BIN = '/nonexistent/claude';
  try {
    await assert.rejects(() => AI.testConnection(), /not installed/);
  } finally { delete process.env.CLAUDE_BIN; }
});

test('test connection works through the claude provider', async () => {
  const { bin } = fake(`cat >/dev/null; echo '{"is_error":false,"structured_output":{"ok":true},"modelUsage":{"claude-sonnet-5-5":{}}}'`);
  process.env.CLAUDE_BIN = bin;
  try {
    const r = await AI.testConnection();
    assert.equal(r.ok, true);
    assert.equal(r.provider, 'claude-code');
  } finally { delete process.env.CLAUDE_BIN; }
});

test('a rejected save changes nothing (atomic)', () => {
  S.updateSettings({ ai: { model: 'claude-sonnet-5-5', effort: 'medium' } });
  assert.throws(() => S.updateSettings({ ai: { model: 'claude-haiku-5-5', effort: 'high', oauth_token: 'garbage' } }), /setup-token/);
  const ai = S.publicSettings().ai;
  assert.equal(ai.model, 'claude-sonnet-5-5');
  assert.equal(ai.effort, 'medium');
});

test('local (NPU) provider: needs no credential, keeps its own model, parses JSON from the model', async () => {
  const claudeModel = S.publicSettings().ai.model_claude;
  const out = S.updateSettings({ ai: { provider: 'rkllama', model: 'qwen3.5-npu:2b' } });
  assert.equal(out.ai.provider, 'rkllama');
  assert.equal(out.ai.model, 'qwen3.5-npu:2b');
  assert.equal(out.ai.model_claude, claudeModel); // Claude choice untouched
  assert.equal(AI.aiStatus().enabled, true);
  assert.equal(AI.aiStatus().effort, null);

  const calls = [];
  const replies = ['sure! ```json\n{"type":"expense"}\n```', '<think>hmm</think>```json\n{"type":"expense","amount":250,"account":"1000","description":"lunch"}\n```'];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body) });
    return new Response(JSON.stringify({ model: 'qwen3.5-npu:2b', choices: [{ message: { content: replies[calls.length - 1] } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try {
    const r = await AI.parseTransaction('lunch 250 cash');
    assert.equal(r.amount, 250); // 1st reply lacked required fields, so it retried
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.equal(calls.length, 2);
  assert.ok(calls[0].url.endsWith('/v1/chat/completions'));
  assert.equal(calls[0].body.model, 'qwen3.5-npu:2b');
  assert.match(calls[0].body.messages[0].content, /ONLY a single JSON object/);

  // switching back restores the Claude model, not the local one
  assert.equal(S.updateSettings({ ai: { provider: 'api' } }).ai.model, claudeModel);
});

test('local provider reports an unreachable server clearly', async () => {
  S.updateSettings({ ai: { provider: 'rkllama' } });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('getaddrinfo ENOTFOUND rkllama'); };
  try {
    await assert.rejects(() => AI.testConnection(), /Cannot reach the local model/);
  } finally {
    globalThis.fetch = realFetch;
  }
});
