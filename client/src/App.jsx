/**
 * @file   App.jsx
 * @brief  Root React component — owns all application state and top-level
 *         event handlers, rendering the header, tab bar, and active tab panel.
 *
 * This is the state management layer of the frontend. All shared data (people,
 * groups, connections, actions, sessions) lives here, and child components
 * receive it as props along with callback functions to request changes.
 *
 * @architecture
 *   App (state owner)
 *     ├── MapTab      — SVG canvas, drag-and-drop, connection drawing
 *     ├── PeopleTab   — tabular list with edit/delete
 *     ├── ActionsTab  — to-do list with add/toggle/delete
 *     └── SessionsTab — session lifecycle management and history
 *
 * Session state machine:
 *   activeSession: null   → no meeting in progress; map is blank
 *   activeSession: {...}  → meeting is recording; new connections/actions go here
 *   viewCtx: null         → normal mode (live data or blank)
 *   viewCtx: { mode:'view', session }  → map shows a past session (read-only)
 *   viewCtx: { mode:'edit', session }  → map shows a past session (editable)
 */

import { useState, useEffect, useCallback } from 'react';
import { api }                  from './api/index.js';
import MapTab                   from './components/MapTab.jsx';
import PeopleTab                from './components/PeopleTab.jsx';
import ActionsTab               from './components/ActionsTab.jsx';
import SessionsTab              from './components/SessionsTab.jsx';
import HelpTab                  from './components/HelpTab.jsx';
import { exportSessionPDF, exportMapPDF } from './utils/exportSessionPDF.js';

