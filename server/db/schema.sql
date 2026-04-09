PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS groups (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  gender     TEXT NOT NULL CHECK (gender IN ('guys', 'ladies')),
  created_at TEXT DEFAULT (datetime('now'))
);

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

CREATE TABLE IF NOT EXISTS tier_history (
  id         TEXT PRIMARY KEY,
  person_id  TEXT NOT NULL REFERENCES people(id) ON DELETE CASCADE,
  old_tier   TEXT,
  new_tier   TEXT NOT NULL,
  changed_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS monthly_snapshots (
  id            TEXT PRIMARY KEY,
  month_key     TEXT NOT NULL UNIQUE,
  snapshot_data TEXT NOT NULL,
  created_at    TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS leaders (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  pin_hash   TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);
