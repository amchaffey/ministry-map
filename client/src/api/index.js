/**
 * @file   index.js
 * @brief  Typed fetch wrappers that form the client-side API layer.
 *
 * This module is the only place in the frontend that makes HTTP requests.
 * All components import from here rather than calling `fetch()` directly,
 * which centralises error handling and keeps components free of networking
 * concerns — a clean separation analogous to putting I/O at the edges of a
 * Rust program and keeping business logic pure.
 *
 * @architecture
 *   Components → api.people.list() → req() → fetch() → Express server
 *
 *   The Vite dev server proxies `/api/*` to `http://localhost:3001` (see
 *   vite.config.js), so no absolute URLs or CORS configuration is needed in
 *   development. In production, the same proxy would be handled by nginx or
 *   a reverse proxy in front of both the static files and the API server.
 */

const BASE = '/api';

/**
 * Core fetch wrapper. All HTTP methods funnel through here.
 *
 * `async` functions return a Promise — callers use `await` to get the
 * resolved value. If the server returns a non-2xx status, we throw an Error
 * with the server's error message so callers can catch it normally.
 *
 * `body ? JSON.stringify(body) : undefined` — the ternary avoids sending a
 * `Content-Type: application/json` header on GET/DELETE requests that have
 * no body, which would confuse some servers.
 *
 * @param {string} method  - HTTP verb ('GET', 'POST', etc.)
 * @param {string} path    - Path relative to /api (e.g. '/people/123')
 * @param {object} [body]  - Optional request payload (serialized to JSON)
 * @returns {Promise<any>}   Parsed JSON response body
 */
async function req(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body:    body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  // `res.ok` is true for 2xx status codes. We extract the server's error
  // message from the JSON body when available, otherwise fall back to a
  // generic description. Throwing here means callers get a rejected Promise,
  // which propagates naturally through `await` chains.
  if (!res.ok) {
    const err = new Error(data.error ?? `${method} ${path} failed`);
    err.status = res.status;
    throw err;
  }
  return data;
}

const get   = (path)       => req('GET',    path);
const post  = (path, body) => req('POST',   path, body);
const put   = (path, body) => req('PUT',    path, body);
const patch = (path, body) => req('PATCH',  path, body);
const del   = (path, body) => req('DELETE', path, body);

/**
 * The public API surface. Each property groups operations for one domain
 * entity. Components destructure what they need:
 *   import { api } from './api/index.js';
 *   const people = await api.people.list();
 *
 * `params = {}` default — `new URLSearchParams({})` produces an empty string,
 * so the default is a no-op that works without special-casing.
 */
export const api = {
  people: {
    list:    (params = {}) => get(`/people?${new URLSearchParams(params)}`),
    create:  (data)        => post('/people', data),
    update:  (id, data)    => put(`/people/${id}`, data),
    reorder: (orders)      => patch('/people/reorder', { orders }),
    remove:  (id)          => del(`/people/${id}`),
    history: (id)          => get(`/people/${id}/history`),
  },
  groups: {
    list:   (params = {}) => get(`/groups?${new URLSearchParams(params)}`),
    create: (data)        => post('/groups', data),
    update: (id, data)    => put(`/groups/${id}`, data),
    remove: (id)          => del(`/groups/${id}`),
  },
  connections: {
    // Connections are session-scoped — `list` requires a sessionId.
    list:   ({ sessionId }) => get(`/connections?${new URLSearchParams({ session_id: sessionId })}`),
    create: (data)          => post('/connections', data),
    remove: (id)            => del(`/connections/${id}`),
  },
  actions: {
    list:   ({ sessionId, ...rest } = {}) => get(`/actions?${new URLSearchParams({ ...(sessionId ? { session_id: sessionId } : {}), ...rest })}`),
    create: (data)        => post('/actions', data),
    update: (id, data)    => put(`/actions/${id}`, data),
    remove: (id)          => del(`/actions/${id}`),
  },
  sessions: {
    list:   ()         => get('/sessions'),
    active: ()         => get('/sessions/active'),
    get:    (id)       => get(`/sessions/${id}`),
    auth:   (password) => post('/sessions/auth', { password }),
    start:  (data)     => post('/sessions', data),
    merge:  (data, password)     => post('/sessions/merge', { ...data, password }),
    update: (id, data)           => put(`/sessions/${id}`, data),
    close:  (id)                 => put(`/sessions/${id}`, { status: 'closed' }),
    addNote:(id, note)           => post(`/sessions/${id}/note`, { note }),
    remove: (id, password)       => del(`/sessions/${id}`, { password }),
  },
};
