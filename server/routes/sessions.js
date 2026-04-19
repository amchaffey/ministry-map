/**
 * @file   sessions.js
 * @brief  Express router for ministry meeting sessions.
 *
 * Mounted at `/api/sessions` in server/index.js. A session represents one
 * ministry meeting — it scopes all connections and action items created during
 * that meeting. Handles:
 *   GET    /          — list all sessions (newest first)
 *   GET    /active    — return the currently open session, or null
 *   GET    /:id       — full session detail: metadata + connections + actions + edit notes
 *   POST   /          — start a new session (only one may be open at a time)
 *   PUT    /:id       — update name or close the session
 *   POST   /:id/note  — append a timestamped edit note (called when entering edit mode)
 *   DELETE /:id       — delete a session and all its scoped data (via CASCADE)
 *
 * @architecture
 *   Sessions own connections and action_items via a nullable session_id FK.
 *   The FK is nullable so pre-session data (rows without session_id) is
 *   preserved. ON DELETE SET NULL means deleting a session orphans its data
 *   rather than cascade-deleting the actual people-linked records.
 *
 *   Only the GET /:id route loads connection/action data — the list endpoint
 *   returns lightweight metadata so the sessions list renders quickly.
 */

import { Router }             from 'express';
import { randomUUID as uuid } from 'crypto';
import db                     from '../db/database.js';
import { toUTC }              from '../db/utils.js';

const router = Router();

// In-memory rate limiter for password-gated endpoints. Keyed by client IP,
// allowing up to MAX_ATTEMPTS failed password submissions per WINDOW_MS.
// Resets on a successful check so legitimate use isn't throttled. A simple
// Map is fine here — single-process Fly instance, audience measured in tens.
const WINDOW_MS    = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const attempts     = new Map();

const rateLimitKey = (req) => req.ip || req.socket?.remoteAddress || 'unknown';

// Returns true if the request is authorised, or sends a 401/429 and returns false.
// Skipped entirely when SESSION_PASSWORD is not set (local dev convenience).
const checkPassword = (req, res) => {
  const envPw = process.env.SESSION_PASSWORD;
  if (!envPw) return true;

  const key  = rateLimitKey(req);
  const now  = Date.now();
  const rec  = attempts.get(key);
  if (rec && now - rec.first < WINDOW_MS && rec.count >= MAX_ATTEMPTS) {
    res.status(429).json({ error: 'Too many attempts. Try again later.' });
    return false;
  }

  if (req.body?.password !== envPw) {
    const next = rec && now - rec.first < WINDOW_MS
      ? { first: rec.first, count: rec.count + 1 }
      : { first: now, count: 1 };
    attempts.set(key, next);
    res.status(401).json({ error: 'Incorrect password' });
    return false;
  }

  attempts.delete(key);
  return true;
};

// ── Row formatters ────────────────────────────────────────────────────────────
// Translate DB snake_case to API camelCase. `?? null` keeps nullable timestamps
// as null rather than converting to empty string — the client distinguishes
// "session never closed" (null) from "closed at unknown time" ('').
const fmtSession = (row) => row && {
  id:        row.id,
  name:      row.name ?? '',
  startedAt: toUTC(row.started_at),
  closedAt:  toUTC(row.closed_at),
  status:    row.status,
  createdAt: toUTC(row.created_at),
};

const fmtNote = (row) => row && {
  id:        row.id,
  sessionId: row.session_id,
  note:      row.note ?? '',
  editedAt:  toUTC(row.edited_at),
};

const fmtConn = (row) => row && {
  id:        row.id,
  source:    row.source_id,
  target:    row.target_id,
  type:      row.type,
  note:      row.note ?? '',
  createdAt: toUTC(row.created_at),
};

const fmtAction = (row) => row && {
  id:          row.id,
  personId:    row.person_id ?? '',
  text:        row.text,
  status:      row.status,
  dueDate:     row.due_date ?? '',
  createdAt:   toUTC(row.created_at),
  completedAt: toUTC(row.completed_at),
};

