# Ministry Map — Dev Setup

## Prerequisites

- Node.js 22+ (Node 24 recommended)
- npm 10+

No native compilation required — SQLite uses Node's built-in `node:sqlite` module.

## First-time setup

```bash
# 1. Install all dependencies
npm run install:all

# 2. Seed the database with the initial 60-person chart
cd server && npm run seed && cd ..
```

## Development

```bash
# Run both server (port 3001) and client (port 5173) with hot reload
npm run dev
```

Open http://localhost:5173

The Vite dev server proxies `/api/*` → `http://localhost:3001`, so CORS is not an issue in dev.

## Project layout

```
/client          Vite + React frontend
  /src
    /api         fetch wrappers (api.people, api.groups, api.sessions, …)
    /components  MapTab, PeopleTab, ActionsTab, SessionsTab, HelpTab, Modal, PersonForm, Icons
    App.jsx      root component — state + handlers
    main.jsx     React entry point
  index.html
  vite.config.js

/server          Express + node:sqlite backend
  /db
    schema.sql   CREATE TABLE statements (idempotent)
    database.js  opens DB, runs schema, applies column migrations
    utils.js     shared server helpers (toUTC timestamp normalizer)
    seed.js      inserts initial 60-person chart
    ministry.db  created at runtime (git-ignored)
  /routes        people, groups, connections, actions, sessions
  index.js       Express entry point (port 3001)

/shared
  types.js       TIERS, CONN_COLORS, connColor — used by both sides

package.json     root workspace scripts (concurrently)
```

## Sessions model

A **session** represents a single ministry meeting. All connections and action
items created during a session are tagged with that session's `id`. The UI has
three session states:

| State | `activeSession` | `viewCtx` | Behavior |
|-------|-----------------|-----------|----------|
| Idle | `null` | `null` | Map is blank. Start a new session to begin recording. |
| Live | `{...}` | `null` | New connections/actions are tagged with the active session. |
| View | any | `{ mode:'view', session }` | Map shows a past session — read-only. |
| Edit | any | `{ mode:'edit', session }` | Map shows a past session — editable, with an auto-added audit note. |

Only one session may be `open` at a time (enforced in `POST /api/sessions`).
Closing a session sets `closed_at` to the current time and leaves the data in
place. Deleting a session removes its edit history but sets `session_id = NULL`
on the connections and action items it owned (ON DELETE SET NULL).

