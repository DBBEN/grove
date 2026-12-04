import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HttpError } from '../utils/errors.js';

// Runs Claude Code headless (`claude -p`) so Grove can use a Claude subscription via a `claude setup-token`
// OAuth token instead of an API key. The prompt goes over stdin and the token over env, never argv.
const WORK = path.join(os.tmpdir(), 'grove-claude');
const TIMEOUT_MS = 150_000;
const MAX_OUT = 4 * 1024 * 1024;
const MAX_PARALLEL = 2;
let running = 0;
const waiters = [];

const acquire = () => (running < MAX_PARALLEL ? (running++, Promise.resolve()) : new Promise((r) => waiters.push(r)));
const release = () => { const next = waiters.shift(); if (next) next(); else running--; };

export function claudeArgs({ model, effort, system, schema }) {
  return [
    '-p', '--output-format', 'json',
    '--json-schema', JSON.stringify(schema),
    '--tools', '',                  // no file/shell/web tools: pure text-in, JSON-out
    '--no-session-persistence',
    '--setting-sources', '',        // ignore any user/project settings, hooks, MCP servers
    '--strict-mcp-config',
    '--disable-slash-commands',
    '--model', model,
    '--effort', effort,
    ...(system ? ['--system-prompt', system] : []),
  ];
}

function cleanEnv(token) {
  const keep = ['PATH', 'LANG', 'LC_ALL', 'TZ', 'NODE_EXTRA_CA_CERTS', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'SSL_CERT_FILE', 'SystemRoot', 'PATHEXT'];
  const env = Object.fromEntries(keep.filter((k) => process.env[k]).map((k) => [k, process.env[k]]));
  // ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN are deliberately not inherited: they would override the subscription token.
  return {
    ...env,
    HOME: path.join(WORK, 'home'),
    USERPROFILE: path.join(WORK, 'home'), // HOME equivalent on Windows
    CLAUDE_CODE_OAUTH_TOKEN: token,
    DISABLE_AUTOUPDATER: '1',
    DISABLE_TELEMETRY: '1',
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS: '1',
  };
}

const authish = /log ?in|auth|token|credential|401|403|expired|revoked|invalid|unauthor/i;

function parseResult(stdout, stderr, code) {
  let out;
  try { out = JSON.parse(stdout); } catch { /* handled below */ }
  if (!out) {
    const hint = (stderr || stdout || '').trim().slice(0, 300);
    throw new HttpError(502, `Claude Code failed${code ? ` (exit ${code})` : ''}${hint ? `: ${hint}` : ''}`);
  }
  if (out.is_error) {
    const msg = String(out.result ?? out.subtype ?? 'unknown error').slice(0, 300);
    if (authish.test(msg)) {
      throw new HttpError(502, `Claude rejected the subscription token: ${msg}. Run \`claude setup-token\` again and paste the new token in Settings.`);
    }
    throw new HttpError(502, `Claude Code error: ${msg}`);
  }
  let data = out.structured_output;
  if (data == null && typeof out.result === 'string') { try { data = JSON.parse(out.result); } catch { /* fall through */ } }
  if (data == null || typeof data !== 'object') throw new HttpError(502, 'Claude returned no structured result');
  return { data, model: Object.keys(out.modelUsage ?? {})[0], costUsd: out.total_cost_usd };
}

export async function runClaude({ token, model, effort, system, prompt, schema }) {
  if (!token) throw new HttpError(503, 'AI is not configured. Add your Claude setup-token in Settings → AI assistant.');
  fs.mkdirSync(path.join(WORK, 'home'), { recursive: true });
  await acquire();
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn(process.env.CLAUDE_BIN || 'claude', claudeArgs({ model, effort, system, schema }), {
        cwd: WORK, env: cleanEnv(token), stdio: ['pipe', 'pipe', 'pipe'],
      });
      let stdout = '', stderr = '', over = false, timedOut = false;
      const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, TIMEOUT_MS);
      child.stdout.on('data', (d) => { stdout += d; if (stdout.length > MAX_OUT) { over = true; child.kill('SIGKILL'); } });
      child.stderr.on('data', (d) => { if (stderr.length < 4000) stderr += d; });
      child.on('error', (e) => {
        clearTimeout(timer);
        reject(e.code === 'ENOENT'
          ? new HttpError(503, 'Claude Code is not installed. In Docker, rebuild the image; for local development install the `claude` CLI or set CLAUDE_BIN.')
          : new HttpError(502, `Could not start Claude Code: ${e.message}`));
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        if (timedOut) return reject(new HttpError(502, 'Claude request timed out'));
        if (over) return reject(new HttpError(502, 'Claude response was too large'));
        try { resolve(parseResult(stdout, stderr, code)); } catch (e) { reject(e); }
      });
      child.stdin.on('error', () => {});
      child.stdin.end(prompt);
    });
  } finally {
    release();
  }
}
