import { Router } from 'express';
import { randomUUID as uuid } from 'crypto';
import db from '../db/database.js';

const router = Router();

const fmt = (row) => row && {
  id:        row.id,
  source:    row.source_id,
  target:    row.target_id,
  type:      row.type,
  monthKey:  row.month_key,
  note:      row.note ?? '',
  createdBy: row.created_by ?? '',
  createdAt: row.created_at,
};

// GET /api/connections?month=2026-04
router.get('/', (req, res) => {
  const { month } = req.query;
  if (!month) return res.status(400).json({ error: 'month query param required (e.g. 2026-04)' });
  const rows = db.prepare('SELECT * FROM connections WHERE month_key = ?').all(month);
  res.json(rows.map(fmt));
});

// POST /api/connections
router.post('/', (req, res) => {
  const { source, target, type = 'established', monthKey, note = '', createdBy = '' } = req.body;
  if (!source || !target || !monthKey) {
    return res.status(400).json({ error: 'source, target, monthKey required' });
  }
  if (source === target) return res.status(400).json({ error: 'cannot connect person to themselves' });

  // Normalise so smaller id is always source — keeps the UNIQUE constraint symmetric
  const [s, t] = source < target ? [source, target] : [target, source];

  const id = uuid();
  try {
    db.prepare(
      `INSERT INTO connections (id, source_id, target_id, type, month_key, note, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, s, t, type, monthKey, note, createdBy);
  } catch (err) {
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'connection already exists for this month' });
    }
    throw err;
  }

  res.status(201).json(fmt(db.prepare('SELECT * FROM connections WHERE id = ?').get(id)));
});

// DELETE /api/connections/:id
router.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM connections WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not found' });
  res.json({ ok: true });
});

export default router;
