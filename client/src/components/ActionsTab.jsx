/**
 * @file   ActionsTab.jsx
 * @brief  Action items tab — displays ministry to-do list with add/toggle/delete.
 *
 * Renders a sorted list of action items (open items first, done items last)
 * with a checkbox to toggle completion status and a button to delete.
 * A modal form allows adding new items, optionally linked to a person.
 *
 * This component owns no server state — all data flows in via props from
 * App.jsx. It owns only transient UI state: whether the add modal is open
 * and the current contents of the add form.
 *
 * @param {Array}    actions   - All action items for the current session
 * @param {Array}    people    - Full people list (used to show linked person name)
 * @param {function} onAdd     - Create a new action item
 * @param {function} onToggle  - Toggle an item between 'open' and 'done'
 * @param {function} onDelete  - Delete an action item by id
 */

import { useState } from 'react';
import Modal        from './Modal.jsx';
import { TIERS }   from '../../../shared/types.js';

// Shared button and input style objects — module-scope constants so they
// are not reallocated on every render call.
const ist = { width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
              fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 12, boxSizing: 'border-box' };
const sst = { ...ist, background: '#fff' };
const bp  = { padding: '8px 20px', background: '#2d6a5a', color: '#fff', border: 'none',
              borderRadius: 8, fontSize: 14, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" };
const bs  = { ...bp, background: '#e8e4df', color: '#3a3530' };

export default function ActionsTab({ actions, people, readOnly = false, onAdd, onToggle, onUpdate, onDelete }) {
  const [show,        setShow]        = useState(false);
  const [form,        setForm]        = useState({ personId: '', text: '', dueDate: '' });
  const [editingId,   setEditingId]   = useState(null);
  const [editingText, setEditingText] = useState('');

  const handleAdd = () => {
    if (!form.text.trim()) return;
    onAdd(form);
    // Reset form to blank and close modal after submit.
    setForm({ personId: '', text: '', dueDate: '' });
    setShow(false);
  };

  // Sort: open items before done items. The ternary produces 0 or 1 for each
  // item; subtracting gives -1, 0, or 1 — the standard comparator contract
  // for Array.sort(), like implementing Ord in Rust.
  const sorted = [...actions].sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0));

  return (
    <div style={{ padding: 20, maxWidth: 700, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontFamily: "'Newsreader',serif", fontSize: 20 }}>Action Items</h2>
        {!readOnly && <button onClick={() => setShow(true)} style={bp}>+ Add Action</button>}
      </div>

      {actions.length === 0 && (
        <div style={{ padding: 40, textAlign: 'center', color: '#bbb', background: '#fff', borderRadius: 10 }}>
          No action items yet.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sorted.map((a) => {
          // Look up the linked person by id. `people.find()` returns undefined
          // if no match — like Rust's `.iter().find()` returning Option<&Person>.
          const person = people.find((p) => p.id === a.personId);
          return (
            <div
              key={a.id}
              style={{ background: '#fff', borderRadius: 10, padding: '12px 16px', display: 'flex',
                       alignItems: 'center', gap: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                       // Reduce opacity for done items as a visual "faded" state
                       opacity: a.status === 'done' ? 0.55 : 1 }}
            >
              <input
                type="checkbox"
                checked={a.status === 'done'}
                onChange={() => !readOnly && onToggle(a)}
                disabled={readOnly}
                style={{ width: 18, height: 18, accentColor: '#2d6a5a' }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 500, textDecoration: a.status === 'done' ? 'line-through' : 'none' }}>
                  {!readOnly && editingId === a.id ? (
                    <input
                      autoFocus
                      value={editingText}
                      onChange={(e) => setEditingText(e.target.value)}
                      onBlur={() => { onUpdate(a.id, { text: editingText.trim() }); setEditingId(null); }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') { onUpdate(a.id, { text: editingText.trim() }); setEditingId(null); }
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      style={{ fontWeight: 500, fontSize: 14, fontFamily: "'DM Sans',sans-serif",
                               border: 'none', borderBottom: '1px dashed #ccc', outline: 'none',
                               background: 'transparent', width: '100%' }}
                    />
                  ) : (
                    <span
                      onClick={!readOnly ? () => { setEditingId(a.id); setEditingText(a.text); } : undefined}
                      style={{ cursor: readOnly ? 'default' : 'text' }}>
                      {a.text}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: '#999', marginTop: 2 }}>
                  {/* JSX expression: `<>…</>` is a fragment used inline here so
                      we can render two sibling nodes (emoji + name) without a
                      wrapping <span>. The ternary falls back to 'Unlinked' when
                      no person is found — handling the None branch of the Option. */}
                  {person
                    ? <>{person.gender === 'guys' ? '🧑' : '👩'} {person.name}</>
                    : 'Unlinked'}
                  {a.dueDate && <span style={{ marginLeft: 8 }}>· Due {a.dueDate}</span>}
                </div>
              </div>
              {!readOnly && (
                <button
                  onClick={() => onDelete(a.id)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ccc', fontSize: 18 }}
                >×</button>
              )}
            </div>
          );
        })}
      </div>

      {/* Add action modal — only rendered when show === true */}
      {show && (
        <Modal title="Add Action Item" onClose={() => setShow(false)}>
          <textarea
            placeholder="What needs to be done?"
            value={form.text}
            onChange={(e) => setForm((f) => ({ ...f, text: e.target.value }))}
            style={{ ...ist, minHeight: 56 }}
          />
          <select
            value={form.personId}
            onChange={(e) => setForm((f) => ({ ...f, personId: e.target.value }))}
            style={sst}
          >
            <option value="">Link to person (optional)</option>
            {/* Sort alphabetically for the dropdown. `localeCompare` is the
                locale-aware string comparator — like Rust's str::cmp but
                aware of language-specific sorting rules. */}
            {[...people].sort((a, b) => a.name.localeCompare(b.name)).map((p) => (
              <option key={p.id} value={p.id}>{p.name} ({TIERS[p.tier]?.label})</option>
            ))}
          </select>
          <input
            type="date"
            value={form.dueDate}
            onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
            style={ist}
          />
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={() => setShow(false)} style={bs}>Cancel</button>
            <button onClick={handleAdd} style={bp}>Add</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
