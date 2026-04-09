import { useState } from 'react';
import Modal from './Modal.jsx';
import { TIERS } from '../../../shared/types.js';

const ist = { width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
              fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 12, boxSizing: 'border-box' };
const sst = { ...ist, background: '#fff' };
const bp  = { padding: '8px 20px', background: '#2d6a5a', color: '#fff', border: 'none',
              borderRadius: 8, fontSize: 14, cursor: 'pointer', fontFamily: "'DM Sans',sans-serif" };
const bs  = { ...bp, background: '#e8e4df', color: '#3a3530' };

export default function ActionsTab({ actions, people, onAdd, onToggle, onDelete }) {
  const [show, setShow]       = useState(false);
  const [form, setForm]       = useState({ personId: '', text: '', dueDate: '' });

  const handleAdd = () => {
    if (!form.text.trim()) return;
    onAdd(form);
    setForm({ personId: '', text: '', dueDate: '' });
    setShow(false);
  };

  const sorted = [...actions].sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0));

  return (
    <div style={{ padding: 20, maxWidth: 700, margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 14 }}>
        <h2 style={{ margin: 0, fontFamily: "'Newsreader',serif", fontSize: 20 }}>Action Items</h2>
        <button onClick={() => setShow(true)} style={bp}>+ Add Action</button>
      </div>

      {actions.length === 0 && (
        <div style={{ padding: 40, textAlign: 'center', color: '#bbb', background: '#fff', borderRadius: 10 }}>
          No action items yet.
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {sorted.map((a) => {
          const person = people.find((p) => p.id === a.personId);
          return (
            <div
              key={a.id}
              style={{ background: '#fff', borderRadius: 10, padding: '12px 16px', display: 'flex',
                       alignItems: 'center', gap: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.05)',
                       opacity: a.status === 'done' ? 0.55 : 1 }}
            >
              <input
                type="checkbox"
                checked={a.status === 'done'}
                onChange={() => onToggle(a)}
                style={{ width: 18, height: 18, accentColor: '#2d6a5a' }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 500, textDecoration: a.status === 'done' ? 'line-through' : 'none' }}>
                  {a.text}
                </div>
                <div style={{ fontSize: 12, color: '#999', marginTop: 2 }}>
                  {person
                    ? <>{person.gender === 'guys' ? '🧑' : '👩'} {person.name}</>
                    : 'Unlinked'}
                  {a.dueDate && <span style={{ marginLeft: 8 }}>· Due {a.dueDate}</span>}
                </div>
              </div>
              <button
                onClick={() => onDelete(a.id)}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#ccc', fontSize: 18 }}
              >×</button>
            </div>
          );
        })}
      </div>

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
