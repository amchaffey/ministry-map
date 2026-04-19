/**
 * @file   SessionsTab.jsx
 * @brief  Sessions tab — manage ministry meeting sessions and browse history.
 *
 * Displays the currently active session (if any) with a "Close Session" button,
 * a "Start New Session" button when idle, and a chronological list of all past
 * sessions with per-session connection and action item counts.
 *
 * Past sessions have "View" (read-only map) and "Edit" (editable map with
 * auto-audit note) buttons that load the session into the main map, plus a
 * delete button that unlinks its data without removing the underlying records.
 *
 * Stateless — all data and side effects flow through props from App.jsx.
 *
 * @param {Array}    sessions      - Full list of sessions (newest first)
 * @param {object}   activeSession - Currently open session, or null
 * @param {object}   viewCtx       - Current view context ({ mode, session }) or null
 * @param {function} onStart       - Start a new session
 * @param {function} onClose       - Close the active session
 * @param {function} onView        - Load a past session in read-only mode
 * @param {function} onEdit        - Load a past session in edit mode
 * @param {function} onDelete      - Delete a session permanently
 */

import { useState } from 'react';

// ── Shared style constants ────────────────────────────────────────────────────
const bp = { padding: '8px 20px', background: '#2d6a5a', color: '#fff', border: 'none',
             borderRadius: 8, fontSize: 14, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" };
const bDanger = { ...bp, background: '#c94545' };
const bSmall = { padding: '4px 12px', border: '1px solid #ddd', borderRadius: 6, fontSize: 13,
                 cursor: 'pointer', background: '#fff', fontFamily: "'DM Sans',sans-serif",
                 color: '#3a3530' };

// ── Date formatters ───────────────────────────────────────────────────────────
// `toLocaleString` with explicit options produces consistent output regardless
// of the user's locale settings. The server stores timestamps as ISO-8601 UTC
// strings; `new Date(str)` parses them correctly in all browsers.
function fmtDateTime(isoStr) {
  if (!isoStr) return '—';
  return new Date(isoStr).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

function fmtTime(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function fmtDuration(startStr, endStr) {
  if (!startStr || !endStr) return null;
  const ms = new Date(endStr) - new Date(startStr);
  const mins = Math.round(ms / 60000);
  if (mins < 60) return `${mins}m`;
  return `${Math.floor(mins / 60)}h ${mins % 60}m`;
}

export default function SessionsTab({ sessions, activeSession, viewCtx, isAuthenticated, onAuthenticate, onDeauthenticate, onStart, onClose, onView, onEdit, onDelete, onDeleteMultiple, onMerge, onExport, onRename }) {
  const [starting,     setStarting]     = useState(false);
  const [nameInput,    setNameInput]    = useState('');
  const [authInput,    setAuthInput]    = useState('');
  const [selectedIds,  setSelectedIds]  = useState(new Set());
  const [merging,      setMerging]      = useState(false);
  const [mergeName,    setMergeName]    = useState('');
  const [editingId,    setEditingId]    = useState(null);
  const [editingName,  setEditingName]  = useState('');

  const toggleSelect = (id) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });

  const handleMergeConfirm = () => {
    onMerge({ name: mergeName.trim(), sessionIds: [...selectedIds] });
    setMerging(false);
    setMergeName('');
    setSelectedIds(new Set());
  };

  const handleConfirm = () => {
    onStart({ name: nameInput.trim() });
    setStarting(false);
    setNameInput('');
  };

  const handleCancel = () => {
    setStarting(false);
    setNameInput('');
  };

  const handleUnlock = () => {
    onAuthenticate(authInput);
    setAuthInput('');
  };

  // Past sessions = all sessions that are closed (active session shown separately above).
  const pastSessions = sessions.filter((s) => s.status === 'closed');

  return (
    <div style={{ padding: 20, maxWidth: 800, margin: '0 auto' }}>

      {/* ── Auth box ────────────────────────────────────────────────────── */}
      {isAuthenticated ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                      background: '#edf7f2', border: '1px solid #a8d5c2', borderRadius: 10,
                      padding: '10px 16px', marginBottom: 16, gap: 12 }}>
          <span style={{ fontSize: 13, color: '#2d6a5a', fontWeight: 600 }}>
            ✓ Session management unlocked
          </span>
          <button onClick={onDeauthenticate}
            style={{ ...bSmall, fontSize: 12, color: '#888' }}>
            Lock
          </button>
        </div>
      ) : (
        <div style={{ background: '#fff', border: '1px solid #e8e4df', borderRadius: 10,
                      padding: '14px 16px', marginBottom: 16,
                      display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, color: '#888', marginRight: 4 }}>🔒</span>
          <span style={{ fontSize: 13, color: '#3a3530', fontWeight: 600, marginRight: 8 }}>
            Enter password to manage sessions
          </span>
          <input
            type="password"
            placeholder="Password"
            value={authInput}
            onChange={(e) => setAuthInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleUnlock(); }}
            style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #ccc',
                     fontSize: 13, width: 150, fontFamily: "'DM Sans',sans-serif" }}
          />
          <button onClick={handleUnlock} style={{ ...bp, padding: '6px 16px', fontSize: 13 }}>
            Unlock
          </button>
        </div>
      )}

      {/* ── Active session card ─────────────────────────────────────────── */}
      {activeSession ? (
        <div style={{ background: '#edf7f2', border: '2px solid #2d6a5a', borderRadius: 12,
                      padding: '20px 24px', marginBottom: 24 }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div>
              {/* Pulsing green dot to signal a live session */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%',
                               background: '#2d6a5a', boxShadow: '0 0 0 3px #a8d5c2' }} />
                <span style={{ fontWeight: 700, color: '#2d6a5a', fontSize: 15 }}>
                  {activeSession.name || 'Session in Progress'}
                </span>
              </div>
              <div style={{ fontSize: 14, color: '#3a3530', marginBottom: 4 }}>
                Started {fmtDateTime(activeSession.startedAt)}
              </div>
              <div style={{ fontSize: 12, color: '#888' }}>
                All connections and action items you create are being recorded to this session.
                Close the session when the meeting ends to archive it.
              </div>
            </div>
            <button
              onClick={() => { if (confirm('Close this session and archive all recorded data?')) onClose(); }}
              style={{ ...bDanger, whiteSpace: 'nowrap', flexShrink: 0 }}>
              Close Session
            </button>
          </div>
        </div>
      ) : (
        <div style={{ background: viewCtx ? '#faf8f5' : '#fff',
                      border: '1px solid #e8e4df', borderRadius: 12,
                      padding: '20px 24px', marginBottom: 24,
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>No session active</div>
            <div style={{ fontSize: 13, color: '#999' }}>
              {viewCtx
                ? 'Exit the current session view before starting a new session.'
                : isAuthenticated
                  ? 'Start a session to begin recording connections and action items for this meeting. The map will start blank and fill in as you record.'
                  : 'Unlock above to start a new session.'}
            </div>
          </div>
          {isAuthenticated && !viewCtx && (starting ? (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0, flexWrap: 'wrap' }}>
              <input
                autoFocus
                placeholder="Session name (e.g. Joe's D-Group)"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleConfirm(); if (e.key === 'Escape') handleCancel(); }}
                style={{ padding: '7px 12px', borderRadius: 6, border: '1px solid #ccc',
                         fontSize: 14, width: 260, fontFamily: "'DM Sans',sans-serif" }}
              />
              <button onClick={handleConfirm} style={{ ...bp, whiteSpace: 'nowrap' }}>Start</button>
              <button onClick={handleCancel} style={{ ...bSmall, whiteSpace: 'nowrap' }}>Cancel</button>
            </div>
          ) : (
            <button onClick={() => setStarting(true)} style={{ ...bp, whiteSpace: 'nowrap', flexShrink: 0 }}>
              Start Session
            </button>
          ))}
        </div>
      )}

      {/* ── Past sessions list ──────────────────────────────────────────── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
        <h2 style={{ margin: 0, fontFamily: "'Newsreader',serif", fontSize: 20 }}>
          Past Sessions
          {pastSessions.length > 0 && (
            <span style={{ marginLeft: 8, fontSize: 14, fontWeight: 400, color: '#999',
                           fontFamily: "'DM Sans',sans-serif" }}>
              ({pastSessions.length})
            </span>
          )}
        </h2>
      </div>

      {/* ── Merge/delete bar — shown when 2+ sessions are checked and unlocked ── */}
      {isAuthenticated && selectedIds.size >= 2 && (
        <div style={{ background: '#f0f7ff', border: '1px solid #b3d4f5', borderRadius: 10,
                      padding: '12px 16px', marginBottom: 12, display: 'flex',
                      alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 14, color: '#2a5a8a', fontWeight: 600 }}>
            {selectedIds.size} sessions selected
          </span>
          {merging ? (
            <>
              <input
                autoFocus
                placeholder="Name for merged session"
                value={mergeName}
                onChange={(e) => setMergeName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') handleMergeConfirm(); if (e.key === 'Escape') setMerging(false); }}
                style={{ padding: '6px 12px', borderRadius: 6, border: '1px solid #b3d4f5',
                         fontSize: 14, flex: 1, minWidth: 200, fontFamily: "'DM Sans',sans-serif" }}
              />
              <button onClick={handleMergeConfirm}
                style={{ ...bp, background: '#2a5a8a', whiteSpace: 'nowrap' }}>
                Merge
              </button>
              <button onClick={() => setMerging(false)} style={{ ...bSmall, whiteSpace: 'nowrap' }}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button onClick={() => setMerging(true)}
                style={{ ...bp, background: '#2a5a8a', whiteSpace: 'nowrap' }}>
                Merge Selected →
              </button>
              <button
                onClick={() => {
                  if (confirm(`Delete ${selectedIds.size} sessions? Their connections and action items will be unlinked but not deleted.`)) {
                    onDeleteMultiple([...selectedIds]);
                    setSelectedIds(new Set());
                  }
                }}
                style={{ ...bDanger, whiteSpace: 'nowrap' }}>
                Delete Selected
              </button>
              <button onClick={() => setSelectedIds(new Set())}
                style={{ ...bSmall, whiteSpace: 'nowrap' }}>
                Clear
              </button>
            </>
          )}
        </div>
      )}

      {pastSessions.length === 0 && (
        <div style={{ padding: 40, textAlign: 'center', color: '#bbb', background: '#fff',
                      borderRadius: 10, fontSize: 14 }}>
          No completed sessions yet.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {pastSessions.map((s) => {
          const isViewing  = viewCtx?.session?.id === s.id;
          const isSelected = selectedIds.has(s.id);
          const duration   = fmtDuration(s.startedAt, s.closedAt);

          return (
            <div key={s.id} style={{
              background: '#fff', borderRadius: 10, overflow: 'hidden',
              boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
              border: isSelected  ? '2px solid #2a5a8a'
                    : isViewing   ? '2px solid #2d6a5a'
                    : '1px solid #f0ede8',
            }}>
              <div style={{ padding: '12px 16px', display: 'flex', alignItems: 'center', gap: 12 }}>

                {/* Selection checkbox — only shown when unlocked and no active session */}
                {isAuthenticated && !activeSession && (
                  <input type="checkbox" checked={isSelected} onChange={() => toggleSelect(s.id)}
                    style={{ width: 16, height: 16, cursor: 'pointer', flexShrink: 0, accentColor: '#2a5a8a' }} />
                )}

                {/* Session date/time */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
                    {isAuthenticated && !activeSession && editingId === s.id ? (
                      <input
                        autoFocus
                        value={editingName}
                        onChange={(e) => setEditingName(e.target.value)}
                        onBlur={() => { onRename(s.id, editingName.trim()); setEditingId(null); }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') { onRename(s.id, editingName.trim()); setEditingId(null); }
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        style={{ fontWeight: 600, fontSize: 14, fontFamily: "'DM Sans',sans-serif",
                                 border: 'none', borderBottom: '1px dashed #ccc', outline: 'none',
                                 background: 'transparent', color: '#3a3530', width: 260 }}
                      />
                    ) : (
                      <span
                        onClick={isAuthenticated && !activeSession ? () => { setEditingId(s.id); setEditingName(s.name || ''); } : undefined}
                        style={{ cursor: isAuthenticated && !activeSession ? 'text' : 'default' }}>
                        {s.name || fmtDateTime(s.startedAt)}
                      </span>
                    )}
                    {duration && <span style={{ fontWeight: 400, color: '#999', fontSize: 13 }}>· {duration}</span>}
                  </div>
                  {s.name && (
                    <div style={{ fontSize: 12, color: '#aaa' }}>{fmtDateTime(s.startedAt)}</div>
                  )}
                  <div style={{ fontSize: 12, color: '#aaa', marginTop: 2 }}>
                    Closed {fmtTime(s.closedAt)}
                    {s.connCount > 0 && <span style={{ marginLeft: 8 }}>· {s.connCount} connection{s.connCount !== 1 ? 's' : ''}</span>}
                    {s.actionCount > 0 && <span style={{ marginLeft: 8 }}>· {s.actionCount} action{s.actionCount !== 1 ? 's' : ''}</span>}
                  </div>
                </div>

                {/* Action buttons — hidden while a session is active */}
                {!activeSession && (
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {isViewing ? (
                      <span style={{ fontSize: 12, color: '#2d6a5a', fontWeight: 600, padding: '4px 8px' }}>
                        {viewCtx.mode === 'edit' ? 'Editing' : 'Viewing'}
                      </span>
                    ) : (
                      <>
                        <button onClick={() => onView(s)} style={bSmall}>View</button>
                        {isAuthenticated && <button onClick={() => onEdit(s)} style={bSmall}>Edit</button>}
                      </>
                    )}
                    <button onClick={() => onExport(s)} style={bSmall}>Export PDF</button>
                    {isAuthenticated && (
                      <button
                        onClick={() => { if (confirm('Delete this session? Its connections and action items will be unlinked but not deleted.')) onDelete(s.id); }}
                        style={{ ...bSmall, color: '#c94545', borderColor: '#f5d0d0' }}>
                        Delete
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

