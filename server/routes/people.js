/**
 * @file   people.js
 * @brief  Express router for all CRUD operations on the `people` table.
 *
 * Mounted at `/api/people` in server/index.js. Handles:
 *   GET    /             — list people (filterable by gender, tier)
 *   POST   /             — create a person
 *   PUT    /:id          — update a person (also logs tier changes)
 *   DELETE /:id          — delete a person (cascades connections, actions, history)
 *   GET    /:id/history  — fetch tier-change history for a person
 *
 * @architecture
 *   All DB access uses prepared statements via the shared `db` handle from
 *   database.js. Row data from SQLite uses snake_case column names; the `fmt`
 *   function translates them to camelCase before sending JSON to the client.
 *   This keeps the DB schema decoupled from the API contract.
 */

import { Router }           from 'express';
import { randomUUID as uuid } from 'crypto';
import db                   from '../db/database.js';
import { toUTC }            from '../db/utils.js';

// `Router()` creates a mini Express app that handles a subset of routes.
// It is exported and mounted in server/index.js with a URL prefix.
const router = Router();

// ── Row formatter ─────────────────────────────────────────────────────────────
/**
 * Converts a raw SQLite row (snake_case) to the camelCase shape the client
 * expects. `row && { ... }` is a short-circuit: if `row` is null/undefined
 * (e.g., a `.get()` that found nothing), the whole expression evaluates to
 * null instead of throwing. Equivalent to `row.map(|r| fmt(r))` in Rust.
 *
 * `?? ''` — nullish coalescing. If `row.group_id` is null (SQL NULL comes
 * through as JS null), use empty string instead. Like `.unwrap_or("")`.
 */
const fmt = (row) => row && {
  id:           row.id,
  name:         row.name,
  gender:       row.gender,
  tier:         row.tier,
  groupId:      row.group_id ?? '',
  description:  row.description ?? '',
  displayOrder: row.display_order ?? 0,
  createdAt:    toUTC(row.created_at),
  updatedAt:    toUTC(row.updated_at),
};

// ── GET /api/people ───────────────────────────────────────────────────────────
// Builds a dynamic WHERE clause based on query string parameters.
// `?gender=guys` → only guys; `?tier=invest` → only invest tier; both, or neither.
// Parameterized `?` placeholders prevent SQL injection — never concatenate
// user input directly into SQL strings.
router.get('/', (req, res) => {
  let sql = 'SELECT * FROM people WHERE 1=1';
  const params = [];
  if (req.query.gender) { sql += ' AND gender = ?'; params.push(req.query.gender); }
  if (req.query.tier)   { sql += ' AND tier = ?';   params.push(req.query.tier);   }
  sql += ' ORDER BY display_order, name';
  res.json(db.prepare(sql).all(...params).map(fmt));
});

// ── POST /api/people ──────────────────────────────────────────────────────────
// Creates a new person. `?.trim()` uses optional chaining: if `name` is null
// or undefined, the expression short-circuits to undefined (falsy) rather than
// throwing — like Rust's `name.as_deref().map(str::trim)`.
// ── PATCH /api/people/reorder ─────────────────────────────────────────────────
// Bulk-updates display_order for a list of people. Called by the client after
// every drag-and-drop reorder so the order is persisted server-side (replacing
// the old localStorage approach). Must be registered before /:id routes so that
// 'reorder' is not captured as an id parameter.
router.patch('/reorder', (req, res) => {
  const { orders } = req.body;
  if (!Array.isArray(orders)) return res.status(400).json({ error: 'orders array required' });
  const stmt = db.prepare('UPDATE people SET display_order = ? WHERE id = ?');
  for (const { id, displayOrder } of orders) {
    stmt.run(displayOrder ?? 0, id);
  }
  res.json({ ok: true });
});

router.post('/', (req, res) => {
  const { name, gender, tier, groupId = '', description = '' } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'name required' });
  // Assign the next available display_order so new people always appear at the end.
  const { next_order } = db.prepare(
    'SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM people'
  ).get();
  const id = uuid();
  db.prepare(
    `INSERT INTO people (id, name, gender, tier, group_id, description, display_order)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, name.trim(), gender, tier, groupId || null, description, next_order);
  // Re-fetch the just-inserted row so the response includes DB-generated
  // fields (created_at, updated_at) with their exact stored values.
  res.status(201).json(fmt(db.prepare('SELECT * FROM people WHERE id = ?').get(id)));
});

// ── PUT /api/people/:id ───────────────────────────────────────────────────────
// Partial update — any field omitted from the request body retains its current
// value via `?? existing.field` (nullish coalescing as a default fallback).
router.put('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM people WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not found' });

  const { name, gender, tier, groupId, description } = req.body;

  // Automatically write an audit record when the tier changes.
  // This is application-level logic rather than a DB trigger — explicit and
  // easy to test, at the cost of needing to remember to include it here.
  if (tier && tier !== existing.tier) {
    db.prepare(
      `INSERT INTO tier_history (id, person_id, old_tier, new_tier)
       VALUES (?, ?, ?, ?)`
    ).run(uuid(), id, existing.tier, tier);
  }

  db.prepare(
    `UPDATE people
     SET name = ?, gender = ?, tier = ?, group_id = ?,
         description = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    name        ?? existing.name,
    gender      ?? existing.gender,
    tier        ?? existing.tier,
    // groupId requires special handling: `undefined` means "not provided, keep
    // existing"; `''` means "explicitly clear the group". The ternary
    // distinguishes these two cases.
    groupId !== undefined ? (groupId || null) : existing.group_id,
    description ?? existing.description,
    id,
  );

  res.json(fmt(db.prepare('SELECT * FROM people WHERE id = ?').get(id)));
});

// ── DELETE /api/people/:id ────────────────────────────────────────────────────
// The DB schema's ON DELETE CASCADE handles removing connections, action items,
// and tier history automatically — no manual cleanup needed here.
// `.changes` is SQLite's count of rows affected by the last statement.
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM people WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

// ── GET /api/people/:id/history ───────────────────────────────────────────────
// Returns the tier-change log for one person, newest first.
// Useful for displaying a person's discipleship progression over time.
router.get('/:id/history', (req, res) => {
  const rows = db.prepare(
    'SELECT * FROM tier_history WHERE person_id = ? ORDER BY changed_at DESC'
  ).all(req.params.id);
  res.json(rows.map((r) => ({ ...r, changed_at: toUTC(r.changed_at) })));
});

export default router;
