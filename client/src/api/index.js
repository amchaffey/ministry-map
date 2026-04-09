const BASE = '/api';

async function req(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body:    body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? `${method} ${path} failed`);
  return data;
}

const get    = (path)        => req('GET',    path);
const post   = (path, body)  => req('POST',   path, body);
const put    = (path, body)  => req('PUT',    path, body);
const del    = (path)        => req('DELETE', path);

export const api = {
  people: {
    list:    (params = {}) => get(`/people?${new URLSearchParams(params)}`),
    create:  (data)        => post('/people', data),
    update:  (id, data)    => put(`/people/${id}`, data),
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
    list:   (month)  => get(`/connections?month=${month}`),
    create: (data)   => post('/connections', data),
    remove: (id)     => del(`/connections/${id}`),
  },
  actions: {
    list:   (params = {}) => get(`/actions?${new URLSearchParams(params)}`),
    create: (data)        => post('/actions', data),
    update: (id, data)    => put(`/actions/${id}`, data),
    remove: (id)          => del(`/actions/${id}`),
  },
  months: {
    list:  ()        => get('/months'),
    get:   (key)     => get(`/months/${key}`),
    close: (monthKey) => post('/months/close', { monthKey }),
  },
};
