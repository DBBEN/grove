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
  S.updateSettings({ ai: { api_key: 'sk-ant-api03-' + 'b'.repeat(30), model: 'claude-opus-5-5', effort: 'low' } });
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
  S.updateSettings({ ai: { model: 'some-custom-model', effort: 'medium' } });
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
