# Ministry Map — AGENTS.md

## Project Overview

Ministry Map is an internal tool for **Joy of Being House Church** leaders to visualize and track relational connections between people in their community. Each month, leaders meet to "map" who is connected to whom, identify people being overlooked, and assign action items for follow-up.

The tool replaces a hand-drawn paper document where names are arranged by engagement tier and lines are drawn between people to represent connections.

Leaders work in **sessions** — each ministry meeting starts a new session, and all connections and action items created during the meeting are tagged with that session. Past sessions can be viewed in read-only mode or reopened for editing (which records an audit note).

## Key Concepts

### Tiers (engagement levels, top to bottom)

| Tier | Key | Description |
|------|-----|-------------|
| D-Group | `dgroup` | In a discipleship group. Displayed in named boxes at the top of the map. |
| Invest | `invest` | Committed weekly attenders of house church. |
| Involve | `involve` | Have attended at least once but not yet committed. |
| Invite | `invite` | Haven't attended but leaders want to invite them. |
| Intercede | `intercede` | Not ready to invite yet — leaders are praying for them. |

People move *up* through tiers over time (Intercede → Invite → Involve → Invest → D-Group). Tracking these transitions month-over-month is a core feature.

### D-Groups (Discipleship Groups)

D-Group members are organized into named groups (e.g., "Jake's Group"). Each group is gender-specific (guys or ladies). A person in the `dgroup` tier has a `groupId` linking them to their group. Groups are displayed as labeled boxes at the top of the ministry map.

### Connections

A connection represents a relational touchpoint between two people during a meeting session. Connections have:
- **Type**: `established` (already happened) or `planned` (goal for the near future)
- **Scope**: connections belong to a specific session (`session_id` FK, nullable for pre-session legacy data)
- A connection is undirected (A↔B, not A→B)
- Only `established` connections contribute to a person's color-coded connection count

### Session Cycle

Leaders meet regularly to review and create the map. The workflow is:
1. Start a new session (records the start timestamp)
2. Draw connections on the map and add action items during the meeting
3. Identify unconnected people and assign follow-ups
4. Close the session at the end of the meeting — it remains viewable and editable

Only one session may be open at a time. Reopening a past session in edit mode automatically writes a timestamped audit note to that session's edit log.

### Action Items

Follow-up tasks linked to specific people (e.g., "Invite Michael to house church this week"). Each has a status (open/done), optional due date, and person association.

## Architecture

### Target Stack

```
/client          — React (Vite), Tailwind (optional)
  /src
    /components  — React components
    /api         — fetch wrappers for backend calls
    /hooks       — custom React hooks
    App.jsx      — main app with routing
/server
  /routes        — Express route handlers
  /db
    schema.sql   — SQLite table definitions
    migrations/  — incremental schema changes
  index.js       — Express entry point
/shared
  types.js       — shared constants (TIERS, etc.)
```

### Database Schema (SQLite)

```sql
-- Core entities
CREATE TABLE people (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('guys', 'ladies')),
  tier TEXT NOT NULL CHECK (tier IN ('dgroup', 'invest', 'involve', 'invite', 'intercede')),
  group_id TEXT REFERENCES groups(id) ON DELETE SET NULL,
  description TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK (gender IN ('guys', 'ladies')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- Session-scoped connections
CREATE TABLE connections (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('established', 'planned')),
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  month_key TEXT NOT NULL,  -- legacy; auto-set server-side from current date
  note TEXT DEFAULT '',
  created_by TEXT DEFAULT '',  -- leader who drew the connection
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(source_id, target_id, month_key)
);

-- Action items (also session-scoped via nullable FK)
CREATE TABLE action_items (
  id TEXT PRIMARY KEY,
  person_id TEXT REFERENCES people(id) ON DELETE CASCADE,
  session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  due_date TEXT,
  created_by TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  completed_at TEXT
);

-- History tracking
CREATE TABLE tier_history (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  old_tier TEXT,
  new_tier TEXT NOT NULL,
  changed_at TEXT DEFAULT (datetime('now'))
);

-- Ministry meeting sessions
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  started_at TEXT DEFAULT (datetime('now')),
  closed_at TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- Audit log of edits to closed sessions
CREATE TABLE session_edits (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  note TEXT NOT NULL DEFAULT '',
  edited_at TEXT DEFAULT (datetime('now'))
);

-- Simple auth
CREATE TABLE leaders (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pin_hash TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
```

### API Routes

