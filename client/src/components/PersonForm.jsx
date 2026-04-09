import { TIERS } from '../../../shared/types.js';

const ist = { width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
              fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 12, boxSizing: 'border-box' };
const sst = { ...ist, background: '#fff' };

export default function PersonForm({ form, setForm, groups }) {
  return (
    <>
      <input
        placeholder="Name"
        value={form.name}
        onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
        style={ist}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <select
          value={form.gender}
          onChange={(e) => setForm((f) => ({ ...f, gender: e.target.value, groupId: '' }))}
          style={{ ...sst, flex: 1 }}
        >
          <option value="guys">Guys</option>
          <option value="ladies">Ladies</option>
        </select>
        <select
          value={form.tier}
          onChange={(e) =>
            setForm((f) => ({ ...f, tier: e.target.value, groupId: e.target.value !== 'dgroup' ? '' : f.groupId }))
          }
          style={{ ...sst, flex: 1 }}
        >
          {Object.entries(TIERS).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
      </div>
      {form.tier === 'dgroup' && (
        <select
          value={form.groupId}
          onChange={(e) => setForm((f) => ({ ...f, groupId: e.target.value }))}
          style={sst}
        >
          <option value="">— Select D-Group —</option>
          {groups.filter((g) => g.gender === form.gender).map((g) => (
            <option key={g.id} value={g.id}>{g.name}</option>
          ))}
        </select>
      )}
      <textarea
        placeholder="Notes about this person (optional)"
        value={form.description}
        onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
        style={{ ...ist, minHeight: 56, resize: 'vertical' }}
      />
    </>
  );
}
