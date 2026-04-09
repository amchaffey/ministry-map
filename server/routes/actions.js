import { Router } from 'express';
import { randomUUID as uuid } from 'crypto';
import db from '../db/database.js';

const router = Router();

const fmt = (row) => row && {
  id:          row.id,
  personId:    row.person_id ?? '',
  text:        row.text,
  status:      row.status,
  dueDate:     row.due_date ?? '',
  createdBy:   row.created_by ?? '',
  createdAt:   row.created_at,
  completedAt: row.completed_at ?? null,
};

// GET /api/actions[?status=open][?person_id=uuid]
router.get('/', (req, res) => {
  let sql = 'SELECT * FROM action_items WHERE 1=1';
  const params = [];
  if (req.query.status)    { sql += ' AND status = ?';    params.push(req.query.status);    }
  if (req.query.person_id) { sql += ' AND person_id = ?'; params.push(req.query.person_id); }
  sql += ' ORDER BY created_at DESC';
  res.json(db.prepare(sql).all(...params).map(fmt));
});

// POST /api/actions
router.post('/', (req, res) => {
  const { personId = '', text, dueDate = '', createdBy = '' } = req.body;
  if (!text?.trim()) return res.status(400).json({ error: 'text required' });
  const id = uuid();
  db.prepare(
    `INSERT INTO action_items (id, person_id, text, due_date, created_by)
     VALUES (?, ?, ?, ?, ?)`
  ).run(id, personId || null, text.trim(), dueDate || null, createdBy);
  res.status(201).json(fmt(db.prepare('SELECT * FROM action_items WHERE id = ?').get(id)));
});

// PUT /api/actions/:id
router.put('/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT * FROM action_items WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'not found' });

  const { text, status, dueDate, personId } = req.body;
  const newStatus = status ?? existing.status;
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
    dueDate   !== undefined ? (dueDate || null) : existing.due_date,
    personId  !== undefined ? (personId || null) : existing.person_id,
    completedAt,
    id,
  );

  res.json(fmt(db.prepare('SELECT * FROM action_items WHERE id = ?').get(id)));
});

// DELETE /api/actions/:id
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM action_items WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

export default router;
