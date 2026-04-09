import { useState, useEffect, useCallback } from 'react';
import { api } from './api/index.js';
import MapTab     from './components/MapTab.jsx';
import PeopleTab  from './components/PeopleTab.jsx';
import ActionsTab from './components/ActionsTab.jsx';

const now      = new Date();
const MONTH_KEY   = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const MONTH_LABEL = now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

export default function App() {
  const [people,      setPeople]      = useState([]);
  const [groups,      setGroups]      = useState([]);
  const [connections, setConnections] = useState([]);
  const [actions,     setActions]     = useState([]);
  const [tab,         setTab]         = useState('map');
  const [genderFilter, setGenderFilter] = useState('all');
  const [loading,     setLoading]     = useState(true);
  const [error,       setError]       = useState(null);

  // ── Initial load ──────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      api.people.list(),
      api.groups.list(),
      api.connections.list(MONTH_KEY),
      api.actions.list(),
    ])
      .then(([p, g, c, a]) => {
        setPeople(p);
        setGroups(g);
        setConnections(c);
        setActions(a);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // ── People ────────────────────────────────────────────────────
  const handleAddPerson = useCallback(async (formData) => {
    const person = await api.people.create(formData);
    setPeople((prev) => [...prev, person]);
  }, []);

  const handleUpdatePerson = useCallback(async (id, formData) => {
    const updated = await api.people.update(id, formData);
    setPeople((prev) => prev.map((p) => (p.id === id ? updated : p)));
  }, []);

  const handleDeletePerson = useCallback(async (id) => {
    await api.people.remove(id);
    setPeople((prev) => prev.filter((p) => p.id !== id));
    setConnections((prev) => prev.filter((c) => c.source !== id && c.target !== id));
    setActions((prev) => prev.filter((a) => a.personId !== id));
  }, []);

  // ── Groups ────────────────────────────────────────────────────
  const handleAddGroup = useCallback(async (formData) => {
    const group = await api.groups.create(formData);
    setGroups((prev) => [...prev, group]);
  }, []);

  const handleRemoveGroup = useCallback(async (id) => {
    await api.groups.remove(id);
    setGroups((prev) => prev.filter((g) => g.id !== id));
    // Server sets group_id → NULL on people; mirror locally
    setPeople((prev) => prev.map((p) => (p.groupId === id ? { ...p, groupId: '' } : p)));
  }, []);

  // ── Connections ───────────────────────────────────────────────
  const handleConnect = useCallback(async (sourceId, targetId, type) => {
    const exists = connections.find(
      (c) => (c.source === sourceId && c.target === targetId) ||
             (c.source === targetId && c.target === sourceId),
    );
    if (exists) return;
    try {
      const conn = await api.connections.create({ source: sourceId, target: targetId, type, monthKey: MONTH_KEY });
      setConnections((prev) => [...prev, conn]);

      if (type === 'planned') {
        const personA = people.find((p) => p.id === sourceId);
        const personB = people.find((p) => p.id === targetId);
        if (personA && personB) {
          const action = await api.actions.create({
            text: `${personA.name} plans to connect with ${personB.name} over the next few weeks`,
            personId: sourceId,
          });
          setActions((prev) => [...prev, action]);
        }
      }
    } catch (err) {
      if (!err.message.includes('already exists')) console.error(err);
    }
  }, [connections, people]);

  const handleDisconnect = useCallback(async (id) => {
    await api.connections.remove(id);
    setConnections((prev) => prev.filter((c) => c.id !== id));
  }, []);

  // ── Actions ───────────────────────────────────────────────────
  const handleAddAction = useCallback(async (formData) => {
    const action = await api.actions.create(formData);
    setActions((prev) => [...prev, action]);
  }, []);

  const handleToggleAction = useCallback(async (action) => {
    const newStatus = action.status === 'open' ? 'done' : 'open';
    const updated   = await api.actions.update(action.id, { status: newStatus });
    setActions((prev) => prev.map((a) => (a.id === action.id ? updated : a)));
  }, []);

  const handleDeleteAction = useCallback(async (id) => {
    await api.actions.remove(id);
    setActions((prev) => prev.filter((a) => a.id !== id));
  }, []);

  // ── Render ────────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh',
                    fontFamily: "'DM Sans',sans-serif", color: '#999' }}>
        Loading…
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
                    height: '100vh', fontFamily: "'DM Sans',sans-serif", gap: 12 }}>
        <div style={{ color: '#c94545', fontWeight: 600 }}>Could not reach the server</div>
        <div style={{ color: '#999', fontSize: 13 }}>{error}</div>
        <div style={{ color: '#bbb', fontSize: 12 }}>Make sure the server is running: <code>npm run dev:server</code></div>
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: '#faf8f5', minHeight: '100vh', color: '#2a2520' }}>
      {/* ── Header ── */}
      <div style={{ background: '#2d6a5a', color: '#fff', padding: '14px 24px',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 21, fontFamily: "'Newsreader',serif",
                       fontWeight: 600, letterSpacing: '-0.02em' }}>
            Joy of Being — Ministry Map
          </h1>
          <span style={{ fontSize: 12, opacity: 0.7 }}>{MONTH_LABEL}</span>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          {['all', 'guys', 'ladies'].map((g) => (
            <button key={g} onClick={() => setGenderFilter(g)}
              style={{ padding: '3px 14px', borderRadius: 20, cursor: 'pointer',
                       fontFamily: "'DM Sans',sans-serif", fontSize: 13,
                       border: '1px solid rgba(255,255,255,0.3)',
                       background: genderFilter === g ? 'rgba(255,255,255,0.2)' : 'transparent',
                       color: '#fff' }}>
              {g === 'all' ? 'All' : g[0].toUpperCase() + g.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* ── Tab bar ── */}
      <div style={{ display: 'flex', gap: 0, borderBottom: '2px solid #e8e4df',
                    background: '#fff', flexWrap: 'wrap' }}>
        {[['map', 'Ministry Map'], ['people', 'People'], ['actions', 'Actions']].map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)}
            style={{ padding: '11px 22px', border: 'none', cursor: 'pointer',
                     fontFamily: "'DM Sans',sans-serif", fontSize: 14, marginBottom: -2,
                     borderBottom: tab === k ? '2px solid #2d6a5a' : '2px solid transparent',
                     background: 'none',
                     color: tab === k ? '#2d6a5a' : '#999',
                     fontWeight: tab === k ? 600 : 400 }}>
            {l}
          </button>
        ))}
        <div style={{ flex: 1 }} />
        <div style={{ padding: '8px 16px', fontSize: 12, color: '#999',
                      display: 'flex', alignItems: 'center', gap: 10 }}>
          {people.length} people · {connections.length} connections
        </div>
      </div>

      {/* ── Tab panels ── */}
      {tab === 'map' && (
        <MapTab
          people={people}
          groups={groups}
          connections={connections}
          genderFilter={genderFilter}
          monthLabel={MONTH_LABEL}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onUpdatePerson={handleUpdatePerson}
          onAddGroup={handleAddGroup}
          onRemoveGroup={handleRemoveGroup}
        />
      )}

      {tab === 'people' && (
        <PeopleTab
          people={people}
          groups={groups}
          connections={connections}
          genderFilter={genderFilter}
          onAdd={handleAddPerson}
          onUpdate={handleUpdatePerson}
          onDelete={handleDeletePerson}
        />
      )}

      {tab === 'actions' && (
        <ActionsTab
          actions={actions}
          people={people}
          onAdd={handleAddAction}
          onToggle={handleToggleAction}
          onDelete={handleDeleteAction}
        />
      )}
    </div>
  );
}
