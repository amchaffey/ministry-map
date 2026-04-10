-- ============================================================
-- schema.sql
-- Purpose: Define all database tables for the Ministry Map application.
--
-- Design notes:
--   All CREATE statements use IF NOT EXISTS, making this script idempotent —
--   safe to run on every server startup to ensure the schema exists. Think
--   of it as a self-checking linker step for the database layer.
--
--   Primary keys are TEXT UUIDs rather than INTEGER rowids. This avoids
--   auto-increment collisions when records originate from multiple sources
--   and makes IDs safe to expose in URLs/APIs without leaking row counts.
--
--   Foreign keys are enforced at the DB level (not just application code).
--   SQLite disables FK enforcement by default; it is enabled at connection
--   time via `PRAGMA foreign_keys = ON` in database.js.
--
--   Timestamps are stored as TEXT in ISO-8601 format (SQLite has no native
--   datetime type). `datetime('now')` produces UTC strings like
--   "2026-04-09 14:23:01". JavaScript parses these with `new Date(str)`.
-- ============================================================

PRAGMA foreign_keys = ON;

-- ── Groups ────────────────────────────────────────────────────────────────────
-- A D-Group is a named discipleship cohort restricted to one gender.
-- People with tier='dgroup' reference a group via group_id (nullable —
-- a dgroup-tier person without a group appears in the "Unassigned" box).
CREATE TABLE IF NOT EXISTS groups (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  gender     TEXT NOT NULL CHECK (gender IN ('guys', 'ladies')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- ── People ────────────────────────────────────────────────────────────────────
-- Core entity. Each person sits in exactly one tier and optionally one group.
-- ON DELETE SET NULL: deleting a group sets group_id → NULL on its members
-- (rather than cascade-deleting the people themselves).
CREATE TABLE IF NOT EXISTS people (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  gender      TEXT NOT NULL CHECK (gender IN ('guys', 'ladies')),
  tier        TEXT NOT NULL CHECK (tier IN ('dgroup', 'invest', 'involve', 'invite', 'intercede')),
  group_id    TEXT REFERENCES groups(id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  created_at  TEXT DEFAULT (datetime('now')),
  updated_at  TEXT DEFAULT (datetime('now'))
);

-- ── Connections ───────────────────────────────────────────────────────────────
-- Records a relational connection between two people. Connections are scoped
-- to a ministry meeting session via the session_id column (added by the
-- migration block in database.js on first run).
--
-- month_key is kept as a legacy column and is auto-populated server-side from
-- the current date. It only exists to feed the UNIQUE constraint below, which
-- prevents duplicate (source, target) pairs within the same month.
--
-- UNIQUE(source_id, target_id, month_key): prevents duplicate connections.
-- source_id is always the lexicographically smaller UUID (normalized in the
-- route handler) so the constraint catches both orderings — (A,B) and (B,A)
-- map to the same row.
--
-- ON DELETE CASCADE: deleting a person removes all their connections.
-- This mirrors Rust ownership — the person owns their connection edges.
CREATE TABLE IF NOT EXISTS connections (
  id         TEXT PRIMARY KEY,
  source_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  target_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('established', 'planned')),
  month_key  TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  UNIQUE(source_id, target_id, month_key)
);

-- ── Action Items ──────────────────────────────────────────────────────────────
-- Ministry to-do items, optionally linked to a person.
-- completed_at is set automatically when status transitions to 'done'
-- (handled in the route layer, not via a DB trigger).
CREATE TABLE IF NOT EXISTS action_items (
  id           TEXT PRIMARY KEY,
  person_id    TEXT REFERENCES people(id) ON DELETE CASCADE,
  text         TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'done')),
  due_date     TEXT,
  created_by   TEXT NOT NULL DEFAULT '',
  created_at   TEXT DEFAULT (datetime('now')),
  completed_at TEXT
);

-- ── Tier History ──────────────────────────────────────────────────────────────
-- Append-only log of tier changes for a person. Written by the PUT /api/people
-- route whenever the incoming tier differs from the stored tier. Useful for
-- tracking discipleship progression over time.
CREATE TABLE IF NOT EXISTS tier_history (
  id         TEXT PRIMARY KEY,
  person_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  old_tier   TEXT,
  new_tier   TEXT NOT NULL,
  changed_at TEXT DEFAULT (datetime('now'))
);

-- ── Leaders ───────────────────────────────────────────────────────────────────
-- Reserved for future authentication. Stores a bcrypt hash of each leader's
-- PIN rather than the PIN itself (pin_hash TEXT). Not yet wired to any route.
CREATE TABLE IF NOT EXISTS leaders (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  pin_hash   TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- ── Sessions ──────────────────────────────────────────────────────────────────
-- A session represents a single ministry meeting. Connections and action items
-- created during a session are tagged with the session's id via a session_id
-- column (added to those tables via migration in database.js on first run).
--
-- Only one session may be 'open' at a time — enforced in the route layer.
-- closed_at is set when status transitions to 'closed'.
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  started_at TEXT DEFAULT (datetime('now')),
  closed_at  TEXT,
  status     TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  created_at TEXT DEFAULT (datetime('now'))
);

-- ── Session Edits ─────────────────────────────────────────────────────────────
-- Append-only audit log. A row is inserted automatically when a closed session
-- is reopened for editing, recording the timestamp and an optional note.
-- ON DELETE CASCADE: deleting a session removes its edit history.
CREATE TABLE IF NOT EXISTS session_edits (
  id         TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  note       TEXT NOT NULL DEFAULT '',
  edited_at  TEXT DEFAULT (datetime('now'))
);
