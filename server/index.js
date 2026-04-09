import express from 'express';
import cors from 'cors';
import peopleRouter     from './routes/people.js';
import groupsRouter     from './routes/groups.js';
import connectionsRouter from './routes/connections.js';
import actionsRouter    from './routes/actions.js';
import monthsRouter     from './routes/months.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json());

app.use('/api/people',      peopleRouter);
app.use('/api/groups',      groupsRouter);
app.use('/api/connections', connectionsRouter);
app.use('/api/actions',     actionsRouter);
app.use('/api/months',      monthsRouter);

app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Generic error handler
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
