/**
 * @file   groups.js
 * @brief  Express router for D-Group CRUD operations.
 *
 * Mounted at `/api/groups` in server/index.js. Handles:
 *   GET    /     — list all groups (optionally filtered by gender)
 *   POST   /     — create a new D-Group
 *   PUT    /:id  — rename a group or change its gender
 *   DELETE /:id  — delete a group (sets group_id → NULL on its members)
 *
 * @architecture
 *   Groups are containers for people at the 'dgroup' tier. The DB schema
 *   uses ON DELETE SET NULL on people.group_id, so deleting a group
 *   automatically orphans its members (sets their group_id to NULL) rather
 *   than cascade-deleting them. The client mirrors this locally in App.jsx
 *   after a successful delete response.
 *
 *   Unlike other routers, groups rows are returned without a `fmt` transform
 *   because the column names in `groups` (id, name, gender, created_at) are
 *   already a clean API shape — no snake_case → camelCase translation needed.
 */

import { Router }             from 'express';
import { randomUUID as uuid } from 'crypto';
import db                     from '../db/database.js';

const router = Router();

// ── GET /api/groups ───────────────────────────────────────────────────────────
// Returns all groups, optionally filtered by gender query param.
// `WHERE gender = ?` with a parameterized value prevents SQL injection.
router.get('/', (req, res) => {
  let sql = 'SELECT * FROM groups';
  const params = [];
  if (req.query.gender) { sql += ' WHERE gender = ?'; params.push(req.query.gender); }
  sql += ' ORDER BY name';
  res.json(db.prepare(sql).all(...params));
});

// ── POST /api/groups ──────────────────────────────────────────────────────────
// `name?.trim()` — optional chaining: safely calls .trim() only if name is
// not null/undefined. Falsy check covers both undefined and empty string.
router.post('/', (req, res) => {
  const { name, gender } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'name required' });
  const id = uuid();
  db.prepare('INSERT INTO groups (id, name, gender) VALUES (?, ?, ?)').run(id, name.trim(), gender);
  res.status(201).json(db.prepare('SELECT * FROM groups WHERE id = ?').get(id));
});

// ── PUT /api/groups/:id ───────────────────────────────────────────────────────
// Partial update — `?? existing.field` retains the current value if the
// request body omits that field. Like `.unwrap_or(existing.field)` in Rust.
router.put('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM groups WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not found' });
  const { name, gender } = req.body;
  db.prepare('UPDATE groups SET name = ?, gender = ? WHERE id = ?').run(
    name   ?? existing.name,
    gender ?? existing.gender,
    id,
  );
  res.json(db.prepare('SELECT * FROM groups WHERE id = ?').get(id));
});

// ── DELETE /api/groups/:id ────────────────────────────────────────────────────
// The ON DELETE SET NULL constraint in schema.sql handles nulling group_id on
// all members automatically — no manual UPDATE needed here.
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM groups WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

export default router;
