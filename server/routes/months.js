import { Router } from 'express';
import { randomUUID as uuid } from 'crypto';
import db from '../db/database.js';

const router = Router();

// GET /api/months — list all snapshots with summary
router.get('/', (req, res) => {
  const rows = db.prepare(
    'SELECT id, month_key, created_at FROM monthly_snapshots ORDER BY month_key DESC'
  ).all();
  res.json(rows);
});

// GET /api/months/:key — read-only snapshot for past month
router.get('/:key', (req, res) => {
  const row = db.prepare('SELECT * FROM monthly_snapshots WHERE month_key = ?').get(req.params.key);
  if (!row) return res.status(404).json({ error: 'snapshot not found' });
  res.json({ ...row, snapshot_data: JSON.parse(row.snapshot_data) });
});

// POST /api/months/close — snapshot current state and advance month key
router.post('/close', (req, res) => {
  const { monthKey } = req.body;
  if (!monthKey) return res.status(400).json({ error: 'monthKey required' });

  const snapshot = {
    people:      db.prepare('SELECT * FROM people').all(),
    connections: db.prepare('SELECT * FROM connections WHERE month_key = ?').all(monthKey),
    actions:     db.prepare('SELECT * FROM action_items').all(),
    groups:      db.prepare('SELECT * FROM groups').all(),
  };

  db.prepare(
    `INSERT OR REPLACE INTO monthly_snapshots (id, month_key, snapshot_data)
     VALUES (?, ?, ?)`
  ).run(uuid(), monthKey, JSON.stringify(snapshot));

  res.json({ ok: true, monthKey });
});

export default router;
