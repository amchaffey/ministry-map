/**
 * @file   MapTab.jsx
 * @brief  Interactive SVG ministry map — the primary view of the application.
 *
 * Renders all people as draggable icon nodes arranged in tier rows and D-Group
 * boxes, with curved connection lines between them. Supports:
 *   - Click-to-select a person, then click another to draw a connection
 *   - Click the selected person again to deselect
 *   - Drag-and-drop to move people between tiers and D-Groups, or reorder within them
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
 *   5. Person ordering — `personOrder` (array of IDs) stored in localStorage
 *      controls the order people appear within each tier/group. Drag-drop
 *      reorders this array; layout reads it to sort nodes.
 */

import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import * as d3        from 'd3';
import { GuyIcon, GalIcon } from './Icons.jsx';
import Modal          from './Modal.jsx';
import PersonForm     from './PersonForm.jsx';
import { TIERS, CONN_COLORS, connColor } from '../../../shared/types.js';

// ── Layout constants ──────────────────────────────────────────────────────────
// Shared between the layout useMemo and drop-zone detection so the two stay
// in sync. Think of these as compile-time constants (#define equivalents).
const PAD          = 28;  // horizontal padding inside the SVG canvas
const PW           = 68;  // cell width per person icon slot
const PH           = 56;  // cell height per person icon slot
const LABEL_W      = 90;  // width reserved for tier row labels on the left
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
  onUpdatePerson, onAddGroup, onRemoveGroup,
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
  const [selectedId,   setSelectedId]   = useState(null);
  const [connectMode,  setConnectMode]  = useState('established');
  const [showGroupMgr, setShowGroupMgr] = useState(false);
  const [editTarget,   setEditTarget]   = useState(null);
  const [form,         setForm]         = useState(BLANK);
  const [newGroupName,   setNewGroupName]   = useState('');
  const [newGroupGender, setNewGroupGender] = useState('guys');

  // ── Drag state ──────────────────────────────────────────────────────────────
  // dragState holds { personId, startCX, startCY, curCX, curCY } while a drag
  // is in progress, or null when idle. It drives the ghost icon position and
  // the drop-zone highlight. Using React state here (not a ref) because changes
  // to it need to trigger re-renders (to move the ghost icon and highlight zones).
  const [dragState,      setDragState]      = useState(null);
  const [hoverZone,      setHoverZone]      = useState(null);
  const [panelCollapsed, setPanelCollapsed] = useState(false);

  // Refs for drag bookkeeping that must NOT trigger re-renders when changed:
  const hasDragMoved  = useRef(false);  // true once mouse moves > DRAG_THRESHOLD px
  const skipNextClick = useRef(false);  // set after a drag-end to consume the trailing click

  // ── Person display ordering ─────────────────────────────────────────────────
  // personOrder is an array of person IDs that controls render order within
  // each tier/group. Initialized from localStorage so it persists across reloads.
  // The lazy initializer function `() => { ... }` passed to useState runs once
  // at mount — like a static initializer in Rust.
  const [personOrder, setPersonOrder] = useState(() => {
    try { return JSON.parse(localStorage.getItem('mm-order') || '[]'); }
    catch { return []; }
  });

  // `useCallback` with `[]` deps — this function reference is stable for the
  // lifetime of the component. Saves order both to React state and localStorage.
  const saveOrder = useCallback((arr) => {
    setPersonOrder(arr);
    localStorage.setItem('mm-order', JSON.stringify(arr));
  }, []);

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
    live.current = { people, personOrder, selectedId, connectMode, onUpdatePerson, saveOrder };
  }); // no dependency array = runs after every render

  // Auto-expand the side panel whenever the user clicks a person so the
  // connections list is always immediately visible after selection.
  useEffect(() => { if (selectedId) setPanelCollapsed(false); }, [selectedId]);

  const zonesRef = useRef([]); // drop-zone bounding boxes, kept in sync with layout

  // ── SVG container width ─────────────────────────────────────────────────────
  // ResizeObserver fires whenever the container div changes size (e.g., window
  // resize, sidebar opening). We update svgW state so the layout recomputes.
  // The cleanup function returned from useEffect disconnects the observer when
  // the component unmounts — like a Drop impl / RAII guard in Rust.
  useEffect(() => {
    if (!svgWrap.current) return;
    const ro = new ResizeObserver(() => setSvgW(svgWrap.current.clientWidth || 900));
    ro.observe(svgWrap.current);
    setSvgW(svgWrap.current.clientWidth || 900);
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
  const layout = useMemo(() => {
    const W       = svgW;
    const filtered = people.filter((p) => genderFilter === 'all' || p.gender === genderFilter);
    const fGroups  = groups.filter((g) => genderFilter === 'all' || g.gender === genderFilter);
    const pos = {};
    let y = 16;

    // oOf: returns the sort index of a person ID in personOrder (9999 = not in list → sorts last).
    // sortP: sorts a people array by personOrder index.
    const oOf   = (id) => { const i = personOrder.indexOf(id); return i === -1 ? 9999 : i; };
    const sortP = (arr) => [...arr].sort((a, b) => oOf(a.id) - oOf(b.id));

    // ── D-Group section ───────────────────────────────────────────────────────
    const dgPeople = filtered.filter((p) => p.tier === 'dgroup');
    if (fGroups.length > 0 && dgPeople.length > 0) {
      y += 24;
      const gap    = 16;
      const availW = W - PAD * 2;
      // Box width: divide available width equally among groups, clamped between 150–280px.
      const boxW   = Math.min(280, Math.max(150,
        (availW - gap * (fGroups.length - 1)) / Math.max(1, fGroups.length)));
      let maxBoxH = 0;

      fGroups.forEach((grp, gi) => {
        const members = sortP(dgPeople.filter((p) => p.groupId === grp.id));
        const boxX    = PAD + gi * (boxW + gap);
        if (members.length === 0) {
          pos[`__box_${grp.id}`] = { x: boxX, y, w: boxW, h: 52, name: grp.name, empty: true };
          maxBoxH = Math.max(maxBoxH, 52);
          return;
        }
        // Grid layout within box: target ~2–3 columns based on member count.
        // `Math.ceil(Math.sqrt(n))` gives a near-square grid column count.
        const cols  = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(members.length))));
        const rows  = Math.ceil(members.length / cols);
        const h     = 30 + rows * PH + 8;
        maxBoxH     = Math.max(maxBoxH, h);
        const cellW = (boxW - 20) / cols;
        members.forEach((p, pi) => {
          pos[p.id] = {
            x: boxX + 10 + cellW / 2 + (pi % cols) * cellW,
            y: y + 34 + Math.floor(pi / cols) * PH,
          };
        });
        pos[`__box_${grp.id}`] = { x: boxX, y, w: boxW, h, name: grp.name };
      });

      // People in dgroup tier but with no group assignment — shown in an "Unassigned" box.
      const unassigned = sortP(
        dgPeople.filter((p) => !p.groupId || !fGroups.find((g) => g.id === p.groupId)),
      );
      if (unassigned.length > 0) {
        const gi   = fGroups.length;
        const boxX = PAD + gi * (boxW + gap);
        const cols = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(unassigned.length))));
        const rows = Math.ceil(unassigned.length / cols);
        const h    = 30 + rows * PH + 8;
        maxBoxH    = Math.max(maxBoxH, h);
        const cellW = (boxW - 20) / cols;
        unassigned.forEach((p, pi) => {
          pos[p.id] = {
            x: boxX + 10 + cellW / 2 + (pi % cols) * cellW,
            y: y + 34 + Math.floor(pi / cols) * PH,
          };
        });
        pos['__box_unassigned'] = { x: boxX, y, w: boxW, h, name: 'Unassigned' };
      }

      // Normalize all box heights to the tallest box in this row so the section
      // has a consistent bottom edge. Object.keys() returns the property names
      // of the `pos` object as an array — like getting the keys of a HashMap.
      Object.keys(pos).filter((k) => k.startsWith('__box_')).forEach((k) => { pos[k].h = maxBoxH; });
      y += maxBoxH + 24;
    }

    // ── Tier rows ─────────────────────────────────────────────────────────────
    ['invest', 'involve', 'invite', 'intercede'].forEach((tier) => {
      const tp   = sortP(filtered.filter((p) => p.tier === tier));
      if (tp.length === 0 && tier !== 'involve') return; // always show Involve row
      const cols = Math.max(1, Math.floor((W - PAD * 2 - LABEL_W) / PW));
      const rows = Math.max(1, Math.ceil(tp.length / cols));
      pos[`__tier_${tier}`] = { y, rows };
      // `pi % cols` = column index (like modulo addressing in a flat array).
      // `Math.floor(pi / cols)` = row index.
      tp.forEach((p, pi) => {
        pos[p.id] = { x: PAD + LABEL_W + (pi % cols) * PW + PW / 2, y: y + 12 + Math.floor(pi / cols) * PH };
      });
      y += rows * PH + 26;
    });

    return { pos, height: y + 30 };
  }, [people, groups, genderFilter, svgW, personOrder]);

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
        setHoverZone(findZone(sx, sy));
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

      // Suppress the click event that fires immediately after mouseup on the
      // same element, so a drag-end doesn't accidentally select/connect a person.
      skipNextClick.current = true;
      setTimeout(() => { skipNextClick.current = false; }, 150);

      const [sx, sy] = clientToSVG(e.clientX, e.clientY);
      const zone     = findZone(sx, sy);
      if (!zone) return;

      // Read current values from live ref — safe from stale closure since live
      // is updated every render while this effect runs only when drag starts/stops.
      const { people: ppl, personOrder: order, onUpdatePerson: updPerson, saveOrder: saveOrd } = live.current;
      const person = ppl.find((p) => p.id === ds.personId);
      if (!person) return;

      // Persist the tier/group change if the drop zone differs from current placement.
      const newGroupId = zone.groupId ?? '';
      if (person.tier !== zone.tier || (person.groupId ?? '') !== newGroupId) {
        updPerson(ds.personId, { tier: zone.tier, groupId: newGroupId });
      }

      // Compute where in the personOrder array to insert the dragged person.
      // We determine which existing members are in the target zone, sort them
      // by their current order, then find the nearest slot based on drop position.
      const oOf = (id) => { const i = order.indexOf(id); return i === -1 ? 9999 : i; };
      let zoneMembers;
      if (zone.type === 'dgroup') {
        zoneMembers = ppl
          .filter((p) => p.id !== ds.personId && p.tier === 'dgroup'
            && (zone.groupId ? p.groupId === zone.groupId : !p.groupId))
          .sort((a, b) => oOf(a.id) - oOf(b.id));
      } else {
        zoneMembers = ppl
          .filter((p) => p.id !== ds.personId && p.tier === zone.tier)
          .sort((a, b) => oOf(a.id) - oOf(b.id));
      }

      // Map drop coordinates to a grid cell index within the zone.
      const isBox     = zone.type === 'dgroup';
      const relX      = sx - zone.x - (isBox ? 10 : LABEL_W);
      const relY      = sy - zone.y - (isBox ? 34 : 12);
      const zW        = zone.w - (isBox ? 20 : LABEL_W);
      const cols      = Math.max(1, Math.floor(zW / PW));
      const dropCol   = Math.max(0, Math.min(cols - 1, Math.floor(relX / PW)));
      const dropRow   = Math.max(0, Math.floor(relY / PH));
      const insertIdx = Math.min(zoneMembers.length, dropRow * cols + dropCol);

      // Splice the dragged person into the new position in the order array.
      // `filter` removes the dragged ID first (like Vec::retain in Rust), then
      // `splice` inserts it at the computed index (like Vec::insert).
      const newOrder = order.filter((id) => id !== ds.personId);
      if (zoneMembers.length === 0 || insertIdx >= zoneMembers.length) {
        const lastId = zoneMembers[zoneMembers.length - 1]?.id;
        if (lastId !== undefined) {
          const pos = newOrder.indexOf(lastId);
          newOrder.splice(pos + 1, 0, ds.personId);
        } else {
          newOrder.push(ds.personId);
        }
      } else {
        const targetId = zoneMembers[insertIdx].id;
        const pos = newOrder.indexOf(targetId);
        if (pos >= 0) newOrder.splice(pos, 0, ds.personId);
        else newOrder.push(ds.personId);
      }
      saveOrd(newOrder);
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

  // ── Person interaction handlers ─────────────────────────────────────────────

  /** Records the drag start position when the user presses down on a person node. */
  const handlePersonMouseDown = (e, pid) => {
    if (e.button !== 0) return; // ignore right-click and middle-click
    hasDragMoved.current = false;
    setDragState({ personId: pid, startCX: e.clientX, startCY: e.clientY, curCX: e.clientX, curCY: e.clientY });
  };

  /**
   * Handles click on a person node — three cases:
   *   1. Same person as currently selected → deselect
   *   2. Different person, someone already selected → create a connection
   *   3. No one selected → select this person
   *
   * Reads selectedId from live.current (not the closed-over value) to avoid
   * stale state after a rapid sequence of clicks.
   */
  const handlePersonClick = (pid) => {
    if (skipNextClick.current) { skipNextClick.current = false; return; }
    const curSel = live.current.selectedId;
    if (pid === curSel) {
      setSelectedId(null);
    } else if (curSel && !readOnly) {
      // In read-only mode (viewing a past session), clicking a second person
      // shows their connections but does not draw a new one.
      onConnect(curSel, pid, live.current.connectMode);
      // Intentionally does NOT deselect — source stays highlighted so the user
      // can quickly connect the same person to multiple others in succession.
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
  const unconnected    = people.filter((p) => cc(p.id) === 0 && p.tier !== 'intercede');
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
    <div style={{ display: 'flex', height: 'calc(100vh - 126px)', overflow: 'hidden' }}>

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
      <div ref={svgWrap} style={{ flex: 1, overflow: 'hidden', position: 'relative' }}>

        {/* Toolbar: floats above the SVG using absolute positioning + backdrop blur */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, padding: '8px 16px',
                      background: 'rgba(250,248,245,0.92)', borderBottom: '1px solid #eee',
                      display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
                      backdropFilter: 'blur(6px)' }}>
          <span style={{ fontSize: 12, color: '#999' }}>
            {readOnly
              ? 'Read-only view · click a person to see their connections'
              : 'Click a person → click another to connect · Drag to rearrange'}
          </span>
          {!readOnly && (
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
          )}
          <button onClick={() => setShowGroupMgr(true)}
            style={{ padding: '3px 12px', borderRadius: 16, border: '1px solid #ccc',
                     background: '#fff', fontSize: 12, cursor: 'pointer', color: '#666',
                     fontFamily: "'DM Sans',sans-serif" }}>
            ⚙ Groups
          </button>
        </div>

        <svg ref={svgRef} width={svgW} height={Math.max(520, layout.height)}
          style={{ background: '#faf8f5', cursor: dragState ? 'grabbing' : 'grab' }}>
          {/* pan-group: d3-zoom writes its transform here, panning/zooming everything inside */}
          <g className="pan-group">

            {/* Connection paths — quadratic bezier curves between person centers.
                Each curve has a unique control point offset so parallel connections
                between the same pair don't overlap. `ci % 4` and `ci % 2` vary
                the offset direction and magnitude by connection index. */}
            {fConns.map((c, ci) => {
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
                  style={{ cursor: readOnly ? 'default' : 'pointer' }}
                  onClick={(e) => { e.stopPropagation(); if (!readOnly && confirm('Remove this connection?')) onDisconnect(c.id); }}
                />
              );
            })}

            {/* D-Group boxes — transparent fill so connections are visible through
                them. Highlighted with a light green fill when a drag hovers over. */}
            {Object.keys(layout.pos).filter((k) => k.startsWith('__box_')).map((k) => {
              const b       = layout.pos[k];
              const groupId = k === '__box_unassigned' ? null : k.replace('__box_', '');
              const isHover = hoverZone?.type === 'dgroup' && hoverZone?.groupId === groupId;
              return (
                <g key={k}>
                  <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={10}
                    fill={isHover ? '#e8f4ee' : 'none'}
                    stroke={isHover ? '#2d6a5a' : '#d0cdc6'}
                    strokeWidth={isHover ? 2 : 1.2} />
                  <text x={b.x + 12} y={b.y + 18} fontSize={12} fontWeight={700}
                    fill={b.empty ? '#bbb' : '#444'} fontFamily="'DM Sans',sans-serif">
                    {b.name}
                  </text>
                </g>
              );
            })}

            {/* Tier row labels and optional hover highlight band */}
            {Object.keys(layout.pos).filter((k) => k.startsWith('__tier_')).map((k) => {
              const tier    = k.replace('__tier_', '');
              const t       = layout.pos[k];
              const isHover = hoverZone?.type === 'tier' && hoverZone?.tier === tier;
              return (
                <g key={k}>
                  {isHover && (
                    <rect x={PAD} y={t.y} width={svgW - PAD * 2} height={t.rows * PH + 26}
                      fill="#e8f4ee" opacity={0.5} rx={6} />
                  )}
                  <line x1={28} x2={svgW - 28} y1={t.y - 6} y2={t.y - 6} stroke="#e8e4de" strokeWidth={1} />
                  <text x={32} y={t.y + 16} fontSize={14} fontWeight={700} fill="#555" fontFamily="'DM Sans',sans-serif">
                    {TIERS[tier]?.label}
                  </text>
                  {TIERS[tier]?.desc && (
                    <text x={32} y={t.y + 31} fontSize={11} fill="#999" fontFamily="'DM Sans',sans-serif">
                      {TIERS[tier].desc}
                    </text>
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
              // While dragging, the original node fades to 25% opacity; the
              // ghost icon (rendered outside the SVG) takes its visual place.
              const isDragged = dragState?.personId === p.id && hasDragMoved.current;
              return (
                <g key={p.id}
                  className="person-node"
                  transform={`translate(${x},${y})`}
                  style={{ cursor: isDragged ? 'grabbing' : 'grab', opacity: isDragged ? 0.25 : 1 }}
                  onMouseDown={(e) => handlePersonMouseDown(e, p.id)}
                  onClick={(e) => { e.stopPropagation(); handlePersonClick(p.id); }}>
                  {/* Dashed selection ring — only rendered for the selected person */}
                  {/* Invisible hit-area circle — gives a generous click/drag target
                      without affecting the visual. Must come before the icon so it
                      doesn't occlude the selection ring or icon path. */}
                  {isSel && <circle r={28} fill="#95c7b2" opacity={0.60} />}
                  <circle r={22} fill="transparent" />
                  {p.gender === 'guys' ? <GuyIcon color={col} /> : <GalIcon color={col} />}
                  <text y={22} textAnchor="middle" fontSize={11.5} fontFamily="'DM Sans',sans-serif"
                    fill="#333" fontWeight={isSel ? 700 : 500}>{p.name}</text>
                </g>
              );
            })}

          </g>
        </svg>

        {/* Connection count legend */}
        <div style={{ position: 'absolute', bottom: 12, left: 12, background: 'rgba(255,255,255,0.93)',
                      borderRadius: 10, padding: '10px 14px', fontSize: 11,
                      boxShadow: '0 2px 10px rgba(0,0,0,0.08)', display: 'flex', gap: 10,
                      alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 600, color: '#999', marginRight: 2 }}>Connections:</span>
          {CONN_COLORS.map((c, i) => (
            <span key={i} style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
              <span style={{ width: 10, height: 10, borderRadius: 5, background: c, display: 'inline-block' }} />
              {i === 0 ? '0' : i === CONN_COLORS.length - 1 ? `${i}+` : String(i)}
            </span>
          ))}
        </div>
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
              <span style={{ fontSize: 24, color: '#aaa', lineHeight: 1 }}>‹</span>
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
                     color: '#bbb', fontSize: 26, lineHeight: 1, padding: 0 }}>
            ›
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
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ccc', fontSize: 14 }}>×</button>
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
        <Modal title="Manage D-Groups" onClose={() => setShowGroupMgr(false)}>
          <div style={{ marginBottom: 16 }}>
            {groups.map((g) => (
              <div key={g.id}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                         padding: '6px 0', borderBottom: '1px solid #f0ede8' }}>
                <span>
                  <span style={{ fontSize: 12, color: '#aaa' }}>{g.gender === 'guys' ? '🧑' : '👩'}</span>
                  {' '}{g.name}
                  <span style={{ fontSize: 11, color: '#bbb' }}>
                    {' '}({people.filter((p) => p.groupId === g.id).length})
                  </span>
                </span>
                <button
                  onClick={() => { if (confirm(`Delete "${g.name}"?`)) onRemoveGroup(g.id); }}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c96b8b', fontSize: 14 }}>
                  ×
                </button>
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
