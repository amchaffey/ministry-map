/**
 * @file   PeopleTab.jsx
 * @brief  People tab — sortable, filterable table of all people with
 *         inline edit and delete actions.
 *
 * Displays every person as a table row with their tier, D-Group, connection
 * count (color-coded), and notes. Supports filtering by tier, gender (passed
 * in from App.jsx), and free-text search. Add and Edit operations open a
 * shared PersonForm inside a Modal.
 *
 * Like ActionsTab, this component owns only transient UI state (search text,
 * filter selection, which modal is open, current form values). All persistent
 * data flows in as props and changes flow out via callbacks.
 *
 * @param {Array}    people       - Full people list
 * @param {Array}    groups       - Full groups list (for resolving group names)
 * @param {Array}    connections  - Current session's connections (for counting)
 * @param {string}   genderFilter - 'all' | 'guys' | 'ladies' (from App header)
 * @param {function} onAdd        - Create a new person
 * @param {function} onUpdate     - Update an existing person by id
 * @param {function} onDelete     - Delete a person by id
 */

import { useState }              from 'react';
import Modal                     from './Modal.jsx';
import PersonForm                from './PersonForm.jsx';
import { TIERS, connColor }      from '../../../shared/types.js';

const ist = { width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
              fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 0, boxSizing: 'border-box' };