// ── Session label helper ──────────────────────────────────────────────────────
// Formats a session's started_at timestamp as "Sunday, April 6 at 2:30 PM".
// Used in the banner and header when viewing a past session.
function sessionLabel(session) {
  if (!session) return '';
  const d = new Date(session.startedAt);
  return d.toLocaleString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

export default function App() {
  // ── Core data state ───────────────────────────────────────────────────────
  const [people,      setPeople]      = useState([]);
  const [groups,      setGroups]      = useState([]);
  const [connections, setConnections] = useState([]);
  const [actions,     setActions]     = useState([]);
  const [tab,             setTab]             = useState('map');
  const [genderFilter,    setGenderFilter]    = useState('guys');
  const [loading,         setLoading]         = useState(true);
  const [error,           setError]           = useState(null);
  const [headerCollapsed, setHeaderCollapsed] = useState(false);
  const [sessionPassword, setSessionPassword] = useState(() => sessionStorage.getItem('sessionPassword'));

  // ── Session state ─────────────────────────────────────────────────────────
  // activeSession: the currently open meeting session (null if none).
  // sessions:      list of all sessions shown in the Sessions tab.
  // viewCtx:       when non-null, the map/actions show a past session instead
  //                of live data. { mode: 'view'|'edit', session: {...} }
  const [activeSession, setActiveSession] = useState(null);
  const [sessions,      setSessions]      = useState([]);
  const [viewCtx,       setViewCtx]       = useState(null);

  // ── Initial data load ─────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      api.people.list(),
      api.groups.list(),
      api.sessions.list(),
      api.sessions.active(),
    ])
      .then(async ([p, g, sess, active]) => {
        setPeople(p);
        setGroups(g);
        setSessions(sess);
        setActiveSession(active);

        // Load connections and actions scoped to the active session (if any).
        // An active session starts blank — connections only accumulate as the
        // meeting proceeds, so there may legitimately be zero here.
        if (active) {
          const [c, a] = await Promise.all([
            api.connections.list({ sessionId: active.id }),
            api.actions.list({ sessionId: active.id }),
          ]);
          setConnections(c);
          setActions(a);
        }
        // If no session is active, connections and actions stay empty (blank map).
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // ── Validate stored session password on mount ─────────────────────────────
  // Clears auth if the server rejects the stored password (e.g. it was changed).
  useEffect(() => {
    const stored = sessionStorage.getItem('sessionPassword');
    if (!stored) return;
    api.sessions.auth(stored).catch(() => {
      sessionStorage.removeItem('sessionPassword');
      setSessionPassword(null);
    });
  }, []);

  // ── Session-edit guard ────────────────────────────────────────────────────
  // Returns true when the user may make changes: either a live session is open,
  // or they are in edit mode on a past session.
  // Extracted as a helper so every mutation handler can call it identically.
  const requireSession = useCallback((activeSession, viewCtx) => {
    if (activeSession !== null || viewCtx?.mode === 'edit') return true;
    alert('Start a session before making changes.');
    return false;
  }, []);

  // ── People handlers ───────────────────────────────────────────────────────
  const handleAddPerson = useCallback(async (formData) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const person = await api.people.create(formData);
    setPeople((prev) => [...prev, person]);
  }, [activeSession, viewCtx, requireSession]);

  const handleUpdatePerson = useCallback(async (id, formData) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const updated = await api.people.update(id, formData);
    setPeople((prev) => prev.map((p) => (p.id === id ? updated : p)));
  }, [activeSession, viewCtx, requireSession]);

  const handleDeletePerson = useCallback(async (id) => {
    if (!requireSession(activeSession, viewCtx)) return;
    await api.people.remove(id);
    setPeople((prev) => prev.filter((p) => p.id !== id));
    setConnections((prev) => prev.filter((c) => c.source !== id && c.target !== id));
    setActions((prev) => prev.filter((a) => a.personId !== id));
  }, [activeSession, viewCtx, requireSession]);

  // Persists the new display order after a drag-and-drop reorder on the map.
  // `orderedIds` is the full personOrder array from MapTab after the drop.
  const handleReorderPeople = useCallback(async (orderedIds) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const orders = orderedIds.map((id, idx) => ({ id, displayOrder: idx }));
    await api.people.reorder(orders);
    setPeople((prev) => prev.map((p) => {
      const entry = orders.find((o) => o.id === p.id);
      return entry ? { ...p, displayOrder: entry.displayOrder } : p;
    }));
  }, [activeSession, viewCtx, requireSession]);

  // Moves a person to a new tier/group AND reorders display order in one step.
  // Applies an optimistic local update immediately so there is no intermediate
  // render where the person is in the new tier at the wrong position.
  // Both API calls fire concurrently after the state update.
  const handleMovePerson = useCallback(async (id, tierUpdate, orderedIds) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const orders = orderedIds.map((pid, idx) => ({ id: pid, displayOrder: idx }));
    // Optimistic update: apply tier change + new display order in one setState so
    // the layout jumps straight to the correct final state with no in-between render.
    setPeople((prev) => prev.map((p) => {
      const entry = orders.find((o) => o.id === p.id);
      const withOrder = entry ? { ...p, displayOrder: entry.displayOrder } : p;
      return p.id === id ? { ...withOrder, ...tierUpdate } : withOrder;
    }));
    // Persist both changes concurrently; the optimistic state is already correct.
    await Promise.all([
      api.people.update(id, tierUpdate),
      api.people.reorder(orders),
    ]);
  }, [activeSession, viewCtx, requireSession]);

  // ── Group handlers ────────────────────────────────────────────────────────
  const handleAddGroup = useCallback(async (formData) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const group = await api.groups.create(formData);
    setGroups((prev) => [...prev, group]);
  }, [activeSession, viewCtx, requireSession]);

  const handleRemoveGroup = useCallback(async (id) => {
    if (!requireSession(activeSession, viewCtx)) return;
    await api.groups.remove(id);
    setGroups((prev) => prev.filter((g) => g.id !== id));
    setPeople((prev) => prev.map((p) => (p.groupId === id ? { ...p, groupId: '' } : p)));
  }, [activeSession, viewCtx, requireSession]);

  const handleRenameGroup = useCallback(async (id, name) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const updated = await api.groups.update(id, { name });
    setGroups((prev) => prev.map((g) => (g.id === id ? updated : g)));
  }, [activeSession, viewCtx, requireSession]);

  // ── Connection handlers ───────────────────────────────────────────────────
  // `connections` and `people` are deps because this handler reads them directly.
  const handleConnect = useCallback(async (sourceId, targetId, type) => {
    const exists = connections.find(
      (c) => (c.source === sourceId && c.target === targetId) ||
             (c.source === targetId && c.target === sourceId),
    );
    if (exists) return;

    // Block connection creation unless a session is active or a past session is being edited.
    if (!activeSession && !viewCtx) {
      alert('Start a session before creating connections.');
      return;
    }

    // The session context determines where new connections are scoped:
    //   viewCtx.mode==='edit' → editing a past session
    //   activeSession         → live session in progress
    const sessionId = viewCtx?.session?.id ?? activeSession?.id ?? null;

    try {
      const conn = await api.connections.create({
        source: sourceId, target: targetId, type, sessionId,
      });
      setConnections((prev) => [...prev, conn]);

      if (type === 'planned') {
        const personA = people.find((p) => p.id === sourceId);
        const personB = people.find((p) => p.id === targetId);
        if (personA && personB) {
          const action = await api.actions.create({
            text:     `${personA.name} plans to connect with ${personB.name} over the next few weeks`,
            personId: sourceId,
            sessionId,
          });
          setActions((prev) => [...prev, action]);
        }
      }
    } catch (err) {
      if (!err.message.includes('already exists')) console.error(err);
    }
  }, [connections, people, activeSession, viewCtx]);

  const handleDisconnect = useCallback(async (id) => {
    if (!requireSession(activeSession, viewCtx)) return;
    await api.connections.remove(id);
    setConnections((prev) => prev.filter((c) => c.id !== id));
  }, [activeSession, viewCtx, requireSession]);

  // ── Action item handlers ──────────────────────────────────────────────────
  const handleAddAction = useCallback(async (formData) => {
    if (!requireSession(activeSession, viewCtx)) return;
    const sessionId = viewCtx?.session?.id ?? activeSession?.id ?? null;
    const action = await api.actions.create({ ...formData, sessionId });
    setActions((prev) => [...prev, action]);
  }, [activeSession, viewCtx, requireSession]);

  const handleToggleAction = useCallback(async (action) => {
    const newStatus = action.status === 'open' ? 'done' : 'open';
    const updated   = await api.actions.update(action.id, { status: newStatus });
    setActions((prev) => prev.map((a) => (a.id === action.id ? updated : a)));
  }, []);

  const handleDeleteAction = useCallback(async (id) => {
    await api.actions.remove(id);
    setActions((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const handleUpdateAction = useCallback(async (id, data) => {
    const updated = await api.actions.update(id, data);
    setActions((prev) => prev.map((a) => a.id === id ? updated : a));
  }, []);

  // ── Session handlers ──────────────────────────────────────────────────────
  const handleStartSession = useCallback(async ({ name = '' } = {}) => {
    try {
      const session = await api.sessions.start({ name, password: sessionPassword });
      setActiveSession(session);
      // New session starts blank — clear any previous live data.
      setConnections([]);
      setActions([]);
      // Refresh sessions list so the new session appears.
      setSessions(await api.sessions.list());
    } catch (err) {
      if (err.status === 401) {
        setSessionPassword(null);
        alert('Incorrect password — please unlock again.');
      } else {
        console.error('Start session failed:', err);
      }
    }
  }, [sessionPassword]);

  const handleCloseSession = useCallback(async () => {
    if (!activeSession) return;
    try {
      await api.sessions.close(activeSession.id);
      setActiveSession(null);
      setConnections([]);
      setActions([]);
      setSessions(await api.sessions.list());
    } catch (err) {
      console.error('Close session failed:', err);
    }
  }, [activeSession]);

  // Load a past session into the map for viewing or editing.
  // Fetches the full session detail (connections + actions) and sets viewCtx.
  const handleViewSession = useCallback(async (session, mode = 'view') => {
    try {
      const detail = await api.sessions.get(session.id);
      setConnections(detail.connections);
      setActions(detail.actions);
      setViewCtx({ mode, session: detail });
      setTab('map');  // jump to map so the session is immediately visible

      // Auto-add an edit note the moment the user enters edit mode.
      if (mode === 'edit') {
        const when = new Date().toLocaleString('en-US', {
          month: 'long', day: 'numeric', year: 'numeric',
          hour: 'numeric', minute: '2-digit',
        });
        await api.sessions.addNote(session.id, `Edited ${when}`);
        // Refresh sessions list to reflect updated edit history.
        setSessions(await api.sessions.list());
      }
    } catch (err) {
      console.error('Load session failed:', err);
    }
  }, []);

  const handleRenameSession = useCallback(async (id, name) => {
    try {
      const updated = await api.sessions.update(id, { name });
      setViewCtx((prev) => prev ? { ...prev, session: { ...prev.session, name: updated.name } } : prev);
      setSessions((prev) => prev.map((s) => s.id === id ? { ...s, name: updated.name } : s));
    } catch (err) {
      console.error('Rename failed:', err);
    }
  }, []);

  // Exit the view/edit overlay and return to live session data (or blank map).
  const handleExitView = useCallback(async () => {
    setViewCtx(null);
    setTab('sessions');
    if (activeSession) {
      const [c, a] = await Promise.all([
        api.connections.list({ sessionId: activeSession.id }),
        api.actions.list({ sessionId: activeSession.id }),
      ]);
      setConnections(c);
      setActions(a);
    } else {
      setConnections([]);
      setActions([]);
    }
  }, [activeSession]);

  const handleDeleteSession = useCallback(async (id) => {
    try {
      await api.sessions.remove(id, sessionPassword);
    } catch (err) {
      if (err.status === 401) { setSessionPassword(null); alert('Incorrect password — please unlock again.'); return; }
      throw err;
    }
    setSessions(await api.sessions.list());
    if (viewCtx?.session?.id === id) {
      setViewCtx(null);
      setConnections(activeSession ? await api.connections.list({ sessionId: activeSession.id }) : []);
      setActions(activeSession ? await api.actions.list({ sessionId: activeSession.id }) : []);
    }
  }, [viewCtx, activeSession, sessionPassword]);

  const handleDeleteSessions = useCallback(async (ids) => {
    try {
      await Promise.all(ids.map((id) => api.sessions.remove(id, sessionPassword)));
    } catch (err) {
      if (err.status === 401) { setSessionPassword(null); alert('Incorrect password — please unlock again.'); return; }
      throw err;
    }
    setSessions(await api.sessions.list());
    if (ids.includes(viewCtx?.session?.id)) {
      setViewCtx(null);
      setConnections(activeSession ? await api.connections.list({ sessionId: activeSession.id }) : []);
      setActions(activeSession ? await api.actions.list({ sessionId: activeSession.id }) : []);
    }
  }, [viewCtx, activeSession, sessionPassword]);

  const handleMerge = useCallback(async ({ name, sessionIds }) => {
    try {
      await api.sessions.merge({ name, sessionIds }, sessionPassword);
      setSessions(await api.sessions.list());
    } catch (err) {
      if (err.status === 401) { setSessionPassword(null); alert('Incorrect password — please unlock again.'); }
      else console.error('Merge failed:', err);
    }
  }, [sessionPassword]);

  const handleExport = useCallback(async (session) => {
    try {
      const full = await api.sessions.get(session.id);
      await exportSessionPDF(full, people, groups);
    } catch (err) {
      console.error('Export failed:', err);
      alert('PDF export failed. Please try again.');
    }
  }, [people, groups]);

  const handleExportMap = useCallback(async () => {
    try {
      await exportMapPDF(people, groups);
    } catch (err) {
      console.error('Map export failed:', err);
      alert('PDF export failed. Please try again.');
    }
  }, [people, groups]);

  // ── Loading / error states ────────────────────────────────────────────────
  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center',
                    height: '100vh', fontFamily: "'DM Sans',sans-serif", color: '#999' }}>
        Loading…
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center',
                    justifyContent: 'center', height: '100vh',
                    fontFamily: "'DM Sans',sans-serif", gap: 12 }}>
        <div style={{ color: '#c94545', fontWeight: 600 }}>Could not reach the server</div>
        <div style={{ color: '#999', fontSize: 13 }}>{error}</div>
        <div style={{ color: '#bbb', fontSize: 12 }}>Make sure the server is running: <code>npm run dev:server</code></div>
      </div>
    );
  }

  // ── Derived flags ─────────────────────────────────────────────────────────
  // readOnly is true when:
  //   - viewing (not editing) a past session, OR
  //   - no session is active at all (nothing to attach changes to).
  // This single flag is passed to all child tabs so they all disable their
  // edit controls consistently without each tab needing its own session check.
  const canEdit  = activeSession !== null || viewCtx?.mode === 'edit';
  const readOnly = !canEdit;

  const statusText = viewCtx
    ? `${viewCtx.mode === 'edit' ? 'Editing: ' : 'Viewing: '}${sessionLabel(viewCtx.session)}`
    : activeSession
      ? `Session in progress · started ${new Date(activeSession.startedAt)
          .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}`
      : 'No active session';

  return (
    <div style={{ fontFamily: "'DM Sans',sans-serif", background: '#faf8f5',
                  height: '100dvh', display: 'flex', flexDirection: 'column',
                  overflow: 'hidden', color: '#2a2520' }}>

      {headerCollapsed ? (
        /* ── Collapsed chrome: thin restore bar ── */
        <div style={{ background: '#2d6a5a', color: '#fff', display: 'flex',
                      alignItems: 'center', padding: '0 16px', height: 36, flexShrink: 0, gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 600, fontFamily: "'Newsreader',serif", flex: 1,
                         overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            Ministry Map
          </span>
          <span style={{ fontSize: 11, opacity: 0.7, overflow: 'hidden', textOverflow: 'ellipsis',
                         whiteSpace: 'nowrap', flex: 2 }}>
            {statusText}
          </span>
          <button onClick={() => setHeaderCollapsed(false)}
            style={{ background: 'rgba(255,255,255,0.15)', border: '1px solid rgba(255,255,255,0.3)',
                     color: '#fff', borderRadius: 6, cursor: 'pointer', padding: '2px 10px',
                     fontSize: 13, fontFamily: "'DM Sans',sans-serif", flexShrink: 0 }}>
            Show
          </button>
        </div>
      ) : (
        <>
          {/* ── Header ── */}
          <div style={{ background: '#2d6a5a', color: '#fff', padding: '14px 24px',
                        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        flexWrap: 'wrap', gap: 10, flexShrink: 0 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 21, fontFamily: "'Newsreader',serif",
                           fontWeight: 600, letterSpacing: '-0.02em' }}>
                Joy of Being — Ministry Map
              </h1>
              <span style={{ fontSize: 12, opacity: 0.7 }}>{statusText}</span>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              {/* Gender filter */}
              {['guys', 'ladies', 'all'].map((g) => (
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
                        background: '#fff', flexWrap: 'wrap', flexShrink: 0 }}>
            {[['map', 'Ministry Map'], ['people', 'People'], ['actions', 'Actions'], ['sessions', 'Sessions'], ['help', 'Help']].map(([k, l]) => (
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
            {/* Collapse chrome button — always visible in the tab bar */}
            <button onClick={() => setHeaderCollapsed(true)}
              title="Hide header"
              style={{ padding: '8px 14px', border: 'none', background: 'none',
                       cursor: 'pointer', color: '#bbb', fontSize: 12, lineHeight: 1 }}>
              Hide
            </button>
          </div>
        </>
      )}

      {/* ── Session view/edit banner ── */}
      {/* Shown when the app is rendering a past session instead of live data. */}
      {viewCtx && (
        <div style={{
          background: viewCtx.mode === 'edit' ? '#7a4e2d' : '#3a5f7a',
          color: '#fff', padding: '8px 24px',
          display: 'flex', alignItems: 'center', gap: 12, fontSize: 13,
          flexShrink: 0,
        }}>
          <span style={{ fontWeight: 600 }}>
            {viewCtx.mode === 'edit' ? 'EDIT MODE' : 'READ ONLY'}
          </span>
          <span style={{ opacity: 0.8 }}>·</span>
          <span>{sessionLabel(viewCtx.session)}</span>
          <div style={{ flex: 1 }} />

          <button
            onClick={handleExitView}
            style={{ padding: '4px 14px', borderRadius: 6, cursor: 'pointer', fontSize: 13,
                     border: '1px solid rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.15)',
                     color: '#fff', fontFamily: "'DM Sans',sans-serif" }}>
            Exit
          </button>
        </div>
      )}

      {/* ── Tab panels ── */}
      {/* MapTab needs overflow:hidden so it can fill the viewport and manage its own pan/zoom.
          All other tabs need overflow:auto so their content can scroll. */}
      <div style={{ flex: 1, overflow: tab === 'map' ? 'hidden' : 'auto' }}>
      {tab === 'map' && (
        <MapTab
          people={people}
          groups={groups}
          connections={connections}
          genderFilter={genderFilter}
          readOnly={readOnly}
          onConnect={handleConnect}
          onDisconnect={handleDisconnect}
          onUpdatePerson={handleUpdatePerson}
          onReorderPeople={handleReorderPeople}
          onMovePerson={handleMovePerson}
          onAddGroup={handleAddGroup}
          onRemoveGroup={handleRemoveGroup}
          onRenameGroup={handleRenameGroup}
          onExportMap={!activeSession && !viewCtx ? handleExportMap : undefined}
        />
      )}

      {tab === 'people' && (
        <PeopleTab
          people={people}
          groups={groups}
          connections={connections}
          genderFilter={genderFilter}
          readOnly={readOnly}
          onAdd={handleAddPerson}
          onUpdate={handleUpdatePerson}
          onDelete={handleDeletePerson}
        />
      )}

      {tab === 'actions' && (
        <ActionsTab
          actions={actions}
          people={people}
          readOnly={readOnly}
          onAdd={handleAddAction}
          onToggle={handleToggleAction}
          onUpdate={handleUpdateAction}
          onDelete={handleDeleteAction}
        />
      )}

      {tab === 'sessions' && (
        <SessionsTab
          sessions={sessions}
          activeSession={activeSession}
          viewCtx={viewCtx}
          isAuthenticated={sessionPassword !== null}
          onAuthenticate={async (pw) => {
            try {
              await api.sessions.auth(pw);
              sessionStorage.setItem('sessionPassword', pw);
              setSessionPassword(pw);
            } catch (err) {
              alert(err.status === 401 ? 'Incorrect password.' : 'Could not verify password. Try again.');
            }
          }}
          onDeauthenticate={() => {
            sessionStorage.removeItem('sessionPassword');
            setSessionPassword(null);
          }}
          onStart={handleStartSession}
          onClose={handleCloseSession}
          onView={(s) => handleViewSession(s, 'view')}
          onEdit={(s) => handleViewSession(s, 'edit')}
          onDelete={handleDeleteSession}
          onDeleteMultiple={handleDeleteSessions}
          onMerge={handleMerge}
          onExport={handleExport}
          onRename={handleRenameSession}
        />
      )}
      {tab === 'help' && <HelpTab />}
      </div>
    </div>
  );
}
