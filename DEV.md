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
    /api         fetch wrappers (api.people, api.groups, …)
    /components  MapTab, PeopleTab, ActionsTab, Modal, PersonForm, Icons
    App.jsx      root component — state + handlers
    main.jsx     React entry point
  index.html
  vite.config.js

/server          Express + better-sqlite3 backend
  /db
    schema.sql   CREATE TABLE statements (idempotent)
    database.js  opens DB, runs schema
    seed.js      inserts initial 60-person chart
    ministry.db  created at runtime (git-ignored)
  /routes        people, groups, connections, actions, months
  index.js       Express entry point (port 3001)

/shared
  types.js       TIERS, CONN_COLORS, connColor — used by both sides

package.json     root workspace scripts (concurrently)
```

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
| GET | /api/connections?month= | List connections for a month |
| POST | /api/connections | Create connection |
| DELETE | /api/connections/:id | Remove connection |
| GET | /api/actions | List actions (`?status=` `?person_id=`) |
| POST | /api/actions | Create action |
| PUT | /api/actions/:id | Update / toggle status |
| DELETE | /api/actions/:id | Delete action |
| POST | /api/months/close | Snapshot current month |
| GET | /api/months | List snapshots |
| GET | /api/months/:key | Read a past snapshot |

## Notes

- Connections are month-scoped. The current month key is computed client-side (`YYYY-MM`).
- Tier changes are automatically logged in `tier_history` when `PUT /api/people/:id` detects a change.
- The DB file (`server/db/ministry.db`) is git-ignored. Seed again after deleting it.
