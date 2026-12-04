# 🍊 Grove

Self-hosted project manager + double-entry personal finance, with an MCP server so OpenClaw (or any MCP client) can read and write the same data.

- **Projects**: sidebar per project, board and list views, drag & drop, task drawer (details, priority, due date, labels, checklist, notes).
- **Finance**: real double-entry ledger. Quick expense/income/transfer forms post balanced two-line entries; the Journal tab handles splits. Chart of accounts, general ledger with running balances, budgets, income statement, balance sheet, trial balance, CSV export. Entries are voided, never silently deleted. Money is stored as integer centavos.
- **Statuses**: every project starts with To Do → In Progress → Done and can add its own (Blocked, In Review…). Each status has a type (To do / In progress / Done) so progress and overdue logic still work. Add, rename, reorder and delete them from the board; the MCP tool `add_status` does the same.
- **Upcoming & notifications**: a bell in the top bar counts what needs attention: overdue, due-today and upcoming task deadlines, payments, collections and reminders, budget alerts and urgent to-dos. The **Upcoming** page manages bills, money owed to you and reminders (one-off, weekly, monthly or yearly). Marking one paid or received can post the ledger entry and schedules the next occurrence; it can be undone. The look-ahead window is in **Settings → Notifications**. These are in-app notifications; browser push would need HTTPS.
- **AI** (optional): describe a goal and Claude proposes a project and tasks; "Suggest tasks" on any project; natural-language transaction entry. Configure in **Settings → AI assistant**: sign in with a **Claude subscription** (paste the token from `claude setup-token`; Grove runs Claude Code headlessly inside its container) or an **Anthropic API key** (pay-per-token, billed separately). Model defaults to Claude Sonnet 5.5 at Medium effort.
- **Mobile friendly**: on phones the navigation slides in, tables turn into cards, dialogs open as bottom sheets and the board swipes column by column.
- **MCP**: 34 tools at `POST /mcp` (Streamable HTTP, stateless, bearer token).

## Develop on a desktop

Needs **Node.js 24+** and Git (Windows, macOS or Linux). Docker is not needed for development.

```bash
git clone https://github.com/DBBEN/grove.git
cd grove
npm install        # installs client and server (npm workspaces)
npm run setup      # creates .env with random secrets; your login password is APP_PASSWORD
npm run dev        # API on :8088, web UI with hot reload on http://localhost:5173
```

| Command (from the repo root) | What it does |
| --- | --- |
| `npm run dev` | API (restarts on change) and Vite dev server together |
| `npm test` | Server tests (accounting, statuses, settings) |
| `npm run build` | Build the web client into `client/dist` |
| `npm start` | Run the API, which also serves `client/dist`, on :8088 |
| `npm run docker:up` / `docker:down` | Build and run, or stop, the production container |

- A fresh checkout starts with an empty database in `server/data/` (git-ignored). To work with real data, stop Grove and copy a `grove.db` there.
- Port 8088 busy? Set `PORT` in your shell (`PORT=8090 npm run dev`); the Vite proxy follows it. Set `API_URL` to point the UI at another Grove instance.
- AI features outside Docker use the `claude` CLI on your `PATH` (or `CLAUDE_BIN`) for subscription sign-in; an API key needs nothing extra.
- Three tests that fake the CLI with a shell script are skipped on Windows.
- To test on a phone against the dev server: `npm run dev -w client -- --host` exposes Vite on your local network.

## Project layout

```
grove/
├── client/                  React + Vite single-page app
│   ├── index.html
│   ├── public/              files served as-is
│   └── src/
│       ├── api/             HTTP client
│       ├── components/      ui/ · layout/ · charts/ · projects/ · finance/ · settings/
│       ├── context/         app-wide React context (toasts, config, actions)
│       ├── hooks/           useFetch
│       ├── lib/             formatting, constants, hash router
│       ├── pages/           one file per screen
│       └── styles/          design tokens, components, responsive.css (phone/tablet)
├── server/                  Node API + MCP
│   ├── src/
│   │   ├── index.js         entry point (listen, shutdown)
│   │   ├── app.js           Express app wiring
│   │   ├── config/          environment and paths
│   │   ├── db/              SQLite connection, schema, seed data
│   │   ├── middleware/      auth, security headers, errors, static client
│   │   ├── routes/          REST endpoints and /mcp
│   │   ├── services/        business logic (projects, finance, AI, settings…)
│   │   ├── mcp/             MCP tool definitions
│   │   └── utils/           dates, money, errors
│   └── test/
├── scripts/                 setup-env.js, deploy.sh
├── Dockerfile · docker-compose.yml
├── package.json             workspace root and shared scripts
└── .env.example
```

Request flow: `routes/` parse HTTP, `services/` hold the rules and SQL, and `mcp/` calls the same services, so the UI and MCP clients behave identically.

## Deploy (Docker)

```bash
./scripts/deploy.sh     # creates .env on first run, builds, starts on :8088, waits for healthy
```

Open `http://<host>:8088`. The login password and API token live in `.env` (mode 600). Data is in `./data/grove.db` (SQLite, WAL). Back it up with `sqlite3 data/grove.db ".backup backup.db"` or copy the folder while the container is stopped.

Stack: Node 24 (built-in `node:sqlite`), Express 5, `@modelcontextprotocol/sdk`, React 19 + Vite. No native modules, so the image builds cleanly on arm64.

## Configuration (`.env`)

| Variable | Purpose |
| --- | --- |
| `GROVE_PORT` | Docker host port (default 8088) |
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

Tools: `get_overview`, `list_notifications`, scheduled items (`list_dues`, `create_due`, `update_due`, `settle_due`, `reopen_due`), project/task tools (`list_projects`, `create_project` with starter tasks, `create_task`, `update_task`, `add_task_note`, …), finance tools (`record_transaction`, `post_journal_entry`, `list_transactions`, `get_ledger`, `get_balance_sheet`, `get_income_statement`, `get_budget_status`, `set_budget`, `void_transaction`, …). Accounts can be referenced by code, id, or fuzzy name ("gcash", "parts"). Project deletion is intentionally not exposed over MCP.

## Security notes

HTTP only, designed for LAN/Tailscale. Do not port-forward it to the internet without TLS in front. Cookie sessions have a CSRF origin check; login is throttled per IP; the MCP endpoint accepts the bearer token only. The container runs as non-root with a read-only filesystem.

## Source & backups
Source lives in GitHub (`DBBEN/grove`); every commit on the Pi is pushed automatically, so run `git pull` before starting work elsewhere (and push from the desktop before the next change on the Pi). The monthly OpenClaw backup contains only the database (`grove/grove.db`), not the code. To import it into another instance: stop Grove, copy the file to `data/grove.db`, start Grove.