const sst = { ...ist, background: '#fff' };
const bp  = { padding: '8px 20px', background: '#2d6a5a', color: '#fff', border: 'none',
              borderRadius: 8, fontSize: 14, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" };
const bs  = { ...bp, background: '#e8e4df', color: '#3a3530' };

// Default blank form values — extracted as a constant so both "reset after
// add" and "open fresh add modal" use the identical starting state.
const BLANK = { name: '', gender: 'guys', tier: 'invest', description: '', groupId: '' };

export default function PeopleTab({ people, groups, connections, genderFilter, onAdd, onUpdate, onDelete }) {
  const [search,     setSearch]     = useState('');
  const [tierFilter, setTierFilter] = useState('all');
  const [editTarget, setEditTarget] = useState(null);  // the person object being edited, or null
  const [showAdd,    setShowAdd]    = useState(false);
  const [form,       setForm]       = useState(BLANK);

  // Count connections for a given person id — used for the color-coded badge.
  // Arrow function closed over `connections` prop. Recalculated inline on
  // each render; for ~60 people this is fast enough to not need memoization.
  const cc = (pid) => connections.filter((c) => c.type === 'established' && (c.source === pid || c.target === pid)).length;

  // Build the filtered + sorted list of people to display.
  // `[...people]` creates a shallow copy before sorting — Array.sort() mutates
  // in place, and mutating a prop directly would be a bug (React expects props
  // to be treated as immutable, like a Rust shared reference).
  const filtered = [...people]
    .filter((p) => {
      if (tierFilter !== 'all' && p.tier !== tierFilter) return false;
      if (genderFilter !== 'all' && p.gender !== genderFilter) return false;
      if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    })
    // Sort by tier order (D-Group first, Intercede last) so the table is
    // grouped by relational proximity rather than alphabetically.
    .sort((a, b) => (TIERS[a.tier]?.order ?? 0) - (TIERS[b.tier]?.order ?? 0));

  const handleAdd = () => {
    if (!form.name.trim()) return;
    onAdd(form);
    setForm(BLANK);
    setShowAdd(false);
  };

  const handleUpdate = () => {
    if (!editTarget) return;
    onUpdate(editTarget.id, form);
    setEditTarget(null);
  };

  // Pre-populate the edit form with the existing person's values.
  // `?? ''` ensures groupId is never undefined (which would make the select
  // uncontrolled — a React footgun where undefined value = uncontrolled input).
  const openEdit = (p) => {
    setEditTarget(p);
    setForm({ name: p.name, gender: p.gender, tier: p.tier, description: p.description, groupId: p.groupId ?? '' });
  };

  return (
    <div style={{ padding: 20, maxWidth: 920, margin: '0 auto' }}>
      {/* Filter toolbar */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <input
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ ...ist, maxWidth: 200 }}
        />
        <select value={tierFilter} onChange={(e) => setTierFilter(e.target.value)} style={{ ...sst, maxWidth: 150 }}>
          <option value="all">All Tiers</option>
          {Object.entries(TIERS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <div style={{ flex: 1 }} />
        <button
          onClick={() => {
            setShowAdd(true);
            // Pre-select the active gender filter so new people default to
            // the currently displayed gender, falling back to 'guys' for 'all'.
            setForm({ ...BLANK, gender: genderFilter === 'all' ? 'guys' : genderFilter });
          }}
          style={bp}
        >+ Add Person</button>
      </div>

      {/* People table */}
      <div style={{ background: '#fff', borderRadius: 10, overflow: 'hidden', boxShadow: '0 1px 4px rgba(0,0,0,0.06)' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr style={{ background: '#f6f4f1', textAlign: 'left' }}>
              <th style={{ padding: '10px 14px', fontWeight: 600 }}>Name</th>
              <th style={{ padding: '10px 14px', fontWeight: 600 }}>Tier</th>
              <th style={{ padding: '10px 14px', fontWeight: 600 }}>Group</th>
              <th style={{ padding: '10px 14px', fontWeight: 600, textAlign: 'center' }}>Conn.</th>
              <th style={{ padding: '10px 14px', fontWeight: 600 }}>Notes</th>
              <th style={{ padding: '10px 14px' }} />
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id} style={{ borderTop: '1px solid #f0ede8' }}>
                <td style={{ padding: '9px 14px', fontWeight: 500 }}>
                  <span style={{ fontSize: 13, marginRight: 4 }}>{p.gender === 'guys' ? '🧑' : '👩'}</span>
                  {p.name}
                </td>
                <td style={{ padding: '9px 14px', fontSize: 12 }}>{TIERS[p.tier]?.label}</td>
                <td style={{ padding: '9px 14px', fontSize: 12, color: '#888' }}>
                  {/* Optional chaining `?.name` returns undefined if no group found,
                      then `?? '—'` falls back to a dash. Equivalent to:
                      groups.find(...).map(|g| g.name).unwrap_or("—") in Rust. */}
                  {p.tier === 'dgroup' ? (groups.find((g) => g.id === p.groupId)?.name ?? '—') : ''}
                </td>
                <td style={{ padding: '9px 14px', textAlign: 'center' }}>
                  <span style={{ fontWeight: 600, color: connColor(cc(p.id)) }}>{cc(p.id)}</span>
                </td>
                <td style={{ padding: '9px 14px', fontSize: 12, color: '#888', maxWidth: 180,
                             overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {p.description || '—'}
                </td>
                <td style={{ padding: '9px 14px', whiteSpace: 'nowrap' }}>
                  <button onClick={() => openEdit(p)}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#4a7fb5', fontSize: 13 }}>
                    Edit
                  </button>
                  {/* `confirm()` is a browser built-in blocking dialog — a quick
                      guard against accidental deletes without building a custom
                      confirmation modal. */}
                  <button
                    onClick={() => { if (confirm(`Remove ${p.name}?`)) onDelete(p.id); }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#c96b8b', fontSize: 13, marginLeft: 6 }}
                  >×</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {filtered.length === 0 && (
          <div style={{ padding: 24, textAlign: 'center', color: '#bbb' }}>No results.</div>
        )}
      </div>

      {/* Add person modal */}
      {showAdd && (
        <Modal title="Add Person" onClose={() => setShowAdd(false)}>
          <PersonForm form={form} setForm={setForm} groups={groups} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setShowAdd(false)} style={bs}>Cancel</button>
            <button onClick={handleAdd} style={bp}>Add</button>
          </div>
        </Modal>
      )}

      {/* Edit person modal — editTarget acts as the open/close flag */}
      {editTarget && (
        <Modal title="Edit Person" onClose={() => setEditTarget(null)}>
          <PersonForm form={form} setForm={setForm} groups={groups} />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setEditTarget(null)} style={bs}>Cancel</button>
            <button onClick={handleUpdate} style={bp}>Save</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
