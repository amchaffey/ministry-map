/**
 * @file   actions.js
 * @brief  Express router for ministry action items (to-do list).
 *
 * Mounted at `/api/actions` in server/index.js. Handles:
 *   GET    /     — list action items (filterable by status and/or person_id)
 *   POST   /     — create an action item (optionally linked to a person)
 *   PUT    /:id  — update an action item (text, status, due date, person link)
 *   DELETE /:id  — delete an action item
 *
 * @architecture
 *   Action items are optionally linked to a person via person_id (nullable FK).
 *   When a person is deleted the DB cascades and removes their action items.
 *   When an item is toggled to 'done', completed_at is set to the current
 *   timestamp in application code (not a DB trigger) so it can also be cleared
 *   when the item is re-opened.
 */

import { Router }             from 'express';
import { randomUUID as uuid } from 'crypto';
import db                     from '../db/database.js';
import { toUTC }              from '../db/utils.js';

const router = Router();

// ── Row formatter ─────────────────────────────────────────────────────────────
// Translates DB snake_case to API camelCase and normalises nullable fields.
// `?? ''` converts SQL NULL → empty string for string fields so the client
// never has to guard against null. `?? null` keeps null for completedAt
// because the client needs to distinguish "not done" from "done at unknown time".
const fmt = (row) => row && {
  id:          row.id,
  personId:    row.person_id ?? '',
  sessionId:   row.session_id ?? null,
  text:        row.text,
  status:      row.status,
  dueDate:     row.due_date ?? '',
  createdBy:   row.created_by ?? '',
  createdAt:   toUTC(row.created_at),
  completedAt: toUTC(row.completed_at),
};

// ── GET /api/actions ──────────────────────────────────────────────────────────
// Supports optional filters: ?status=open|done, ?person_id=<uuid>, ?session_id=<uuid>.
// All filters can be combined. Results are newest-first.
router.get('/', (req, res) => {
  let sql = 'SELECT * FROM action_items WHERE 1=1';
  const params = [];
  if (req.query.status)     { sql += ' AND status = ?';     params.push(req.query.status);     }
  if (req.query.person_id)  { sql += ' AND person_id = ?';  params.push(req.query.person_id);  }
  if (req.query.session_id) { sql += ' AND session_id = ?'; params.push(req.query.session_id); }
  sql += ' ORDER BY created_at DESC';
  res.json(db.prepare(sql).all(...params).map(fmt));
});

// ── POST /api/actions ─────────────────────────────────────────────────────────
// `personId || null` and `sessionId || null` convert empty strings to SQL NULL
// so FK constraints are not violated (empty strings are not valid UUID references).
router.post('/', (req, res) => {
  const { personId = '', sessionId = '', text, dueDate = '', createdBy = '' } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'text required' });
  const id = uuid();
  db.prepare(
    `INSERT INTO action_items (id, person_id, session_id, text, due_date, created_by)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, personId || null, sessionId || null, text.trim(), dueDate || null, createdBy);
  res.status(201).json(fmt(db.prepare('SELECT * FROM action_items WHERE id = ?').get(id)));
});

// ── PUT /api/actions/:id ──────────────────────────────────────────────────────
// Handles both full edits and simple status toggles (open ↔ done).
// completed_at is managed here rather than in the DB so it can be cleared
// when an item is re-opened (SQL triggers can set values but not conditionally
// clear them without more complexity).
router.put('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM action_items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not found' });

  const { text, status, dueDate, personId } = req.body;
  const newStatus = status ?? existing.status;

  // Compute completed_at for the three possible transitions:
  //   open → done  : set to now
  //   done → open  : clear to null
  //   no change    : keep existing value
  const completedAt =
    newStatus === 'done' && existing.status !== 'done' ? new Date().toISOString()
    : newStatus === 'open' ? null
    : existing.completed_at;

  db.prepare(
    `UPDATE action_items
     SET text = ?, status = ?, due_date = ?, person_id = ?, completed_at = ?
     WHERE id = ?`
  ).run(
    text      ?? existing.text,
    newStatus,
    // `!== undefined` distinguishes "field omitted" from "field set to empty string"
    dueDate   !== undefined ? (dueDate   || null) : existing.due_date,
    personId  !== undefined ? (personId  || null) : existing.person_id,
    completedAt,
    id,
  );

  res.json(fmt(db.prepare('SELECT * FROM action_items WHERE id = ?').get(id)));
});

// ── DELETE /api/actions/:id ───────────────────────────────────────────────────
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM action_items WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

export default router;
