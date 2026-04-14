/**
 * @file   connections.js
 * @brief  Express router for creating and removing relational connections
 *         between people, scoped to a ministry meeting session.
 *
 * Mounted at `/api/connections` in server/index.js. Handles:
 *   GET    /?session_id=<uuid>  — list all connections for a session
 *   POST   /                    — create a connection between two people
 *   DELETE /:id                 — remove a specific connection
 *
 * @architecture
 *   Connections are scoped to a session via the session_id FK. The month_key
 *   column remains on the table for historical reasons and is auto-populated
 *   from the server's current date — it feeds the UNIQUE(source_id, target_id,
 *   month_key) constraint that blocks accidental duplicates within a given
 *   month's meetings.
 *
 *   To keep the constraint symmetric (so (A,B) and (B,A) are treated as the
 *   same connection), the route normalizes the pair so the lexicographically
 *   smaller UUID is always stored as source_id.
 */

import { Router }             from 'express';
import { randomUUID as uuid } from 'crypto';
import db                     from '../db/database.js';
import { toUTC }              from '../db/utils.js';

const router = Router();

// ── Row formatter ─────────────────────────────────────────────────────────────
// Translates snake_case DB column names to the camelCase shape the client uses.
// Note that `source` and `target` in the API correspond to `source_id` and
// `target_id` in the DB — the "_id" suffix is dropped for a cleaner API surface.
const fmt = (row) => row && {
  id:        row.id,
  source:    row.source_id,
  target:    row.target_id,
  type:      row.type,
  monthKey:  row.month_key,
  sessionId: row.session_id ?? null,
  note:      row.note ?? '',
  createdBy: row.created_by ?? '',
  createdAt: toUTC(row.created_at),
};

// ── GET /api/connections ──────────────────────────────────────────────────────
// Returns all connections for a given session. `session_id` is required —
// callers that want to see every connection should load the session list and
// request each session individually.
router.get('/', (req, res) => {
  const { session_id } = req.query;
  if (!session_id) return res.status(400).json({ error: 'session_id query param required' });
  const rows = db.prepare('SELECT * FROM connections WHERE session_id = ?').all(session_id);
  res.json(rows.map(fmt));
});

// ── POST /api/connections ─────────────────────────────────────────────────────
// `monthKey` is derived from the server's current date so callers never have
// to compute or send it — it exists only to feed the legacy UNIQUE constraint
// that prevents duplicate (source, target) pairs within the same month.
router.post('/', (req, res) => {
  const { source, target, type = 'established', sessionId = null, note = '', createdBy = '' } = req.body;
  if (!source || !target) {
    return res.status(400).json({ error: 'source and target required' });
  }
  if (source === target) return res.status(400).json({ error: 'cannot connect person to themselves' });

  const now = new Date();
  const calMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  // When a session is present, scope the key to that session so the same pair
  // can be recorded across different sessions without hitting the UNIQUE constraint.
  // Without a session the key is the calendar month (legacy behaviour).
  const monthKey = sessionId ? `session-${sessionId}` : calMonth;

  // Normalize ordering so (A,B) and (B,A) map to the same stored row.
  // String comparison on UUIDs is deterministic — the "smaller" one is always
  // source. This means the UNIQUE(source_id, target_id, month_key) constraint
  // catches both orderings without needing a second UNIQUE on the reverse pair.
  const [s, t] = source < target ? [source, target] : [target, source];

  const id = uuid();
  try {
    db.prepare(
      `INSERT INTO connections (id, source_id, target_id, type, month_key, session_id, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, s, t, type, monthKey, sessionId || null, note, createdBy);
  } catch (err) {
    // SQLITE_CONSTRAINT_UNIQUE is the error code for a UNIQUE violation.
    // We handle this specifically to return a 409 Conflict instead of a
    // generic 500 — the client uses this to detect duplicate-connection attempts.
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'connection already exists for this month' });
    }
    throw err;
  }

  res.status(201).json(fmt(db.prepare('SELECT * FROM connections WHERE id = ?').get(id)));
});

// ── DELETE /api/connections/:id ───────────────────────────────────────────────
// Removes a single connection by its UUID. The client calls this when a user
// clicks a connection line and confirms the removal dialog.
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM connections WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

export default router;
