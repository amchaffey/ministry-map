/**
 * @file   PersonForm.jsx
 * @brief  Controlled form fields for creating or editing a person record.
 *
 * This is a "controlled component" — it owns no state itself. The parent
 * passes `form` (current values) and `setForm` (updater), and this component
 * renders inputs that call `setForm` on every keystroke/selection. This is
 * the React equivalent of a view that reads from and writes to an external
 * model — the component is purely a rendering function over the props it receives.
 *
 * Reused in both PeopleTab (Add/Edit modals) and MapTab (Edit modal), which
 * is why it is factored out rather than inlined. Any change to the form
 * layout appears everywhere automatically.
 *
 * @param {object}   form     - Current form values: { name, gender, tier, groupId, description }
 * @param {function} setForm  - State setter from the parent's useState call
 * @param {Array}    groups   - Full list of groups (filtered by gender inside this component)
 */

import { TIERS } from '../../../shared/types.js';

// Shared inline style objects — defined at module scope so they are not
// recreated on every render. In JS, object literals are heap-allocated on
// each evaluation; hoisting them here is a minor perf and readability win.
const ist = { width: '100%', padding: '8px 12px', border: '1px solid #ddd', borderRadius: 8,
              fontSize: 14, fontFamily: "'DM Sans',sans-serif", marginBottom: 12, boxSizing: 'border-box' };
// Spread `...ist` copies all properties of `ist` into a new object, then
// overrides `background`. Like Rust's struct update syntax: `Style { background: '#fff', ..ist }`.
const sst = { ...ist, background: '#fff' };

export default function PersonForm({ form, setForm, groups }) {
  return (
    // Fragment `<>…</>` groups multiple elements without adding a wrapper DOM node.
    // Like returning a tuple from a Rust function instead of wrapping in a struct.
    <>
      <input
        placeholder="Name"
        value={form.name}
        // Arrow function inline handler: `(e) => setForm(...)` where `e` is
        // the DOM InputEvent. `e.target.value` is the current text in the input.
        // `(f) => ({ ...f, name: e.target.value })` is the functional update form:
        // spread the previous form state into a new object and override just `name`.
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
            // Clear groupId when switching away from dgroup tier — a person
            // in Invest/Involve/etc. cannot belong to a D-Group box.
            setForm((f) => ({ ...f, tier: e.target.value, groupId: e.target.value !== 'dgroup' ? '' : f.groupId }))
          }
          style={{ ...sst, flex: 1 }}
        >
          {/* Object.entries() returns [key, value] pairs — like Rust's
              HashMap::iter(). Here key = tier id ('invest'), value = { label, order }. */}
          {Object.entries(TIERS).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
      </div>

      {/* Conditional rendering: the group picker only appears for dgroup-tier people.
          `{condition && <JSX>}` renders the JSX when condition is truthy, nothing
          when falsy — like a short-circuit `if` with no else branch. */}
      {form.tier === 'dgroup' && (
        <select
          value={form.groupId}
          onChange={(e) => setForm((f) => ({ ...f, groupId: e.target.value }))}
          style={sst}
        >
          <option value="">— Select D-Group —</option>
          {/* Filter groups to match the selected gender so you can't assign
              a guy to a ladies' group. `.filter()` is like Rust's `.iter().filter()`. */}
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