Each past session row in the Sessions tab has a View button (read-only) and an
Edit button (re-opens the session for editing and records a timestamped edit
note on the session's audit log).

## API summary

| Method | Path | Description |
|--------|------|-------------|
| GET | /api/people | List people (`?gender=` `?tier=`) |
| POST | /api/people | Create person |
| PUT | /api/people/:id | Update person (auto-logs tier changes) |
| DELETE | /api/people/:id | Delete + cascade |
| GET | /api/people/:id/history | Tier change log |
| GET | /api/groups | List groups |
| POST | /api/groups | Create group |
| PUT | /api/groups/:id | Update group |
| DELETE | /api/groups/:id | Delete (clears group_id on members) |
| GET | /api/connections?session_id= | List connections for a session |
| POST | /api/connections | Create connection (server sets month_key internally) |
| DELETE | /api/connections/:id | Remove connection |
| GET | /api/actions | List actions (`?status=` `?person_id=` `?session_id=`) |
| POST | /api/actions | Create action |
| PUT | /api/actions/:id | Update / toggle status |
| DELETE | /api/actions/:id | Delete action |
| GET | /api/sessions | List all sessions (with conn/action counts) |
| GET | /api/sessions/active | Current open session, or null |
| GET | /api/sessions/:id | Full session detail (connections + actions + edit notes) |
| POST | /api/sessions | Start a new session |
| PUT | /api/sessions/:id | Update name or close the session |
| POST | /api/sessions/:id/note | Append an edit note (audit trail) |
| DELETE | /api/sessions/:id | Delete a session (cascades edit notes; unlinks data) |

## Deploying to Fly.io (free tier)

Fly.io hosts the app on a persistent container with a 1 GB SQLite volume — no
credit card required for the free allowance.

### One-time setup

```bash
# 1. Install the Fly CLI (if not already installed)
#    Windows: winget install -e --id Fly.flyctl
#    macOS:   brew install flyctl

# 2. Sign up / log in
fly auth signup      # or: fly auth login

# 3. Create the app (only run once — picks up fly.toml for config)
fly apps create ministry-map

# 4. Create the persistent 1 GB volume for SQLite
fly volumes create ministry_data --region ord --size 1

# 5. Deploy
fly deploy
```

After the first deploy, open the live URL printed by `fly deploy`, then seed
the database:

```bash
# Run the seed script inside the running container
fly ssh console -C "node /app/server/db/seed.js"
```

### Subsequent deploys

```bash
fly deploy
```

That's it — Fly rebuilds the Docker image, swaps in the new container, and
the SQLite volume stays mounted at `/data/ministry.db`.

### Useful commands

```bash
fly status           # app health and machine state
fly logs             # live server logs
fly ssh console      # shell into the running container
fly volumes list     # confirm the volume is mounted
```

### Environment variables

| Variable          | Value in production       | Purpose                                      |
|-------------------|---------------------------|----------------------------------------------|
| `NODE_ENV`        | `production`              | Enables static file serving                  |
| `DATABASE_PATH`   | `/data/ministry.db`       | Points SQLite to the volume                  |
| `PORT`            | `8080`                    | Internal HTTP port                           |
| `SESSION_PASSWORD`| your chosen password      | Gates session start/merge/delete (optional)  |

`NODE_ENV`, `DATABASE_PATH`, and `PORT` are set in `fly.toml` — no manual configuration needed.
`SESSION_PASSWORD` must be set as a Fly secret:

```bash
fly secrets set SESSION_PASSWORD=your-password
```

Copy `server/.env.example` to `server/.env` to use a password in local development.

---

## Documentation Agent

The project includes an AI-powered documentation agent that automatically adds file headers and
inline comments to source files after each commit.

### Setup (one-time)

```bash
# 1. Add your Anthropic API key to your shell profile (~/.bashrc or ~/.zshrc)
export ANTHROPIC_API_KEY="sk-ant-..."

# 2. Ensure the post-commit hook is executable (already done if you cloned fresh)
chmod +x .git/hooks/post-commit
```

The hook runs automatically after every `git commit`. It skips itself on the follow-up
documentation commit (commits containing `[skip docs]` in the message).

### Manual commands

```bash
npm run docs             # document files changed in the last commit
npm run docs:dry         # preview what would change without writing
npm run docs:file -- shared/types.js   # document a single file on demand
```

### How it works

1. `post-commit` hook reads the latest commit message
2. If it contains `[skip docs]`, exits immediately (recursion guard)
3. Otherwise calls `node scripts/doc-agent.mjs`
4. The agent gets the list of changed `.js`/`.jsx`/`.sql` files from `git diff HEAD~1 HEAD`
5. For each file, sends the content to Claude with a structured prompt (`scripts/doc-agent-prompt.md`)
6. Writes the documented version back to disk
7. Creates a follow-up commit: `docs: auto-update file documentation [skip docs]`

If `ANTHROPIC_API_KEY` is not set, the agent exits silently and the original commit is unaffected.

## Notes

- Connections are session-scoped via the `session_id` FK. The legacy `month_key`
  column is still present on the table and populated server-side from the
  current date — it exists only to feed the `UNIQUE(source_id, target_id,
  month_key)` constraint that blocks accidental duplicates within a meeting.
- Tier changes are automatically logged in `tier_history` when `PUT /api/people/:id` detects a change.
- The "connection count" badge on a person ignores `planned` connections — only
  `established` connections contribute to the color heat scale.
- All server timestamps are normalized to ISO-8601 UTC via `server/db/utils.js`
  before being sent to the client. This avoids SQLite's ambiguous
  `"YYYY-MM-DD HH:MM:SS"` format being parsed as local time by the browser.
- The DB file (`server/db/ministry.db`) is git-ignored. Seed again after deleting it.
