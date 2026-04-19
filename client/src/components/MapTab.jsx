/**
 * @file   MapTab.jsx
 * @brief  Interactive SVG ministry map — the primary view of the application.
 *
 * Renders all people as draggable icon nodes arranged in tier rows and D-Group
 * boxes, with curved connection lines between them. Supports:
 *   - Click-to-select a person, then click another to draw a connection
 *   - Click the selected person again to deselect
 *   - Drag-and-drop to move people between tiers and D-Groups
 *   - Per-tier Reorder mode: click a person to select them, then use the ◀/▶
 *     arrow buttons (or keyboard arrow keys) to shift them left or right
 *   - Pan and zoom the entire canvas via d3-zoom
 *   - A side panel showing connections for the selected person, or an
 *     "unconnected people" list when nothing is selected
 *
 * @architecture
 *   This is the most complex component in the codebase. Key subsystems:
 *
 *   1. Layout (`useMemo`) — pure function that computes (x,y) positions for
 *      every person and zone bounding boxes from props + personOrder state.
 *      Recomputes whenever people, groups, filter, width, or order changes.
 *
 *   2. d3-zoom — attached to the SVG element via a `useEffect`. Handles
 *      pan and zoom by updating a CSS transform on the inner <g> element.
 *      Filtered to ignore mousedown on `.person-node` elements so drag and
 *      zoom don't fight each other.
 *
 *   3. Drag system — uses a combination of React state (dragState) and
 *      window-level mousemove/mouseup listeners (added/removed via useEffect
 *      when dragging starts/stops). The `live` ref bundle avoids stale
 *      closures: values needed inside the global handlers are stored in a ref
 *      that is updated on every render, so handlers always see current data.
 *
 *   4. Click vs drag disambiguation — `hasDragMoved` ref tracks whether the
 *      mouse moved more than DRAG_THRESHOLD px. `skipNextClick` ref tells the
 *      onClick handler to ignore the click that fires after a drag mouseup.
 *
 *   5. Person ordering — `personOrder` (array of IDs) is derived from the
 *      server-side `displayOrder` field on each person, so order is shared
 *      across devices. Cross-tier drags and in-tier arrow reorders both update
 *      it via `onReorderPeople` / `onMovePerson`.
 */

import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import * as d3        from 'd3';
import { GuyIcon, GalIcon } from './Icons.jsx';
import Modal          from './Modal.jsx';
import PersonForm     from './PersonForm.jsx';
import { TIERS, connColor } from '../../../shared/types.js';
import { computeMapLayout, PAD, PH } from '../utils/mapLayout.js';

// ── Layout constants ──────────────────────────────────────────────────────────
// PAD and PH are imported from utils/mapLayout.js so the PDF export utility can
// share the same values. DRAG_THRESHOLD stays local — only MapTab needs it.
const DRAG_THRESHOLD = 5; // pixels of movement before a mousedown becomes a drag