// ── GET /api/sessions ─────────────────────────────────────────────────────────
// Returns metadata only (no embedded connections/actions) so the list renders
// without loading potentially large datasets. Connection and action counts are
// computed via subqueries to populate summary badges.
router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT s.*,
      (SELECT COUNT(*) FROM connections   WHERE session_id = s.id) AS conn_count,
      (SELECT COUNT(*) FROM action_items  WHERE session_id = s.id) AS action_count
    FROM sessions s
    ORDER BY s.started_at DESC
  `).all();

  res.json(rows.map((r) => ({
    ...fmtSession(r),
    connCount:   r.conn_count,
    actionCount: r.action_count,
  })));
});

// ── GET /api/sessions/active ──────────────────────────────────────────────────
// Returns the single open session, or null if no session is in progress.
// The client polls this at startup to restore in-progress session state.
// NOTE: this route must be registered before /:id or Express matches 'active'
// as an id parameter.
router.get('/active', (req, res) => {
  const row = db.prepare(
    "SELECT * FROM sessions WHERE status = 'open' ORDER BY started_at DESC LIMIT 1"
  ).get();
  res.json(row ? fmtSession(row) : null);
});

// ── GET /api/sessions/:id ─────────────────────────────────────────────────────
// Full session detail including all scoped connections, action items, and edit
// history. Used when opening a session in view or edit mode.
router.get('/:id', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'session not found' });

  const notes       = db.prepare('SELECT * FROM session_edits WHERE session_id = ? ORDER BY edited_at ASC').all(req.params.id);
  const connections = db.prepare('SELECT * FROM connections WHERE session_id = ?').all(req.params.id);
  const actions     = db.prepare('SELECT * FROM action_items WHERE session_id = ?').all(req.params.id);

  res.json({
    ...fmtSession(session),
    editNotes:   notes.map(fmtNote),
    connections: connections.map(fmtConn),
    actions:     actions.map(fmtAction),
  });
});

// ── POST /api/sessions/auth ───────────────────────────────────────────────────
// Validates the password without performing any mutation. Returns 200 { ok: true }
// on success, 401 on failure. When SESSION_PASSWORD is not set, always returns 200.
router.post('/auth', (req, res) => {
  if (!checkPassword(req, res)) return;
  res.json({ ok: true });
});

// ── POST /api/sessions/merge ──────────────────────────────────────────────────
// Creates a new closed session that combines the connections and action items
// from two or more past sessions. Connections are deduped by canonical pair
// (sorted source+target); when the same pair appears in multiple sessions,
// 'established' beats 'planned'. Action items are copied as-is (no dedup).
// NOTE: registered before /:id routes so 'merge' is not captured as an id param.
router.post('/merge', (req, res) => {
  if (!checkPassword(req, res)) return;
  const { name = '', sessionIds } = req.body;
  if (!Array.isArray(sessionIds) || sessionIds.length < 2) {
    return res.status(400).json({ error: 'provide at least two sessionIds' });
  }

  const now = new Date();
  const id  = uuid();
  // Use the session-scoped key format to match what connections.js now generates,
  // so merged connections never conflict with calendar-month rows or other sessions.
  const monthKey = `session-${id}`;

  db.prepare('INSERT INTO sessions (id, name, status, closed_at) VALUES (?, ?, ?, ?)')
    .run(id, name, 'closed', now.toISOString());

  // Gather all connections from the selected sessions.
  const ph      = sessionIds.map(() => '?').join(',');
  const allConns = db.prepare(`SELECT * FROM connections WHERE session_id IN (${ph})`).all(...sessionIds);

  // Dedup by canonical (sorted) pair — prefer 'established' over 'planned'.
  const best = new Map();
  for (const c of allConns) {
    const key = [c.source_id, c.target_id].sort().join('|');
    if (!best.has(key) || c.type === 'established') best.set(key, c);
  }

  for (const c of best.values()) {
    try {
      db.prepare(
        'INSERT INTO connections (id, source_id, target_id, type, session_id, month_key) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(uuid(), c.source_id, c.target_id, c.type, id, monthKey);
    } catch { /* skip if UNIQUE constraint fires for same-month pairs */ }
  }

  // Copy all action items (no dedup).
  const allActions = db.prepare(`SELECT * FROM action_items WHERE session_id IN (${ph})`).all(...sessionIds);
  for (const a of allActions) {
    db.prepare(
      'INSERT INTO action_items (id, person_id, text, status, due_date, session_id) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(uuid(), a.person_id, a.text, a.status, a.due_date ?? null, id);
  }

  res.status(201).json(fmtSession(db.prepare('SELECT * FROM sessions WHERE id = ?').get(id)));
});

// ── POST /api/sessions ────────────────────────────────────────────────────────
// Starts a new meeting session. Only one session may be open at a time — this
// is enforced here (application-level constraint, not a DB UNIQUE) because the
// open session is identified by status='open', not by a key.
router.post('/', (req, res) => {
  if (!checkPassword(req, res)) return;

  const existing = db.prepare("SELECT id FROM sessions WHERE status = 'open'").get();
  if (existing) {
    return res.status(409).json({ error: 'a session is already open; close it before starting a new one' });
  }

  // `password` has already served its purpose in checkPassword — don't let it
  // leak any further if the body is ever spread into another object.
  const { password: _pw, name = '' } = req.body;
  const id = uuid();
  db.prepare('INSERT INTO sessions (id, name) VALUES (?, ?)').run(id, name);
  res.status(201).json(fmtSession(db.prepare('SELECT * FROM sessions WHERE id = ?').get(id)));
});

// ── PUT /api/sessions/:id ─────────────────────────────────────────────────────
// Updates a session's name and/or status. When status transitions to 'closed',
// closed_at is set to the current timestamp in application code (not a trigger)
// so it can be read back and displayed in the UI immediately.
router.put('/:id', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'session not found' });

  const { name, status } = req.body;
  const newStatus  = status  ?? session.status;
  const newName    = name    ?? session.name;

  // Compute closed_at for the three transitions:
  //   open → closed : set to now
  //   closed → open : clear to null (reopening — rare, done via edit mode)
  //   no change     : keep existing value
  const closedAt =
    newStatus === 'closed' && session.status !== 'closed' ? new Date().toISOString()
    : newStatus === 'open'  && session.status !== 'open'  ? null
    : session.closed_at;

  db.prepare(
    'UPDATE sessions SET name = ?, status = ?, closed_at = ? WHERE id = ?'
  ).run(newName, newStatus, closedAt, req.params.id);

  res.json(fmtSession(db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id)));
});

// ── POST /api/sessions/:id/note ───────────────────────────────────────────────
// Appends an edit note to a closed session's audit log. Called automatically
// by the client when the user enters edit mode on a past session. The note
// typically contains a formatted timestamp ("Edited April 9, 2026 at 10:23 AM").
router.post('/:id/note', (req, res) => {
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'session not found' });

  const { note = '' } = req.body;
  const id = uuid();
  db.prepare('INSERT INTO session_edits (id, session_id, note) VALUES (?, ?, ?)').run(id, req.params.id, note);
  res.status(201).json(fmtNote(db.prepare('SELECT * FROM session_edits WHERE id = ?').get(id)));
});

// ── DELETE /api/sessions/:id ──────────────────────────────────────────────────
// Removes the session and its edit history (CASCADE). Connections and action
// items with this session_id have their session_id set to NULL (ON DELETE SET
// NULL) — they are not deleted, just de-scoped from the session.
router.delete('/:id', (req, res) => {
  if (!checkPassword(req, res)) return;
  const info = db.prepare('DELETE FROM sessions WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'session not found' });
  res.json({ ok: true });
});

export default router;
