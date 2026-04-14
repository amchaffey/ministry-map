/**
 * @file   database.js
 * @brief  Opens the SQLite database connection and initializes the schema.
 *
 * This module is the single point of contact between the application and the
 * SQLite file on disk. It exports one `db` object that every route module
 * imports — analogous to a globally shared database handle in a C program,
 * but safely module-scoped (Node's module cache ensures the file is opened
 * exactly once per process, like a `static` local in Rust).
 *
 * @architecture
 *   server/db/database.js   ← this file (opens DB, runs schema)
 *       ↑ imported by
 *   server/routes/*.js      (use db.prepare(...) for all queries)
 *
 * SQLite choice: Node 22+ ships `node:sqlite` as a built-in — no native
 * compilation needed. The `DatabaseSync` class provides a synchronous API
 * (all calls block until complete), which keeps route handlers simple and
 * avoids the callback/promise overhead of async SQLite drivers.
 */

// `node:` prefix imports from Node's built-in standard library.
// `DatabaseSync` is a synchronous SQLite connection — similar to opening a
// sqlite3* handle in C with sqlite3_open(), but managed automatically.
import { DatabaseSync } from 'node:sqlite';

// `fs` and `path` are Node built-ins for filesystem and path operations.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

// ES Module equivalent of __dirname (not available natively in ESM).
// `import.meta.url` is the file:// URL of this module; fileURLToPath converts
// it to an OS path, then dirname strips the filename — same as `dirname(argv[0])` in C.
const __dirname = dirname(fileURLToPath(import.meta.url));

// Open (or create) the database file. In production (Fly.io), DATABASE_PATH
// points to a persistent volume (e.g. /data/ministry.db) so data survives
// container restarts. In development it defaults to server/db/ministry.db.
const DB_PATH = process.env.DATABASE_PATH || join(__dirname, 'ministry.db');
const db = new DatabaseSync(DB_PATH, {
  enableForeignKeyConstraints: true,
});

// WAL (Write-Ahead Logging) mode: instead of locking the file during a write,
// SQLite appends changes to a separate WAL file and merges them later. This
// allows concurrent reads while a write is in progress — important once
// multiple route handlers may run "simultaneously" (within a single Node
// event loop tick via async I/O).
db.exec('PRAGMA journal_mode = WAL');

// Run the schema SQL to ensure all tables exist. `readFileSync` is used here
// (blocking read) because this runs once at startup — blocking is acceptable.
// `db.exec` can run multiple statements separated by semicolons, unlike
// `db.prepare` which handles a single statement.
const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf8');
db.exec(schema);

// ── Column migrations ─────────────────────────────────────────────────────────
// SQLite's CREATE TABLE IF NOT EXISTS handles new tables idempotently, but
// adding columns to existing tables requires ALTER TABLE — which fails if the
// column already exists. We guard each migration with a PRAGMA table_info check
// (equivalent to inspecting a struct's field list at runtime) so this block is
// safe to run on every startup, whether the DB is brand-new or years old.
for (const table of ['connections', 'action_items']) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.find((c) => c.name === 'session_id')) {
    db.exec(
      `ALTER TABLE ${table} ADD COLUMN session_id TEXT REFERENCES sessions(id) ON DELETE SET NULL`
    );
  }
}

// Add display_order to people if missing, initialising existing rows by creation time
// so the first run produces a stable, unique ordering with no gaps.
const peopleCols = db.prepare('PRAGMA table_info(people)').all();
if (!peopleCols.find((c) => c.name === 'display_order')) {
  db.exec('ALTER TABLE people ADD COLUMN display_order INTEGER NOT NULL DEFAULT 0');
  db.exec(`
    UPDATE people
    SET display_order = (
      SELECT COUNT(*) FROM people AS p2
      WHERE p2.created_at < people.created_at
         OR (p2.created_at = people.created_at AND p2.id < people.id)
    )
  `);
}

// The `default` export makes `db` available to any file that does:
//   import db from '../db/database.js';
// Only one copy of this module exists in memory for the lifetime of the
// process (Node caches modules after the first import — like a static singleton).
export default db;