// Reusable button style objects — module-scope so they aren't reallocated each render.
const bp = { padding: '8px 20px', background: '#2d6a5a', color: '#fff', border: 'none',
             borderRadius: 8, fontSize: 14, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" };
const bs = { ...bp, background: '#e8e4df', color: '#3a3530' };
const BLANK = { name: '', gender: 'guys', tier: 'invest', description: '', groupId: '' };

export default function MapTab({
  people, groups, connections,
  genderFilter,
  readOnly = false,
  onConnect, onDisconnect,
  onUpdatePerson, onReorderPeople, onMovePerson,
  onAddGroup, onRemoveGroup, onRenameGroup,
  onExportMap,
}) {
  // ── Refs ────────────────────────────────────────────────────────────────────
  // `useRef` stores a mutable value that persists across renders without
  // triggering re-renders when changed — like a raw pointer stored in a struct
  // field. Used here for DOM nodes (svgWrap, svgRef) and mutable bookkeeping
  // values (hasDragMoved, skipNextClick, live, zonesRef).
  const svgWrap = useRef();  // the outer <div> wrapper (for ResizeObserver)
  const svgRef  = useRef();  // the <svg> element (for d3-zoom attachment)

  // ── React state ─────────────────────────────────────────────────────────────
  const [svgW,         setSvgW]         = useState(900);
  const [svgContainerH, setSvgContainerH] = useState(600);
  const [selectedId,   setSelectedId]   = useState(null);
  const [connectMode,  setConnectMode]  = useState('established');
  const [showGroupMgr, setShowGroupMgr] = useState(false);
  const [editTarget,   setEditTarget]   = useState(null);
  const [form,         setForm]         = useState(BLANK);
  const [newGroupName,    setNewGroupName]    = useState('');
  const [newGroupGender,  setNewGroupGender]  = useState('guys');
  const [showLines,       setShowLines]       = useState(false);
  const [editingGroupId,  setEditingGroupId]  = useState(null);
  const [editingGroupName, setEditingGroupName] = useState('');

  // ── Drag state ──────────────────────────────────────────────────────────────
  // dragState holds { personId, startCX, startCY, curCX, curCY } while a drag
  // is in progress, or null when idle. It drives the ghost icon position and
  // the drop-zone highlight. Using React state here (not a ref) because changes
  // to it need to trigger re-renders (to move the ghost icon and highlight zones).
  const [dragState,        setDragState]        = useState(null);
  const [hoverZone,        setHoverZone]        = useState(null);
  const [panelCollapsed,   setPanelCollapsed]   = useState(false);
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);
  // When non-null, the map is in reorder mode for that tier.
  const [reorderTier,         setReorderTier]         = useState(null);
  // Person selected in reorder mode (shows left/right arrow buttons).
  const [reorderSelectedId,   setReorderSelectedId]   = useState(null);

  // Refs for drag bookkeeping that must NOT trigger re-renders when changed:
  const hasDragMoved  = useRef(false);  // true once mouse moves > DRAG_THRESHOLD px
  const skipNextClick = useRef(false);  // set after a drag-end to consume the trailing click

  // ── Person display ordering ─────────────────────────────────────────────────
  // personOrder is derived from the server-side displayOrder field on each person.
  // Derived from the server-side displayOrder field so order is shared across devices.
  // Recomputes whenever the people prop changes (e.g. after a reorder API call).
  const personOrder = useMemo(
    () => [...people].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0)).map((p) => p.id),
    [people],
  );

  // ── Live ref bundle (stale closure prevention) ──────────────────────────────
  // The global drag mousemove/mouseup handlers are registered inside a useEffect
  // that only re-runs when `isDraggingActive` changes (not on every render).
  // If those handlers closed over state variables directly, they would capture
  // stale values from the render in which the effect ran.
  //
  // Solution: bundle all values the handlers need into a single ref (`live`),
  // and update it on every render via a separate effect with no dependency array.
  // The handlers then read `live.current` at call time, always getting the
  // latest values — like passing a pointer to a shared struct rather than
  // capturing values by copy.
  const live = useRef({});
  useEffect(() => {
    live.current = { people, personOrder, selectedId, connectMode, onReorderPeople, onMovePerson, reorderTier, reorderSelectedId, genderFilter };
  }); // no dependency array = runs after every render


  const zonesRef = useRef([]); // drop-zone bounding boxes, kept in sync with layout

  // ── SVG container width ─────────────────────────────────────────────────────
  // ResizeObserver fires whenever the container div changes size (e.g., window
  // resize, sidebar opening). We update svgW state so the layout recomputes.
  // The cleanup function returned from useEffect disconnects the observer when
  // the component unmounts — like a Drop impl / RAII guard in Rust.
  useEffect(() => {
    if (!svgWrap.current) return;
    const measure = () => {
      setSvgW(svgWrap.current.clientWidth || 900);
      setSvgContainerH(svgWrap.current.clientHeight || 600);
    };
    const ro = new ResizeObserver(measure);
    ro.observe(svgWrap.current);
    measure();
    return () => ro.disconnect();
  }, []);

  // ── d3 pan/zoom ─────────────────────────────────────────────────────────────
  // d3.zoom() is an imperative library that attaches pointer event listeners
  // directly to the SVG DOM element. We integrate it with React via useEffect,
  // which runs after the SVG is in the DOM. The zoom transform is applied to
  // the inner `.pan-group` <g> as a CSS/SVG transform attribute.
  //
  // The `.filter()` call excludes mousedown events on `.person-node` elements,
  // so pressing on a person icon starts a drag rather than a pan.
  useEffect(() => {
    if (!svgRef.current) return;
    const svg  = d3.select(svgRef.current);
    const g    = svg.select('.pan-group');
    const zoom = d3.zoom()
      .scaleExtent([0.35, 2.5])
      .filter((event) => !event.target.closest?.('.person-node'))
      .on('zoom', (e) => g.attr('transform', e.transform));
    svg.call(zoom);
    // Cleanup: remove all zoom-related event listeners when this effect reruns
    // or the component unmounts.
    return () => svg.on('.zoom', null);
  }, []);

  // ── Connection count helper ─────────────────────────────────────────────────
  // `useCallback` with `[connections]` dep — a new function is only created
  // when connections changes, so child components receiving `cc` as a prop
  // won't re-render unnecessarily.
  const cc = useCallback(
    (pid) => connections.filter((c) => c.type === 'established' && (c.source === pid || c.target === pid)).length,
    [connections],
  );

  // ── Layout computation ──────────────────────────────────────────────────────
  // `useMemo` caches this expensive calculation — like a lazy-evaluated field
  // that only recomputes when its inputs change. Returns an object with:
  //   pos: { [personId]: {x, y}, ['__box_<groupId>']: {x,y,w,h,name}, ['__tier_<name>']: {y,rows} }
  //   height: total SVG height needed
  const layout = useMemo(
    () => computeMapLayout(people, groups, genderFilter, svgW, personOrder),
    [people, groups, genderFilter, svgW, personOrder],
  );

  // Keep zonesRef in sync with the latest layout so drag handlers can read it.
  useEffect(() => {
    const result = [];
    Object.keys(layout.pos).filter((k) => k.startsWith('__box_')).forEach((k) => {
      const b       = layout.pos[k];
      const groupId = k === '__box_unassigned' ? null : k.replace('__box_', '');
      result.push({ type: 'dgroup', tier: 'dgroup', groupId, x: b.x, y: b.y, w: b.w, h: b.h });
    });
    Object.keys(layout.pos).filter((k) => k.startsWith('__tier_')).forEach((k) => {
      const tier = k.replace('__tier_', '');
      const t    = layout.pos[k];
      result.push({ type: 'tier', tier, groupId: null, x: PAD, y: t.y, w: svgW - PAD * 2, h: t.rows * PH + 26 });
    });
    zonesRef.current = result;
  }, [layout, svgW]);

  // ── Coordinate helpers ──────────────────────────────────────────────────────

  /**
   * Converts a client (viewport) coordinate to SVG canvas coordinates,
   * accounting for the current d3-zoom pan/zoom transform.
   * d3.zoomTransform(element) returns the current transform; `.invert([x,y])`
   * maps from screen space back to SVG space — like multiplying by an inverse
   * transform matrix.
   */
  const clientToSVG = useCallback((cx, cy) => {
    if (!svgRef.current) return [0, 0];
    const rect      = svgRef.current.getBoundingClientRect();
    const transform = d3.zoomTransform(svgRef.current);
    return transform.invert([cx - rect.left, cy - rect.top]);
  }, []);

  /** Returns the drop zone that contains SVG point (sx, sy), or null. */
  const findZone = useCallback((sx, sy) =>
    zonesRef.current.find((z) => sx >= z.x && sx <= z.x + z.w && sy >= z.y && sy <= z.y + z.h) || null,
  []);

  // ── Global drag event handlers ──────────────────────────────────────────────
  // Registered on `window` while dragging so the drag continues even if the
  // mouse leaves the SVG element. The effect depends only on `isDraggingActive`
  // (a boolean derived from dragState) — not on dragState itself — to avoid
  // re-registering listeners on every cursor move update.
  const isDraggingActive = dragState !== null;
  useEffect(() => {
    if (!isDraggingActive) return;

    const onMove = (e) => {
      const ds = dragState; // captured at effect creation — only needs personId + start coords
      const dx = e.clientX - ds.startCX;
      const dy = e.clientY - ds.startCY;
      // Euclidean distance check — only mark as a real drag once past the threshold.
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) hasDragMoved.current = true;

      // Update cursor position for the ghost icon (needs re-render → setState).
      setDragState((prev) => prev ? { ...prev, curCX: e.clientX, curCY: e.clientY } : null);

      if (hasDragMoved.current) {
        const [sx, sy] = clientToSVG(e.clientX, e.clientY);
        const found = findZone(sx, sy);
        setHoverZone(found);
      }
    };

    const onUp = (e) => {
      const ds      = dragState;
      const wasDrag = hasDragMoved.current;
      hasDragMoved.current = false;
      setDragState(null);
      setHoverZone(null);
      document.body.style.userSelect = '';

      if (!wasDrag || !ds) return;

      // Suppress the click that fires after mouseup so a drag-end doesn't
      // accidentally select/connect a person.
      skipNextClick.current = true;
      setTimeout(() => { skipNextClick.current = false; }, 150);

      const [sx, sy] = clientToSVG(e.clientX, e.clientY);
      const zone     = findZone(sx, sy);
      if (!zone) return;

      const { people: ppl, personOrder: order,
              onMovePerson: movePerson } = live.current;
      const person = ppl.find((p) => p.id === ds.personId);
      if (!person) return;

      // Move to destination zone, appending to end of the target group.
      const newGroupId = zone.groupId ?? '';
      const sameTier   = person.tier === zone.tier && (person.groupId ?? '') === newGroupId;
      if (sameTier) return; // dropping back into the same zone is a no-op

      // Compute newOrder from current (pre-move) data — no await needed because
      // movePerson applies an optimistic state update atomically, so there is no
      // intermediate render with the person in the wrong position.
      const isBox = zone.type === 'dgroup';
      const oOf   = (id) => { const i = order.indexOf(id); return i === -1 ? 9999 : i; };
      const zoneMembers = ppl
        .filter((p) => {
          if (p.id === ds.personId) return false;
          if (isBox) return p.tier === 'dgroup'
            && (zone.groupId ? p.groupId === zone.groupId : !p.groupId);
          return p.tier === zone.tier;
        })
        .sort((a, b) => oOf(a.id) - oOf(b.id));

      const withoutDragged = order.filter((id) => id !== ds.personId);
      let newOrder;
      if (zoneMembers.length === 0) {
        newOrder = [...withoutDragged, ds.personId];
      } else {
        const lastId      = zoneMembers[zoneMembers.length - 1].id;
        const insertAfter = withoutDragged.indexOf(lastId);
        newOrder = [
          ...withoutDragged.slice(0, insertAfter + 1),
          ds.personId,
          ...withoutDragged.slice(insertAfter + 1),
        ];
      }
      // Single call: optimistic update + concurrent API calls, no intermediate render.
      movePerson(ds.personId, { tier: zone.tier, groupId: newGroupId }, newOrder);
    };

    // Disable text selection during drag so the cursor doesn't highlight text
    // as it moves across the page.
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
      document.body.style.userSelect = '';
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDraggingActive]); // intentionally minimal — live values accessed via refs

  // ── Arrow-based reorder helpers ─────────────────────────────────────────────

  /**
   * Moves `pid` one slot left or right within the active reorder tier, respecting
   * the current gender filter so hidden people are never affected.
   * Reads all live data from the ref to avoid stale closures.
   */
  const doReorderMove = useCallback((pid, direction) => {
    const { personOrder: order, onReorderPeople: reorderPpl,
            reorderTier: rt, people: ppl, genderFilter: gf } = live.current;
    if (!rt) return;
    const oOf = (id) => { const i = order.indexOf(id); return i === -1 ? 9999 : i; };
    // Only consider visible (gender-filtered) members of the active tier.
    const tierMembers = ppl
      .filter((p) => p.tier === rt && (gf === 'all' || p.gender === gf))
      .sort((a, b) => oOf(a.id) - oOf(b.id))
      .map((p) => p.id);
    const idx = tierMembers.indexOf(pid);
    if (idx === -1) return;
    const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= tierMembers.length) return;
    // Swap positions in the full personOrder array — leaves other-gender and
    // other-tier people in place.
    const newOrder = [...order];
    const posA = newOrder.indexOf(tierMembers[idx]);
    const posB = newOrder.indexOf(tierMembers[swapIdx]);
    [newOrder[posA], newOrder[posB]] = [newOrder[posB], newOrder[posA]];
    reorderPpl(newOrder);
  }, []); // empty deps — reads everything from live.current at call time

  // Keyboard left/right arrows move the selected person while reorder mode is active.
  useEffect(() => {
    if (!reorderTier) return;
    const onKey = (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const pid = live.current.reorderSelectedId;
      if (!pid) return;
      e.preventDefault();
      doReorderMove(pid, e.key === 'ArrowLeft' ? 'left' : 'right');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [reorderTier, doReorderMove]);

  // Clear the reorder selection whenever reorder mode is turned off.
  useEffect(() => {
    if (!reorderTier) setReorderSelectedId(null);
  }, [reorderTier]);

  // ── Person interaction handlers ─────────────────────────────────────────────

  /** Records the drag start position when the user presses down on a person node. */
  const handlePersonMouseDown = (e, pid) => {
    if (e.button !== 0) return; // ignore right-click and middle-click
    if (readOnly) return;       // drag-and-drop requires an active session
    if (reorderTier) return;    // reorder mode uses arrow buttons, not drag
    hasDragMoved.current = false;
    setDragState({ personId: pid, startCX: e.clientX, startCY: e.clientY, curCX: e.clientX, curCY: e.clientY });
  };

  /**
   * Handles click on a person node.
   * In reorder mode: selects/deselects the person for arrow-based reordering.
   * Otherwise:
   *   1. Same person as currently selected → deselect
   *   2. Different person, someone already selected, already connected → remove connection
   *   3. Different person, someone already selected, not connected → create a connection
   *   4. No one selected → select this person
   */
  const handlePersonClick = (pid) => {
    if (skipNextClick.current) { skipNextClick.current = false; return; }
    if (reorderTier) {
      // Only allow selecting people in the active reorder tier.
      const p = people.find((fp) => fp.id === pid);
      if (p && p.tier === reorderTier) {
        setReorderSelectedId((prev) => (prev === pid ? null : pid));
      }
      return;
    }
    const curSel = live.current.selectedId;
    if (pid === curSel) {
      setSelectedId(null);
    } else if (curSel && !readOnly) {
      const existing = connections.find(
        (c) => (c.source === curSel && c.target === pid) ||
               (c.source === pid   && c.target === curSel),
      );
      if (existing) {
        onDisconnect(existing.id);
      } else {
        onConnect(curSel, pid, live.current.connectMode);
        // Intentionally does NOT deselect — source stays highlighted so the user
        // can quickly connect the same person to multiple others in succession.
      }
    } else {
      setSelectedId(pid);
    }
  };

  // ── Derived data ────────────────────────────────────────────────────────────
  const fPeople        = people.filter((p) => genderFilter === 'all' || p.gender === genderFilter);
  // Only draw connections where both endpoints have computed positions (i.e., are visible after filter).
  const fConns         = connections.filter((c) => layout.pos[c.source] && layout.pos[c.target]);
  const selectedPerson = people.find((p) => p.id === selectedId);
  const selectedConns  = connections.filter((c) => c.source === selectedId || c.target === selectedId);
  // "Not yet connected" list: people with 0 connections, excluding Intercede tier (prayer-only).
  const unconnected    = people.filter((p) => cc(p.id) === 0 && p.tier !== 'intercede'
                           && (genderFilter === 'all' || p.gender === genderFilter));
  const dragPerson     = dragState ? people.find((p) => p.id === dragState.personId) : null;

  const openEdit     = (p) => {
    setEditTarget(p);
    setForm({ name: p.name, gender: p.gender, tier: p.tier, description: p.description, groupId: p.groupId ?? '' });
  };
  const handleUpdate   = () => { if (!editTarget) return; onUpdatePerson(editTarget.id, form); setEditTarget(null); };
  const handleAddGroup = () => {
    if (!newGroupName.trim()) return;
    onAddGroup({ name: newGroupName.trim(), gender: newGroupGender });
    setNewGroupName('');
  };

  // ── Render ──────────────────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>

      {/* Ghost icon: a floating copy of the dragged person's icon that follows
          the cursor. Rendered outside the SVG using `position: fixed` so it
          appears above everything including the side panel. `pointerEvents: none`
          lets mouse events pass through to the SVG beneath. */}
      {dragState && hasDragMoved.current && dragPerson && (
        <div style={{ position: 'fixed', left: dragState.curCX - 16, top: dragState.curCY - 14,
                      pointerEvents: 'none', zIndex: 9999, opacity: 0.85 }}>
          <svg width="32" height="36" viewBox="-16 -20 32 36">
            {dragPerson.gender === 'guys'
              ? <GuyIcon color={connColor(cc(dragPerson.id))} />
              : <GalIcon color={connColor(cc(dragPerson.id))} />}
          </svg>
        </div>
      )}

      {/* ── SVG canvas ── */}
      <div ref={svgWrap} style={{ flex: 1, overflow: 'hidden', position: 'relative', background: '#faf8f5' }}>

        {/* Read-only overlay: Show Lines toggle (always) + Export PDF (when no session active). */}
        {readOnly && (
          <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 5,
                        padding: '6px 10px', display: 'flex', gap: 6, alignItems: 'center',
                        background: 'rgba(250,248,245,0.92)', backdropFilter: 'blur(6px)',
                        borderBottom: '1px solid #eee', borderLeft: '1px solid #eee',
                        borderBottomLeftRadius: 8 }}>
            <button onClick={() => setShowLines((v) => !v)}
              style={{ padding: '5px 10px', borderRadius: 16, fontSize: 12, cursor: 'pointer',
                       fontFamily: "'DM Sans',sans-serif",
                       border: showLines ? '2px solid #2d6a5a' : '1px solid #ccc',
                       background: showLines ? '#e6f2ed' : '#fff',
                       color: showLines ? '#2d6a5a' : '#666' }}>
              Show Lines
            </button>
            {onExportMap && (
              <button onClick={onExportMap}
                style={{ padding: '5px 14px', borderRadius: 16, border: '1px solid #ccc',
                         background: '#fff', fontSize: 12, cursor: 'pointer', color: '#555',
                         fontFamily: "'DM Sans',sans-serif" }}>
                Export PDF
              </button>
            )}
          </div>
        )}

        {/* Toolbar: floats above the SVG. Hidden entirely in read-only mode.
            Collapses to a minimal strip to free up map space on small screens. */}
        {!readOnly && (toolbarCollapsed ? (
          <div style={{ position: 'absolute', top: 0, right: 0, zIndex: 5,
                        display: 'flex', gap: 6, padding: '6px 10px',
                        background: 'rgba(250,248,245,0.92)', backdropFilter: 'blur(6px)',
                        borderBottom: '1px solid #eee', borderLeft: '1px solid #eee',
                        borderBottomLeftRadius: 8, alignItems: 'center' }}>
            <button onClick={() => setToolbarCollapsed(false)}
              title="Show toolbar"
              style={{ padding: '5px 10px', borderRadius: 16, border: '1px solid #ccc',
                       background: '#fff', fontSize: 12, cursor: 'pointer', color: '#666',
                       fontFamily: "'DM Sans',sans-serif" }}>
              Tools
            </button>
            <button onClick={() => setShowLines((v) => !v)}
              style={{ padding: '5px 10px', borderRadius: 16, fontSize: 12, cursor: 'pointer',
                       fontFamily: "'DM Sans',sans-serif",
                       border: showLines ? '2px solid #2d6a5a' : '1px solid #ccc',
                       background: showLines ? '#e6f2ed' : '#fff',
                       color: showLines ? '#2d6a5a' : '#666' }}>
              Show Lines
            </button>
          </div>
        ) : (
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, padding: '8px 16px',
                        background: 'rgba(250,248,245,0.92)', borderBottom: '1px solid #eee',
                        display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
                        backdropFilter: 'blur(6px)' }}>
            <span style={{ fontSize: 12, color: '#999' }}>
              Click a person → click another to connect · Drag to change tier · Reorder button to rearrange within a tier
            </span>
            <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
              {['established', 'planned'].map((m) => (
                <button key={m} onClick={() => setConnectMode(m)}
                  style={{ padding: '3px 12px', borderRadius: 16, fontSize: 12, cursor: 'pointer',
                           fontFamily: "'DM Sans',sans-serif",
                           border: connectMode === m ? '2px solid #2d6a5a' : '1px solid #ccc',
                           background: connectMode === m ? '#e6f2ed' : '#fff',
                           color: connectMode === m ? '#2d6a5a' : '#777' }}>
                  {m === 'established' ? '━ Established' : '╌ Planned'}
                </button>
              ))}
            </div>
            <button onClick={() => setShowLines((v) => !v)}
              style={{ padding: '3px 12px', borderRadius: 16, fontSize: 12, cursor: 'pointer',
                       fontFamily: "'DM Sans',sans-serif",
                       border: showLines ? '2px solid #2d6a5a' : '1px solid #ccc',
                       background: showLines ? '#e6f2ed' : '#fff',
                       color: showLines ? '#2d6a5a' : '#777' }}>
              Show Lines
            </button>
            <button onClick={() => setShowGroupMgr(true)}
              style={{ padding: '3px 12px', borderRadius: 16, border: '1px solid #ccc',
                       background: '#fff', fontSize: 12, cursor: 'pointer', color: '#666',
                       fontFamily: "'DM Sans',sans-serif" }}>
              ⚙ Groups
            </button>
            <button onClick={() => setToolbarCollapsed(true)}
              title="Hide toolbar"
              style={{ padding: '3px 8px', borderRadius: 16, border: '1px solid #ccc',
                       background: '#fff', fontSize: 12, cursor: 'pointer', color: '#aaa',
                       fontFamily: "'DM Sans',sans-serif" }}>
              Hide
            </button>
          </div>
        ))}

        <svg ref={svgRef} width={svgW} height={Math.max(svgContainerH, layout.height)}
          style={{ overflow: 'visible', cursor: dragState ? 'grabbing' : 'grab' }}>
          {/* pan-group: d3-zoom writes its transform here, panning/zooming everything inside */}
          <g className="pan-group">

            {/* Connection paths — quadratic bezier curves between person centers.
                Each curve has a unique control point offset so parallel connections
                between the same pair don't overlap. `ci % 4` and `ci % 2` vary
                the offset direction and magnitude by connection index. */}
            {fConns.filter((c) => showLines || c.source === selectedId || c.target === selectedId).map((c, ci) => {
              const s = layout.pos[c.source], t = layout.pos[c.target];
              if (!s || !t) return null;
              const mx = (s.x + t.x) / 2, my = (s.y + t.y) / 2;
              const dx = t.x - s.x, dy = t.y - s.y;
              const len  = Math.sqrt(dx * dx + dy * dy) || 1;
              // Perpendicular offset vector: (-dy, dx) / len * off * side
              const off  = 20 + (ci % 4) * 8;
              const side = ci % 2 === 0 ? 1 : -1;
              const cpx  = mx + (-dy / len) * off * side;
              const cpy  = my + ( dx / len) * off * side;
              const isSel = c.source === selectedId || c.target === selectedId;
              return (
                <path key={c.id}
                  d={`M${s.x},${s.y} Q${cpx},${cpy} ${t.x},${t.y}`}
                  fill="none"
                  stroke={isSel ? '#2d6a5a' : '#7a9e94'}
                  strokeWidth={c.type === 'planned' ? 1.5 : 2}
                  strokeDasharray={c.type === 'planned' ? '5,4' : 'none'}
                  opacity={isSel ? 0.9 : 0.6}
                  style={{ cursor: 'default', pointerEvents: 'none' }}
                />
              );
            })}

            {/* D-Group boxes — transparent fill so connections are visible through
                them. Highlighted with a light green fill when a drag hovers over. */}
            {Object.keys(layout.pos).filter((k) => k.startsWith('__box_')).map((k) => {
              const b       = layout.pos[k];
              const groupId = k === '__box_unassigned' ? null : k.replace('__box_', '');
              const isHover = hoverZone?.type === 'dgroup' && hoverZone?.groupId === groupId;
              // D-groups dim only once a real drag has started (not on a bare click),
              // or always when reorder mode is active (D-groups are never a reorder target).
              const isDimmed = reorderTier !== null || (isDraggingActive && hasDragMoved.current && !isHover);
              return (
                <g key={k}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10}
                    fill={isHover ? '#e8f4ee' : 'none'}
                    stroke={isHover ? '#2d6a5a' : isDimmed ? '#e2dfd9' : '#d0cdc6'}
                    strokeWidth={isHover ? 2 : 1.2}
                    opacity={isDimmed ? 0.5 : 1} />
                  <text x={b.x + 12} y={b.y + 18} fontSize={12} fontWeight={700}
                    fill={b.empty ? '#bbb' : isDimmed ? '#bbb' : '#444'} fontFamily="'DM Sans',sans-serif">
                    {b.name}
                  </text>
                </g>
              );
            })}

            {/* Tier row labels, dimming overlays, and reorder toggle buttons */}
            {Object.keys(layout.pos).filter((k) => k.startsWith('__tier_')).map((k) => {
              const tier         = k.replace('__tier_', '');
              const t            = layout.pos[k];
              const bandH        = t.rows * PH + 26;
              const isHover      = hoverZone?.type === 'tier' && hoverZone?.tier === tier;
              const isReordering = reorderTier === tier;
              // Dim only once a real drag has started (not on a bare click),
              // or always for non-active tiers in reorder mode.
              const isDimmed = (isDraggingActive && hasDragMoved.current && !reorderTier && !isHover)
                            || (reorderTier !== null && !isReordering);
              return (
                <g key={k}>
                  {/* Hover highlight in normal drag mode */}
                  {isHover && !reorderTier && (
                    <rect x={PAD} y={t.y} width={svgW - PAD * 2} height={bandH}
                      fill="#e8f4ee" opacity={0.5} rx={6} />
                  )}
                  {/* Subtle highlight behind active reorder tier */}
                  {isReordering && (
                    <rect x={PAD} y={t.y} width={svgW - PAD * 2} height={bandH}
                      fill="#e8f4ee" opacity={0.3} rx={6} />
                  )}
                  {/* Gray overlay on non-active zones */}
                  {isDimmed && (
                    <rect x={PAD} y={t.y} width={svgW - PAD * 2} height={bandH}
                      fill="#f5f3f0" opacity={0.7} rx={6} style={{ pointerEvents: 'none' }} />
                  )}
                  <line x1={28} x2={svgW - 28} y1={t.y + t.rows * PH - 7} y2={t.y + t.rows * PH - 7}
                    stroke="#e8e4de" strokeWidth={1} />
                  <text x={32} y={t.y + 16} fontSize={14} fontWeight={700}
                    fill={isDimmed ? '#bbb' : '#555'} fontFamily="'DM Sans',sans-serif">
                    {TIERS[tier]?.label}
                  </text>
                  {TIERS[tier]?.desc && (
                    <text x={32} y={t.y + 31} fontSize={11}
                      fill={isDimmed ? '#ccc' : '#999'} fontFamily="'DM Sans',sans-serif">
                      {TIERS[tier].desc}
                    </text>
                  )}
                  {/* Reorder toggle button — hidden while dragging so it doesn't interfere */}
                  {!readOnly && !(isDraggingActive && hasDragMoved.current) && (
                    <g onClick={(e) => { e.stopPropagation(); setReorderTier(isReordering ? null : tier); }}
                       style={{ cursor: 'pointer' }}>
                      <rect x={32} y={t.y + 38} width={60} height={18} rx={4}
                        fill={isReordering ? '#2d6a5a' : '#ede9e3'}
                        stroke={isReordering ? '#2d6a5a' : '#ccc'}
                        strokeWidth={1} />
                      <text x={62} y={t.y + 51} textAnchor="middle" fontSize={10}
                        fill={isReordering ? '#fff' : '#888'} fontFamily="'DM Sans',sans-serif">
                        {isReordering ? '✓ Done' : 'Reorder'}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}

            {/* D-GROUPS section heading */}
            {Object.keys(layout.pos).some((k) => k.startsWith('__box_')) && (
              <text x={28} y={28} fontSize={11} fontWeight={700} fill="#888"
                fontFamily="'DM Sans',sans-serif" letterSpacing="0.08em">D-GROUPS</text>
            )}

            {/* Person icon nodes */}
            {fPeople.filter((p) => layout.pos[p.id]).map((p) => {
              const { x, y } = layout.pos[p.id];
              const n         = cc(p.id);
              const col       = connColor(n);
              const isSel     = p.id === selectedId;
              const isReorderSel = p.id === reorderSelectedId;
              // While dragging, the original node fades to 25% opacity; the
              // ghost icon (rendered outside the SVG) takes its visual place.
              const isDragged = dragState?.personId === p.id && hasDragMoved.current;
              // Dim nodes outside the active zone, but only once a real drag has
              // started (not on a bare click) or when reorder mode is active.
              const isDragVisible = isDraggingActive && hasDragMoved.current;
              const inActiveZone = reorderTier
                ? p.tier === reorderTier
                : (isDragVisible && hoverZone)
                  ? (hoverZone.type === 'tier'
                      ? p.tier === hoverZone.tier
                      : p.tier === 'dgroup'
                        && (hoverZone.groupId ? p.groupId === hoverZone.groupId : !p.groupId))
                  : true;
              const dimNode = !isDragged && (isDragVisible || reorderTier !== null) && !inActiveZone;
              // In reorder mode: pointer cursor for active tier, default for others.
              const nodeCursor = reorderTier
                ? (p.tier === reorderTier ? 'pointer' : 'default')
                : isDragged ? 'grabbing' : 'grab';

              // Compute left/right arrow visibility for the reorder-selected person.
              let showLeftArrow = false, showRightArrow = false;
              if (isReorderSel && reorderTier) {
                const oOf = (id) => { const i = personOrder.indexOf(id); return i === -1 ? 9999 : i; };
                const tierMembers = fPeople
                  .filter((fp) => fp.tier === reorderTier)
                  .sort((a, b) => oOf(a.id) - oOf(b.id));
                const idx = tierMembers.findIndex((fp) => fp.id === p.id);
                showLeftArrow  = idx > 0;
                showRightArrow = idx < tierMembers.length - 1;
              }

              return (
                <g key={p.id}
                  className="person-node"
                  transform={`translate(${x},${y})`}
                  style={{ cursor: nodeCursor, opacity: isDragged ? 0.25 : dimNode ? 0.2 : 1 }}
                  onMouseDown={(e) => handlePersonMouseDown(e, p.id)}
                  onClick={(e) => { e.stopPropagation(); handlePersonClick(p.id); }}>
                  {/* Connection-mode selection ring (green) */}
                  {isSel && <circle r={28} fill="#95c7b2" opacity={0.60} />}
                  {/* Reorder-mode selection ring (amber) */}
                  {isReorderSel && <circle r={28} fill="#f0a830" opacity={0.35} />}
                  {/* Invisible hit-area circle — generous click/drag target */}
                  <circle r={22} fill="transparent" />
                  {p.gender === 'guys' ? <GuyIcon color={col} /> : <GalIcon color={col} />}
                  <text y={22} textAnchor="middle" fontSize={11.5} fontFamily="'DM Sans',sans-serif"
                    fill="#333" fontWeight={isSel || isReorderSel ? 700 : 500}>{p.name}</text>
                  {/* Left arrow — moves person one slot earlier in this tier */}
                  {showLeftArrow && (
                    <g transform="translate(-36,0)" style={{ cursor: 'pointer' }}
                       onClick={(e) => { e.stopPropagation(); doReorderMove(p.id, 'left'); }}>
                      <circle r={11} fill="#2d6a5a" opacity={0.88} />
                      <text textAnchor="middle" dominantBaseline="central"
                        fontSize={13} fill="#fff" style={{ userSelect: 'none' }}>◀</text>
                    </g>
                  )}
                  {/* Right arrow — moves person one slot later in this tier */}
                  {showRightArrow && (
                    <g transform="translate(36,0)" style={{ cursor: 'pointer' }}
                       onClick={(e) => { e.stopPropagation(); doReorderMove(p.id, 'right'); }}>
                      <circle r={11} fill="#2d6a5a" opacity={0.88} />
                      <text textAnchor="middle" dominantBaseline="central"
                        fontSize={13} fill="#fff" style={{ userSelect: 'none' }}>▶</text>
                    </g>
                  )}
                </g>
              );
            })}

          </g>
        </svg>

      </div>

      {/* ── Side panel ── */}
      {/* Shows selected person's connections, or an "unconnected people" warning list.
          Collapses to a narrow tab when panelCollapsed is true. */}
      {(selectedPerson || unconnected.length > 0) && (() => {
        const isPerson = !!selectedPerson;
        const bg       = isPerson ? '#fff'     : '#fffaf3';
        const border   = isPerson ? '#eee'     : '#f0e6d8';
        const label    = isPerson ? selectedPerson.name : `${unconnected.length} not connected`;

        if (panelCollapsed) {
          return (
            <div
              onClick={() => setPanelCollapsed(false)}
              style={{ width: 28, background: bg, borderLeft: `1px solid ${border}`,
                       flexShrink: 0, display: 'flex', flexDirection: 'column',
                       alignItems: 'center', paddingTop: 10, gap: 8, cursor: 'pointer' }}>
              <span style={{ fontSize: 18, color: '#aaa', lineHeight: 1 }}>≪</span>
              <span style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)',
                             fontSize: 11, color: '#aaa', whiteSpace: 'nowrap',
                             maxHeight: 160, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {label}
              </span>
            </div>
          );
        }

        const collapseBtn = (
          <button
            onClick={() => setPanelCollapsed(true)}
            title="Collapse panel"
            style={{ background: 'none', border: 'none', cursor: 'pointer',
                     color: '#bbb', fontSize: 12, lineHeight: 1, padding: 0 }}>
            Hide
          </button>
        );

        return isPerson ? (
          <div style={{ width: 250, background: bg, borderLeft: `1px solid ${border}`,
                        padding: 16, overflow: 'auto', flexShrink: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontFamily: "'Newsreader',serif" }}>{selectedPerson.name}</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                {collapseBtn}
              </div>
            </div>
            <div style={{ fontSize: 12, color: '#888', marginBottom: 4 }}>
              {TIERS[selectedPerson.tier]?.label}
              {selectedPerson.tier === 'dgroup' && selectedPerson.groupId
                ? ` · ${groups.find((g) => g.id === selectedPerson.groupId)?.name ?? ''}`
                : ''}
              {' · '}{selectedPerson.gender === 'guys' ? 'Guys' : 'Ladies'}
            </div>
            {selectedPerson.description && (
              <p style={{ fontSize: 12, color: '#666', margin: '6px 0', fontStyle: 'italic' }}>
                {selectedPerson.description}
              </p>
            )}
            <button onClick={() => openEdit(selectedPerson)}
              style={{ fontSize: 12, color: '#4a7fb5', background: 'none', border: 'none',
                       cursor: 'pointer', padding: 0, marginBottom: 12 }}>
              Edit details →
            </button>

            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
              Connections ({selectedConns.length})
            </div>
            {selectedConns.length === 0
              ? <div style={{ fontSize: 12, color: '#bbb' }}>None yet — click another person</div>
              : selectedConns.map((c) => {
                  const oid = c.source === selectedId ? c.target : c.source;
                  const o   = people.find((p) => p.id === oid);
                  return o ? (
                    <div key={c.id}
                      style={{ fontSize: 12, padding: '3px 0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span>
                        {o.name}
                        {c.type === 'planned' && <span style={{ color: '#bbb' }}> (planned)</span>}
                      </span>
                      {!readOnly && (
                        <button onClick={() => onDisconnect(c.id)}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#bbb', fontSize: 20, lineHeight: 1, padding: '0 2px' }}>×</button>
                      )}
                    </div>
                  ) : null;
                })
            }
          </div>
        ) : (
          <div style={{ width: 220, background: bg, borderLeft: `1px solid ${border}`,
                        padding: 16, overflow: 'auto', flexShrink: 0 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <h4 style={{ margin: 0, fontSize: 14, fontFamily: "'Newsreader',serif", color: '#c98a2e' }}>
                Not Yet Connected
              </h4>
              {collapseBtn}
            </div>
            <p style={{ fontSize: 11, color: '#bbb', margin: '0 0 8px' }}>
              No connections in this session (excl. Intercede)
            </p>
            {unconnected
              .sort((a, b) => (TIERS[a.tier]?.order ?? 0) - (TIERS[b.tier]?.order ?? 0))
              .map((p) => (
                <div key={p.id}
                  style={{ fontSize: 12, padding: '2px 0', display: 'flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}
                  onClick={() => setSelectedId(p.id)}>
                  <span style={{ fontSize: 9 }}>{p.gender === 'guys' ? '🧑' : '👩'}</span>
                  {p.name}
                  <span style={{ fontSize: 10, color: '#ccc', marginLeft: 'auto' }}>{TIERS[p.tier]?.label}</span>
                </div>
              ))}
          </div>
        );
      })()}

      {/* ── Edit person modal ── */}
      {editTarget && (
        <Modal title="Edit Person" onClose={() => setEditTarget(null)}>
          <PersonForm form={form} setForm={setForm} groups={groups} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setEditTarget(null)} style={bs}>Cancel</button>
            <button onClick={handleUpdate} style={bp}>Save</button>
          </div>
        </Modal>
      )}

      {/* ── Group manager modal ── */}
      {showGroupMgr && (
        <Modal title="Manage D-Groups" onClose={() => { setShowGroupMgr(false); setEditingGroupId(null); }}>
          <div style={{ marginBottom: 16 }}>
            {groups.map((g) => (
              <div key={g.id}
                style={{ display: 'flex', alignItems: 'center', gap: 8,
                         padding: '8px 0', borderBottom: '1px solid #f0ede8' }}>
                <span style={{ fontSize: 12, color: '#aaa', flexShrink: 0 }}>
                  {g.gender === 'guys' ? '🧑' : '👩'}
                </span>
                {editingGroupId === g.id ? (
                  <>
                    <input
                      autoFocus
                      value={editingGroupName}
                      onChange={(e) => setEditingGroupName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && editingGroupName.trim()) {
                          onRenameGroup(g.id, editingGroupName.trim());
                          setEditingGroupId(null);
                        } else if (e.key === 'Escape') {
                          setEditingGroupId(null);
                        }
                      }}
                      style={{ flex: 1, padding: '4px 8px', border: '1px solid #2d6a5a',
                               borderRadius: 6, fontSize: 14, fontFamily: "'DM Sans',sans-serif" }}
                    />
                    <button
                      onClick={() => {
                        if (editingGroupName.trim()) onRenameGroup(g.id, editingGroupName.trim());
                        setEditingGroupId(null);
                      }}
                      style={{ padding: '4px 10px', background: '#2d6a5a', color: '#fff',
                               border: 'none', borderRadius: 6, fontSize: 13, cursor: 'pointer',
                               fontFamily: "'DM Sans',sans-serif", flexShrink: 0 }}>
                      Save
                    </button>
                    <button
                      onClick={() => setEditingGroupId(null)}
                      style={{ padding: '4px 10px', background: '#e8e4df', color: '#3a3530',
                               border: 'none', borderRadius: 6, fontSize: 13, cursor: 'pointer',
                               fontFamily: "'DM Sans',sans-serif", flexShrink: 0 }}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <span
                      style={{ flex: 1, fontSize: 14 }}
                      onDoubleClick={() => { setEditingGroupId(g.id); setEditingGroupName(g.name); }}>
                      {g.name}
                      <span style={{ fontSize: 11, color: '#bbb', marginLeft: 4 }}>
                        ({people.filter((p) => p.groupId === g.id).length})
                      </span>
                    </span>
                    <button
                      onClick={() => { setEditingGroupId(g.id); setEditingGroupName(g.name); }}
                      style={{ padding: '4px 10px', background: '#e8e4df', color: '#3a3530',
                               border: 'none', borderRadius: 6, fontSize: 13, cursor: 'pointer',
                               fontFamily: "'DM Sans',sans-serif", flexShrink: 0 }}>
                      Rename
                    </button>
                    <button
                      onClick={() => { if (confirm(`Delete "${g.name}"?`)) onRemoveGroup(g.id); }}
                      style={{ padding: '4px 10px', background: '#c96b8b', color: '#fff',
                               border: 'none', borderRadius: 6, fontSize: 13, cursor: 'pointer',
                               fontFamily: "'DM Sans',sans-serif", flexShrink: 0 }}>
                      Delete
                    </button>
                  </>
                )}
              </div>
            ))}
            {groups.length === 0 && <div style={{ color: '#bbb', fontSize: 13, padding: 8 }}>No groups.</div>}
          </div>
          <div style={{ borderTop: '1px solid #eee', paddingTop: 14 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>Add Group</div>
            <input
              placeholder="Group name"
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
                       fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 12, boxSizing: 'border-box' }}
            />
            <select
              value={newGroupGender}
              onChange={(e) => setNewGroupGender(e.target.value)}
              style={{ width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
                       fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 12,
                       boxSizing: 'border-box', background: '#fff' }}
            >
              <option value="guys">Guys</option>
              <option value="ladies">Ladies</option>
            </select>
            <button onClick={handleAddGroup} style={bp}>Create Group</button>
          </div>
        </Modal>
      )}

    </div>
  );
}
