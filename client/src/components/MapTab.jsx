import { useRef, useEffect, useState, useMemo, useCallback } from 'react';
import * as d3 from 'd3';
import { GuyIcon, GalIcon } from './Icons.jsx';
import Modal from './Modal.jsx';
import PersonForm from './PersonForm.jsx';
import { TIERS, CONN_COLORS, connColor } from '../../../shared/types.js';

// Layout constants (shared between layout computation and drop-zone detection)
const PAD = 28, PW = 68, PH = 56, LABEL_W = 90;
const DRAG_THRESHOLD = 5; // px of movement before a mousedown becomes a drag

const bp = { padding: '8px 20px', background: '#2d6a5a', color: '#fff', border: 'none',
             borderRadius: 8, fontSize: 14, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" };
const bs = { ...bp, background: '#e8e4df', color: '#3a3530' };
const BLANK = { name: '', gender: 'guys', tier: 'invest', description: '', groupId: '' };

export default function MapTab({
  people, groups, connections,
  genderFilter,
  onConnect, onDisconnect,
  onUpdatePerson, onAddGroup, onRemoveGroup,
}) {
  const svgWrap = useRef();
  const svgRef  = useRef();
  const [svgW, setSvgW]                 = useState(900);
  const [selectedId, setSelectedId]     = useState(null);
  const [connectMode, setConnectMode]   = useState('established');
  const [showGroupMgr, setShowGroupMgr] = useState(false);
  const [editTarget, setEditTarget]     = useState(null);
  const [form, setForm]                 = useState(BLANK);
  const [newGroupName,   setNewGroupName]   = useState('');
  const [newGroupGender, setNewGroupGender] = useState('guys');

  // ── Drag state ──────────────────────────────────────────────────
  // { personId, startCX, startCY, curCX, curCY }
  const [dragState, setDragState]   = useState(null);
  const [hoverZone, setHoverZone]   = useState(null);
  const hasDragMoved  = useRef(false);   // true once mouse moved > threshold
  const skipNextClick = useRef(false);   // suppresses onClick after a drag

  // ── Person display ordering (saved to localStorage) ──────────────
  const [personOrder, setPersonOrder] = useState(() => {
    try { return JSON.parse(localStorage.getItem('mm-order') || '[]'); }
    catch { return []; }
  });
  const saveOrder = useCallback((arr) => {
    setPersonOrder(arr);
    localStorage.setItem('mm-order', JSON.stringify(arr));
  }, []);

  // ── Refs used inside global drag handlers (avoids stale closures) ─
  // We bundle them all into one ref so the drag useEffect has a single dep.
  const live = useRef({});
  useEffect(() => {
    live.current = { people, personOrder, selectedId, connectMode, onUpdatePerson, saveOrder };
  });

  const zonesRef = useRef([]);  // drop zones, updated after layout

  // ── SVG container width ──────────────────────────────────────────
  useEffect(() => {
    if (!svgWrap.current) return;
    const ro = new ResizeObserver(() => setSvgW(svgWrap.current.clientWidth || 900));
    ro.observe(svgWrap.current);
    setSvgW(svgWrap.current.clientWidth || 900);
    return () => ro.disconnect();
  }, []);

  // ── d3 pan/zoom (skip .person-node so drag doesn't pan) ──────────
  useEffect(() => {
    if (!svgRef.current) return;
    const svg  = d3.select(svgRef.current);
    const g    = svg.select('.pan-group');
    const zoom = d3.zoom()
      .scaleExtent([0.35, 2.5])
      .filter((event) => !event.target.closest?.('.person-node'))
      .on('zoom', (e) => g.attr('transform', e.transform));
    svg.call(zoom);
    return () => svg.on('.zoom', null);
  }, []);

  // ── Connection count helper ──────────────────────────────────────
  const cc = useCallback(
    (pid) => connections.filter((c) => c.source === pid || c.target === pid).length,
    [connections],
  );

  // ── Layout (positions for every person + zone boxes) ─────────────
  const layout = useMemo(() => {
    const W = svgW;
    const filtered = people.filter((p) => genderFilter === 'all' || p.gender === genderFilter);
    const fGroups  = groups.filter((g)  => genderFilter === 'all' || g.gender === genderFilter);
    const pos = {};
    let y = 16;

    const oOf   = (id) => { const i = personOrder.indexOf(id); return i === -1 ? 9999 : i; };
    const sortP = (arr) => [...arr].sort((a, b) => oOf(a.id) - oOf(b.id));

    // D-Group boxes
    const dgPeople = filtered.filter((p) => p.tier === 'dgroup');
    if (fGroups.length > 0 && dgPeople.length > 0) {
      y += 24;
      const gap    = 16;
      const availW = W - PAD * 2;
      const boxW   = Math.min(280, Math.max(150,
        (availW - gap * (fGroups.length - 1)) / Math.max(1, fGroups.length)));
      let maxBoxH = 0;

      fGroups.forEach((grp, gi) => {
        const members = sortP(dgPeople.filter((p) => p.groupId === grp.id));
        const boxX = PAD + gi * (boxW + gap);
        if (members.length === 0) {
          pos[`__box_${grp.id}`] = { x: boxX, y, w: boxW, h: 52, name: grp.name, empty: true };
          maxBoxH = Math.max(maxBoxH, 52);
          return;
        }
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

      const unassigned = sortP(
        dgPeople.filter((p) => !p.groupId || !fGroups.find((g) => g.id === p.groupId)),
      );
      if (unassigned.length > 0) {
        const gi    = fGroups.length;
        const boxX  = PAD + gi * (boxW + gap);
        const cols  = Math.max(2, Math.min(3, Math.ceil(Math.sqrt(unassigned.length))));
        const rows  = Math.ceil(unassigned.length / cols);
        const h     = 30 + rows * PH + 8;
        maxBoxH     = Math.max(maxBoxH, h);
        const cellW = (boxW - 20) / cols;
        unassigned.forEach((p, pi) => {
          pos[p.id] = {
            x: boxX + 10 + cellW / 2 + (pi % cols) * cellW,
            y: y + 34 + Math.floor(pi / cols) * PH,
          };
        });
        pos['__box_unassigned'] = { x: boxX, y, w: boxW, h, name: 'Unassigned' };
      }

      Object.keys(pos).filter((k) => k.startsWith('__box_')).forEach((k) => { pos[k].h = maxBoxH; });
      y += maxBoxH + 24;
    }

    // Tier rows
    ['invest', 'involve', 'invite', 'intercede'].forEach((tier) => {
      const tp   = sortP(filtered.filter((p) => p.tier === tier));
      if (tp.length === 0 && tier !== 'involve') return;
      const cols = Math.max(1, Math.floor((W - PAD * 2 - LABEL_W) / PW));
      const rows = Math.max(1, Math.ceil(tp.length / cols));
      pos[`__tier_${tier}`] = { y, rows };
      tp.forEach((p, pi) => {
        pos[p.id] = { x: PAD + LABEL_W + (pi % cols) * PW + PW / 2, y: y + 12 + Math.floor(pi / cols) * PH };
      });
      y += rows * PH + 26;
    });

    return { pos, height: y + 30 };
  }, [people, groups, genderFilter, svgW, personOrder]);

  // Keep zones ref in sync with layout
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

  // ── Coordinate helpers ───────────────────────────────────────────
  const clientToSVG = useCallback((cx, cy) => {
    if (!svgRef.current) return [0, 0];
    const rect      = svgRef.current.getBoundingClientRect();
    const transform = d3.zoomTransform(svgRef.current);
    return transform.invert([cx - rect.left, cy - rect.top]);
  }, []);

  const findZone = useCallback((sx, sy) =>
    zonesRef.current.find((z) => sx >= z.x && sx <= z.x + z.w && sy >= z.y && sy <= z.y + z.h) || null,
  []);

  // ── Global mouse handlers (active only while dragging) ───────────
  const isDraggingActive = dragState !== null;
  useEffect(() => {
    if (!isDraggingActive) return;

    const onMove = (e) => {
      // hasDragMoved ref is read by onUp; personId etc. are in live.current
      const ds = dragState; // captured when effect was created (only personId + start coords needed)
      const dx = e.clientX - ds.startCX;
      const dy = e.clientY - ds.startCY;
      if (Math.sqrt(dx * dx + dy * dy) > DRAG_THRESHOLD) hasDragMoved.current = true;

      setDragState((prev) => prev ? { ...prev, curCX: e.clientX, curCY: e.clientY } : null);

      if (hasDragMoved.current) {
        const [sx, sy] = clientToSVG(e.clientX, e.clientY);
        setHoverZone(findZone(sx, sy));
      }
    };

    const onUp = (e) => {
      const ds       = dragState;
      const wasDrag  = hasDragMoved.current;
      hasDragMoved.current = false;
      setDragState(null);
      setHoverZone(null);
      document.body.style.userSelect = '';

      if (!wasDrag || !ds) return;

      // Tell the onClick handler to ignore the upcoming click
      skipNextClick.current = true;
      setTimeout(() => { skipNextClick.current = false; }, 150);

      const [sx, sy] = clientToSVG(e.clientX, e.clientY);
      const zone     = findZone(sx, sy);
      if (!zone) return;

      const { people: ppl, personOrder: order, onUpdatePerson: updPerson, saveOrder: saveOrd } = live.current;
      const person = ppl.find((p) => p.id === ds.personId);
      if (!person) return;

      // Persist tier / group change
      const newGroupId = zone.groupId ?? '';
      if (person.tier !== zone.tier || (person.groupId ?? '') !== newGroupId) {
        updPerson(ds.personId, { tier: zone.tier, groupId: newGroupId });
      }

      // Compute insertion index within the target zone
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

      const isBox  = zone.type === 'dgroup';
      const relX   = sx - zone.x - (isBox ? 10 : LABEL_W);
      const relY   = sy - zone.y - (isBox ? 34 : 12);
      const zW     = zone.w - (isBox ? 20 : LABEL_W);
      const cols   = Math.max(1, Math.floor(zW / PW));
      const dropCol = Math.max(0, Math.min(cols - 1, Math.floor(relX / PW)));
      const dropRow = Math.max(0, Math.floor(relY / PH));
      const insertIdx = Math.min(zoneMembers.length, dropRow * cols + dropCol);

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

    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup',   onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup',   onUp);
      document.body.style.userSelect = '';
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDraggingActive]); // intentionally minimal; live values accessed via refs

  // ── Person interaction handlers ──────────────────────────────────
  const handlePersonMouseDown = (e, pid) => {
    if (e.button !== 0) return;
    hasDragMoved.current = false;
    setDragState({ personId: pid, startCX: e.clientX, startCY: e.clientY, curCX: e.clientX, curCY: e.clientY });
  };

  const handlePersonClick = (pid) => {
    if (skipNextClick.current) { skipNextClick.current = false; return; }
    const curSel = live.current.selectedId;
    if (pid === curSel) {
      setSelectedId(null);                           // deselect
    } else if (curSel) {
      onConnect(curSel, pid, live.current.connectMode);
    } else {
      setSelectedId(pid);
    }
  };

  // ── Derived data ─────────────────────────────────────────────────
  const fPeople        = people.filter((p) => genderFilter === 'all' || p.gender === genderFilter);
  const fConns         = connections.filter((c) => layout.pos[c.source] && layout.pos[c.target]);
  const selectedPerson = people.find((p) => p.id === selectedId);
  const selectedConns  = connections.filter((c) => c.source === selectedId || c.target === selectedId);
  const unconnected    = people.filter((p) => cc(p.id) === 0 && p.tier !== 'intercede');
  const dragPerson     = dragState ? people.find((p) => p.id === dragState.personId) : null;

  const openEdit = (p) => {
    setEditTarget(p);
    setForm({ name: p.name, gender: p.gender, tier: p.tier, description: p.description, groupId: p.groupId ?? '' });
  };
  const handleUpdate   = () => { if (!editTarget) return; onUpdatePerson(editTarget.id, form); setEditTarget(null); };
  const handleAddGroup = () => {
    if (!newGroupName.trim()) return;
    onAddGroup({ name: newGroupName.trim(), gender: newGroupGender });
    setNewGroupName('');
  };

  // ── Render ───────────────────────────────────────────────────────
  return (
    <div style={{ display: 'flex', height: 'calc(100vh - 126px)', overflow: 'hidden' }}>

      {/* Ghost icon: follows cursor while dragging */}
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
        {/* Toolbar */}
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, zIndex: 5, padding: '8px 16px',
                      background: 'rgba(250,248,245,0.92)', borderBottom: '1px solid #eee',
                      display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap',
                      backdropFilter: 'blur(6px)' }}>
          <span style={{ fontSize: 12, color: '#999' }}>Click a person → click another to connect · Drag to rearrange</span>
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
          <button onClick={() => setShowGroupMgr(true)}
            style={{ padding: '3px 12px', borderRadius: 16, border: '1px solid #ccc',
                     background: '#fff', fontSize: 12, cursor: 'pointer', color: '#666',
                     fontFamily: "'DM Sans',sans-serif" }}>
            ⚙ Groups
          </button>
        </div>

        <svg ref={svgRef} width={svgW} height={Math.max(520, layout.height)}
          style={{ background: '#faf8f5', cursor: dragState ? 'grabbing' : 'grab' }}>
          <g className="pan-group">

            {/* Connection paths */}
            {fConns.map((c, ci) => {
              const s = layout.pos[c.source], t = layout.pos[c.target];
              if (!s || !t) return null;
              const mx = (s.x + t.x) / 2, my = (s.y + t.y) / 2;
              const dx = t.x - s.x,       dy = t.y - s.y;
              const len = Math.sqrt(dx * dx + dy * dy) || 1;
              const off  = 20 + (ci % 4) * 8;
              const side = ci % 2 === 0 ? 1 : -1;
              const cpx  = mx + (-dy / len) * off * side;
              const cpy  = my + ( dx / len) * off * side;
              const isSel = c.source === selectedId || c.target === selectedId;
              return (
                <path key={c.id}
                  d={`M${s.x},${s.y} Q${cpx},${cpy} ${t.x},${t.y}`}
                  fill="none"
                  stroke={isSel ? '#2d6a5a' : '#adb8b0'}
                  strokeWidth={c.type === 'planned' ? 1.2 : 2}
                  strokeDasharray={c.type === 'planned' ? '5,4' : 'none'}
                  opacity={isSel ? 0.85 : 0.3}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => { e.stopPropagation(); if (confirm('Remove this connection?')) onDisconnect(c.id); }}
                />
              );
            })}

            {/* D-Group boxes (highlight when hovered during drag) */}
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
                  <text x={b.x + 12} y={b.y + 18} fontSize={11} fontWeight={600}
                    fill={b.empty ? '#ccc' : '#777'} fontFamily="'DM Sans',sans-serif">
                    {b.name}
                  </text>
                </g>
              );
            })}

            {/* Tier row labels (highlight band when hovered during drag) */}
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
                  <text x={32} y={t.y + 14} fontSize={13} fontWeight={600} fill="#999" fontFamily="'DM Sans',sans-serif">
                    {TIERS[tier]?.label}
                  </text>
                  {TIERS[tier]?.desc && (
                    <text x={32} y={t.y + 28} fontSize={9.5} fill="#c4c0ba" fontFamily="'DM Sans',sans-serif">
                      {TIERS[tier].desc}
                    </text>
                  )}
                </g>
              );
            })}

            {/* D-GROUPS section heading */}
            {Object.keys(layout.pos).some((k) => k.startsWith('__box_')) && (
              <text x={28} y={28} fontSize={10.5} fontWeight={600} fill="#b0aba3"
                fontFamily="'DM Sans',sans-serif" letterSpacing="0.1em">D-GROUPS</text>
            )}

            {/* Person icons */}
            {fPeople.filter((p) => layout.pos[p.id]).map((p) => {
              const { x, y } = layout.pos[p.id];
              const n         = cc(p.id);
              const col       = connColor(n);
              const isSel     = p.id === selectedId;
              const isDragged = dragState?.personId === p.id && hasDragMoved.current;
              return (
                <g key={p.id}
                  className="person-node"
                  transform={`translate(${x},${y})`}
                  style={{ cursor: isDragged ? 'grabbing' : 'grab', opacity: isDragged ? 0.25 : 1 }}
                  onMouseDown={(e) => handlePersonMouseDown(e, p.id)}
                  onClick={(e) => { e.stopPropagation(); handlePersonClick(p.id); }}>
                  {isSel && <circle r={26} fill="none" stroke="#2d6a5a" strokeWidth={2} strokeDasharray="4,3" opacity={0.7} />}
                  {p.gender === 'guys' ? <GuyIcon color={col} /> : <GalIcon color={col} />}
                  <text y={22} textAnchor="middle" fontSize={10} fontFamily="'DM Sans',sans-serif"
                    fill="#666" fontWeight={isSel ? 600 : 400}>{p.name}</text>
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
      {selectedPerson ? (
        <div style={{ width: 250, background: '#fff', borderLeft: '1px solid #eee', padding: 16, overflow: 'auto', flexShrink: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontFamily: "'Newsreader',serif" }}>{selectedPerson.name}</h3>
            <button onClick={() => setSelectedId(null)}
              style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#888', fontSize: 16 }}>✕</button>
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
                    <button onClick={() => onDisconnect(c.id)}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ccc', fontSize: 14 }}>×</button>
                  </div>
                ) : null;
              })
          }
        </div>
      ) : unconnected.length > 0 ? (
        <div style={{ width: 220, background: '#fffaf3', borderLeft: '1px solid #f0e6d8', padding: 16, overflow: 'auto', flexShrink: 0 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: 14, fontFamily: "'Newsreader',serif", color: '#c98a2e' }}>
            Not Yet Connected
          </h4>
          <p style={{ fontSize: 11, color: '#bbb', margin: '0 0 8px' }}>
            No connections this month (excl. Intercede)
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
      ) : null}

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
