# 🍊 Grove

Self-hosted project manager + double-entry personal finance, with an MCP server so OpenClaw (or any MCP client) can read and write the same data.

- **Projects**: sidebar per project, board and list views, drag & drop, task drawer (details, priority, due date, labels, checklist, notes).
- **Finance**: real double-entry ledger. Quick expense/income/transfer forms post balanced two-line entries; the Journal tab handles splits. Chart of accounts, general ledger with running balances, budgets, income statement, balance sheet, trial balance, CSV export. Entries are voided, never silently deleted. Money is stored as integer centavos.
- **Statuses**: every project starts with To Do → In Progress → Done and can add its own (Blocked, In Review…). Each status has a type (To do / In progress / Done) so progress and overdue logic still work. Add, rename, reorder and delete them from the board; the MCP tool `add_status` does the same.
- **AI** (optional): describe a goal and Claude proposes a project and tasks; "Suggest tasks" on any project; natural-language transaction entry. Configure in **Settings → AI assistant**: sign in with a **Claude subscription** (paste the token from `claude setup-token`; Grove runs Claude Code headlessly inside its container) or an **Anthropic API key** (pay-per-token, billed separately). A third option, **Local (NPU)**, runs Qwen3.5 2B on the Pi via the `rkllama` container in `apps/llm` (free and private, but ~9 tok/s and less accurate; Grove reaches it over the `llm-net` Docker network at `RKLLAMA_URL`, default `http://rkllama:8080`). Model defaults to Claude Sonnet 5.5 at Medium effort.
- **MCP**: 27 tools at `POST /mcp` (Streamable HTTP, stateless, bearer token).

## Run

```bash
./deploy.sh          # creates .env with random secrets on first run, builds, starts on :8088
```

Open `http://<pi-ip>:8088`. The login password and API token live in `.env` (mode 600). Data is in `./data/grove.db` (SQLite, WAL). Back it up with `sqlite3 data/grove.db ".backup backup.db"` or copy the folder while the container is stopped.

## Configuration (`.env`)

| Variable | Purpose |
| --- | --- |
| `GROVE_PORT` | Host port (default 8088) |
| `APP_PASSWORD` | Browser login |
| `API_TOKEN` | Bearer token for `/api/*` and `/mcp` |
| `SESSION_SECRET` | Signs session cookies |
| `CLAUDE_CODE_OAUTH_TOKEN` | Optional fallback subscription token; prefer entering it in Settings |
| `ANTHROPIC_API_KEY` | Optional fallback API key; prefer entering it in Settings |
| `ANTHROPIC_MODEL` | Optional fallback model; Settings overrides it (default `claude-sonnet-5-5`) |
| `AI_CONTEXT` | One line about you, to steer suggestions |
| `TZ`, `CURRENCY` | Default `Asia/Manila`, `PHP` |

After editing `.env`: `docker compose up -d`.

## MCP

Registered in OpenClaw as server `grove` (`openclaw mcp show grove`). Any other client:

```
URL:    http://<pi-ip>:8088/mcp      transport: streamable-http
Header: Authorization: Bearer <API_TOKEN>
```

Tools: `get_overview`, project/task tools (`list_projects`, `create_project` with starter tasks, `create_task`, `update_task`, `add_task_note`, …), finance tools (`record_transaction`, `post_journal_entry`, `list_transactions`, `get_ledger`, `get_balance_sheet`, `get_income_statement`, `get_budget_status`, `set_budget`, `void_transaction`, …). Accounts can be referenced by code, id, or fuzzy name ("gcash", "parts"). Project deletion is intentionally not exposed over MCP.

## Develop

```bash
cd server && npm install && npm test     # accounting + project rules
cd web && npm install && npm run dev     # Vite on :5173, proxies /api to :8088
```

Stack: Node 24 (built-in `node:sqlite`), Express 5, `@modelcontextprotocol/sdk`, React 19 + Vite. No native modules, so the image builds cleanly on arm64.

## Security notes

HTTP only, designed for LAN/Tailscale. Do not port-forward it to the internet without TLS in front. Cookie sessions have a CSRF origin check; login is throttled per IP; the MCP endpoint accepts the bearer token only. The container runs as non-root with a read-only filesystem.

## Source & backups
Source lives in GitHub (`DBBEN/grove`); every commit on the Pi is pushed automatically. The monthly OpenClaw backup contains only the database (`grove/grove.db`), not the code. To import it into another instance: stop Grove, copy the file to `data/grove.db`, start Grove.
