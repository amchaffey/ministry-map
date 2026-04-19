/**
 * @file   index.js
 * @brief  Express HTTP server entry point — wires together all route modules
 *         and starts listening on port 3001.
 *
 * This is the backend equivalent of `main()`. It:
 *   1. Creates an Express application instance
 *   2. Registers global middleware (CORS, JSON body parsing)
 *   3. Mounts each domain router at its URL prefix
 *   4. Adds a catch-all error handler
 *   5. Binds to a port and begins accepting connections
 *
 * @architecture
 *   Browser / Vite dev proxy
 *       ↓  HTTP
 *   Express app (this file)
 *       ↓  delegates by URL prefix
 *   routes/people.js, groups.js, connections.js, actions.js, sessions.js
 *       ↓  SQL calls
 *   db/database.js → ministry.db
 *
 * In development, `npm run dev` starts this with `node --watch`, which
 * restarts the server automatically when any source file changes — similar
 * to `cargo watch` in the Rust ecosystem.
 */

import express              from 'express';
import cors                 from 'cors';
import { join, dirname }    from 'path';
import { fileURLToPath }    from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Each router module handles all CRUD operations for one domain entity.
import peopleRouter      from './routes/people.js';
import groupsRouter      from './routes/groups.js';
import connectionsRouter from './routes/connections.js';
import actionsRouter     from './routes/actions.js';
import sessionsRouter    from './routes/sessions.js';

const app  = express();
const PORT = process.env.PORT || 3001;

// Trust the reverse proxy (Fly.io) so req.ip reflects the real client IP
// from X-Forwarded-For, which the rate limiter in routes/sessions.js uses.
app.set('trust proxy', true);

// ── Global middleware ─────────────────────────────────────────────────────────
// Middleware functions run in order for every request before hitting a route.
// Think of them as a pipeline of interceptors — each calls `next()` to hand
// off to the next stage, or sends a response to short-circuit the chain.

// CORS: adds response headers that allow browsers on other origins (e.g.,
// the Vite dev server at :5173) to make fetch() calls to this server (:3001).
// Browsers enforce the Same-Origin Policy by default; CORS headers opt out.
app.use(cors());

// JSON body parser: reads the request body stream, parses it as JSON, and
// attaches the result to `req.body`. Without this, POST/PUT handlers would
// receive raw bytes. Equivalent to manually calling `serde_json::from_reader`
// on every request in a Rust HTTP handler.
app.use(express.json());

// ── Route mounting ────────────────────────────────────────────────────────────
// `app.use(prefix, router)` delegates any request whose URL starts with
// `prefix` to the given router. The router sees the path *without* the prefix
// (e.g., a request to /api/people/123 arrives at the people router as /123).
app.use('/api/people',      peopleRouter);
app.use('/api/groups',      groupsRouter);
app.use('/api/connections', connectionsRouter);
app.use('/api/actions',     actionsRouter);
app.use('/api/sessions',    sessionsRouter);

// Simple liveness check — useful for health monitoring or confirming the
// server is reachable before running scripts.
app.get('/api/health', (_req, res) => res.json({ ok: true }));

// ── Static file serving (production) ─────────────────────────────────────────
// In production the React client is pre-built to ../client/dist. Serve those
// files as static assets and fall back to index.html for any non-API route so
// that client-side routing works correctly. In development, Vite's dev server
// handles this instead.
if (process.env.NODE_ENV === 'production') {
  const clientDist = join(__dirname, '..', 'client', 'dist');
  app.use(express.static(clientDist));
  app.get('*', (_req, res) => res.sendFile(join(clientDist, 'index.html')));
}

// ── Error handler ─────────────────────────────────────────────────────────────
// A four-argument middleware `(err, req, res, next)` is Express's convention
// for a catch-all error handler. Any route that calls `next(err)` or throws
// inside an async handler (with proper wrapping) lands here.
// The leading underscore on `_req` and `_next` signals intentionally unused
// parameters — a common convention in JS (similar to `_` in Rust).
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

// ── Start listening ───────────────────────────────────────────────────────────
app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
