# 🍊 Grove

Self-hosted project manager + double-entry personal finance, with an MCP server so OpenClaw (or any MCP client) can read and write the same data.

- **Projects**: sidebar per project, board and list views, drag & drop, task drawer (details, priority, due date, labels, checklist, notes).
- **Finance**: real double-entry ledger. Quick expense/income/transfer forms post balanced two-line entries; the Journal tab handles splits. Chart of accounts, general ledger with running balances, budgets, income statement, balance sheet, trial balance, CSV export. Entries are voided, never silently deleted. Money is stored as integer centavos.
- **AI** (optional): describe a goal and Claude proposes a project and tasks; "Suggest tasks" on any project; natural-language transaction entry. Configure it in **Settings → AI assistant** (API key, model, effort; default Claude Sonnet 5.5 at Medium effort). A key saved in Settings overrides `ANTHROPIC_API_KEY` from `.env`. The API is billed separately from a Claude Pro/Max subscription; subscription tokens (`sk-ant-oat…`) are rejected.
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
| `ANTHROPIC_API_KEY` | Optional fallback; prefer entering the key in Settings |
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
