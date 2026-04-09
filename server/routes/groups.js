import { Router } from 'express';
import { randomUUID as uuid } from 'crypto';
import db from '../db/database.js';

const router = Router();

// GET /api/groups[?gender=guys|ladies]
router.get('/', (req, res) => {
  let sql = 'SELECT * FROM groups';
  const params = [];
  if (req.query.gender) { sql += ' WHERE gender = ?'; params.push(req.query.gender); }
  sql += ' ORDER BY name';
  res.json(db.prepare(sql).all(...params));
});

// POST /api/groups
router.post('/', (req, res) => {
  const { name, gender } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'name required' });
  const id = uuid();
  db.prepare('INSERT INTO groups (id, name, gender) VALUES (?, ?, ?)').run(id, name.trim(), gender);
  res.status(201).json(db.prepare('SELECT * FROM groups WHERE id = ?').get(id));
});

// PUT /api/groups/:id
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

// DELETE /api/groups/:id — cascades group_id → NULL on people
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM groups WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

export default router;