```
GET    /api/people              — list all (query: ?gender=&tier=)
POST   /api/people              — create person
PUT    /api/people/:id          — update person (log tier change if tier changed)
DELETE /api/people/:id          — delete person + cascade

GET    /api/groups              — list all
POST   /api/groups              — create group
PUT    /api/groups/:id          — update group
DELETE /api/groups/:id          — delete group

GET    /api/connections?session_id=  — list for a session
POST   /api/connections               — create connection (server sets month_key)
DELETE /api/connections/:id           — remove connection

GET    /api/actions             — list all (query: ?status=&person_id=&session_id=)
POST   /api/actions             — create action
PUT    /api/actions/:id         — update (toggle status, edit text)
DELETE /api/actions/:id         — delete action

GET    /api/sessions            — list all sessions with conn/action counts
GET    /api/sessions/active     — current open session, or null
GET    /api/sessions/:id        — session detail + nested connections/actions/notes
POST   /api/sessions            — start a new session
PUT    /api/sessions/:id        — update name or close the session
POST   /api/sessions/:id/note   — append an edit note (audit trail)
DELETE /api/sessions/:id        — delete a session (unlinks its data)

GET    /api/people/:id/history  — tier change history for a person

POST   /api/auth/login          — leader PIN login
GET    /api/leaders             — list leaders (admin)
POST   /api/leaders             — create leader
```

## UI Structure

### Four main tabs

1. **Ministry Map** — structured SVG layout:
   - D-Group boxes at top, organized by named groups
   - Tier rows below: Invest → Involve → Invite → Intercede
   - Person icons: guy silhouette (head + torso + legs) and gal silhouette (head + dress)
   - Icon **color** = connection count (gray 0, green 1-2, amber 3, red-orange 4+)
   - Position on chart communicates tier (not color)
   - Curved SVG paths for connections (solid = established, dashed = planned)
   - Click-to-connect: click person A, then person B to draw a connection
   - Side panel shows selected person details, their connections, and their action items
   - "Not Yet Connected" panel highlights people with 0 connections (excluding Intercede tier)
   - Gender filter in header (All / Guys / Ladies)
   - Pan and zoom via d3.zoom

2. **People** — data management table:
   - Searchable, filterable by tier and gender
   - Shows name, tier, group (if D-Group), connection count, notes
   - Add/edit/delete with modal forms
   - Connection count colored by the same heat scale as the map

3. **Actions** — action items list:
   - Linked to people, with due dates
   - Checkbox to mark done
   - Sorted: open items first, then completed

4. **Sessions** — meeting lifecycle:
   - Active session card (Start / Close buttons)
   - Past session list with View (read-only) and Edit buttons
   - Deleting a session unlinks its data (ON DELETE SET NULL) rather than removing it

### Modals
- Add/Edit Person (name, gender, tier, group if D-Group, description)
- Add Action Item (text, linked person, due date)
- Manage D-Groups (create, delete groups)

## Design Conventions

- **Fonts**: DM Sans (body), Newsreader (headings) — loaded from Google Fonts
- **Primary color**: `#2d6a5a` (deep teal-green)
- **Background**: `#faf8f5` (warm off-white)
- **Connection count color scale**: `["#c0bbb4", "#82b5a0", "#4a9e6e", "#d4a03a", "#cf6a3a", "#c94545"]` (index = connection count, capped at 5+)
- **Tone**: warm, approachable, not corporate — this is a church tool used by volunteers
- **No tier colors on icons** — tier is communicated by position on the map, color is reserved for connection count

## Important Behaviors

- When a person's tier changes, log it in `tier_history` automatically
- Connections are **session-scoped** — each meeting starts with a blank map
- Only `established` connections contribute to the color-coded connection count (planned connections do not)
- The "Not Yet Connected" panel should exclude Intercede tier (those are prayer-only)
- D-Group members without a `groupId` go into an "Unassigned" box on the map
- The map SVG height is computed dynamically based on how many people are in each tier row
- Connection paths use quadratic bezier curves with perpendicular offsets to avoid overlap
- Past sessions are viewable in **read-only** mode; opening them in edit mode records a timestamped audit note

## Testing Notes

- Seed data comes from a real ministry chart with ~60 people across all tiers
- D-Group assignments in seed data are approximate — the user will correct them
- Test with the "All" gender filter (both guys and ladies visible) since it produces the most crowded layout
- Verify only one session can be open at a time (server returns 409 if you try to start a second)
- Verify tier changes log to history when editing a person
