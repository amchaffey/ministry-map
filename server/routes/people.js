import { Router } from 'express';
import { randomUUID as uuid } from 'crypto';
import db from '../db/database.js';

const router = Router();

// Normalize DB row → camelCase for the client
const fmt = (row) => row && {
  id:          row.id,
  name:        row.name,
  gender:      row.gender,
  tier:        row.tier,
  groupId:     row.group_id ?? '',
  description: row.description ?? '',
  createdAt:   row.created_at,
  updatedAt:   row.updated_at,
};

// GET /api/people[?gender=guys|ladies][?tier=invest]
router.get('/', (req, res) => {
  let sql = 'SELECT * FROM people WHERE 1=1';
  const params = [];
  if (req.query.gender) { sql += ' AND gender = ?'; params.push(req.query.gender); }
  if (req.query.tier)   { sql += ' AND tier = ?';   params.push(req.query.tier);   }
  sql += ' ORDER BY name';
  res.json(db.prepare(sql).all(...params).map(fmt));
});

// POST /api/people
router.post('/', (req, res) => {
  const { name, gender, tier, groupId = '', description = '' } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: 'name required' });
  const id = uuid();
  db.prepare(
    `INSERT INTO people (id, name, gender, tier, group_id, description)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(id, name.trim(), gender, tier, groupId || null, description);
  res.status(201).json(fmt(db.prepare('SELECT * FROM people WHERE id = ?').get(id)));
});

// PUT /api/people/:id
router.put('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM people WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not found' });

  const { name, gender, tier, groupId, description } = req.body;

  // Log tier change if tier changed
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
    groupId !== undefined ? (groupId || null) : existing.group_id,
    description ?? existing.description,
    id,
  );

  res.json(fmt(db.prepare('SELECT * FROM people WHERE id = ?').get(id)));
});

// DELETE /api/people/:id
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM people WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

// GET /api/people/:id/history
router.get('/:id/history', (req, res) => {
  const rows = db.prepare(
    'SELECT * FROM tier_history WHERE person_id = ? ORDER BY changed_at DESC'
  ).all(req.params.id);
  res.json(rows);
});

export default router;
