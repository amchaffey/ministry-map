/**
 * @file  HelpTab.jsx
 * @brief In-app user guide — explains every feature of the Ministry Map.
 *
 * Fully static; no props, no API calls. Organized as an accordion so users
 * can jump to the section they need without scrolling past everything else.
 */

import { useState } from 'react';

// ── Shared styles ─────────────────────────────────────────────────────────────
const GREEN   = '#2d6a5a';
const BODY    = '#3a3530';
const MUTED   = '#888';
const BORDER  = '#e8e4df';
const BG_SOFT = '#f7f5f2';

// ── Accordion section ─────────────────────────────────────────────────────────
function Section({ title, emoji, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div style={{ borderBottom: `1px solid ${BORDER}` }}>
      <button
        onClick={() => setOpen((o) => !o)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10,
          padding: '14px 0', background: 'none', border: 'none', cursor: 'pointer',
          textAlign: 'left', fontFamily: "'DM Sans',sans-serif",
        }}>
        <span style={{ fontSize: 18, width: 26, textAlign: 'center', flexShrink: 0 }}>{emoji}</span>
        <span style={{ flex: 1, fontWeight: 600, fontSize: 15, color: BODY }}>{title}</span>
        <span style={{ fontSize: 13, color: MUTED, marginRight: 2 }}>{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div style={{ paddingBottom: 20, paddingLeft: 36, paddingRight: 4 }}>
          {children}
        </div>
      )}
    </div>
  );
}

// ── Small helpers ─────────────────────────────────────────────────────────────
function P({ children }) {
  return <p style={{ margin: '0 0 10px', fontSize: 14, color: BODY, lineHeight: 1.6 }}>{children}</p>;
}

function H({ children }) {
  return (
    <h3 style={{
      margin: '16px 0 6px', fontSize: 13, fontWeight: 700, textTransform: 'uppercase',
      letterSpacing: '0.06em', color: GREEN, fontFamily: "'DM Sans',sans-serif",
    }}>
      {children}
    </h3>
  );
}

function Li({ children }) {
  return (
    <li style={{ fontSize: 14, color: BODY, lineHeight: 1.6, marginBottom: 5 }}>
      {children}
    </li>
  );
}

function Ul({ children }) {
  return <ul style={{ margin: '0 0 10px', paddingLeft: 18 }}>{children}</ul>;
}

function Tip({ children }) {
  return (
    <div style={{
      background: '#edf7f2', border: `1px solid #a8d5c2`, borderRadius: 8,
      padding: '10px 14px', margin: '10px 0', fontSize: 13, color: '#1f5244',
      lineHeight: 1.6,
    }}>
      <strong>Tip: </strong>{children}
    </div>
  );
}

function Badge({ children, color = GREEN }) {
  return (
    <span style={{
      display: 'inline-block', background: color, color: '#fff',
      borderRadius: 4, padding: '1px 7px', fontSize: 12, fontWeight: 600,
      verticalAlign: 'middle', margin: '0 2px',
    }}>
      {children}
    </span>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function HelpTab() {
  return (
    <div style={{ padding: '24px 20px 40px', maxWidth: 680, margin: '0 auto',
                  fontFamily: "'DM Sans',sans-serif" }}>

      <h1 style={{ fontFamily: "'Newsreader',serif", fontSize: 26, fontWeight: 600,
                   color: BODY, marginBottom: 4 }}>
        How to Use the Ministry Map
      </h1>
      <p style={{ fontSize: 14, color: MUTED, marginBottom: 24, lineHeight: 1.6 }}>
        Track and grow relationships in your house church — record connections, note who
        to invest in, and keep action items from every meeting in one place.
      </p>

      {/* ── 1. Getting Started ──────────────────────────────────────────────── */}
      <Section title="Getting Started" emoji="❔" defaultOpen>
        <H>The Five Tiers</H>
        <Ul>
          <Li><strong>D-Group</strong> — People in active discipleship groups (appear in labeled boxes).</Li>
          <Li><strong>Invest</strong> — Active house church attenders not yet in a D-Group.</Li>
          <Li><strong>Involve</strong> — Attended at least once but not consistently.</Li>
          <Li><strong>Invite</strong> — Not yet attending but may be interested.</Li>
          <Li><strong>Intercede</strong> — Kept in prayer; unlikely to attend.</Li>
        </Ul>

        <H>Guys / Ladies / All Filter</H>
        <P>The <Badge>Guys</Badge> <Badge>Ladies</Badge> <Badge>All</Badge> buttons in the top-right
           filter the entire app — the map, people list, and action items all update together.</P>

        <H>Typical Flow</H>
        <Ul>
          <Li>Start a <strong>Session</strong> when a meeting begins.</Li>
          <Li>Use the <strong>Map</strong> to record connections.</Li>
          <Li>Add <strong>People</strong> who attended for the first time.</Li>
          <Li>Review <strong>Action Items</strong> from the meeting.</Li>
          <Li>Close the session when the meeting ends.</Li>
        </Ul>
      </Section>

      {/* ── 2. Sessions ─────────────────────────────────────────────────────── */}
      <Section title="Sessions" emoji="📋">
        <P>A session records a single meeting — every connection and action item you create
           is linked to it so you can look back at any meeting later.</P>

        <H>Unlocking Session Management</H>
        <P>A password is required to start, edit, delete, or merge sessions. Enter it in the
           lock box at the top of the Sessions tab and click <strong>Unlock</strong>. The app
           stays unlocked across page refreshes until you click <strong>Lock</strong>.</P>
        <Tip>Viewing past sessions and exporting PDFs are always available without a password.</Tip>

        <H>Starting &amp; Closing a Session</H>
        <Ul>
          <Li>Click <strong>Start Session</strong>, optionally name it, then press <strong>Enter</strong> or <strong>Start</strong>.</Li>
          <Li>A pulsing green dot confirms a session is live.</Li>
          <Li>When the meeting ends, click <strong>Close Session</strong> to archive it.</Li>
        </Ul>
        <Tip>You must have a session active to make any changes to the map, people, or action items.</Tip>

        <H>Viewing &amp; Editing Past Sessions</H>
        <Ul>
          <Li>Click <strong>View</strong> to open a read-only map of that meeting. A <Badge color="#3a5f7a">READ ONLY</Badge> banner appears.</Li>
          <Li>Click <strong>Edit</strong> to reopen it for changes. A <Badge color="#7a4e2d">EDIT MODE</Badge> banner appears and an audit note is added automatically.</Li>
          <Li>Click <strong>Exit</strong> to close and return to the Sessions tab.</Li>
        </Ul>
        <Tip>View and Edit are hidden while a session is in progress — close the active session first.</Tip>

        <H>Renaming a Session</H>
        <P>Click directly on a session's name in the Past Sessions list to edit it inline. Press <strong>Enter</strong> or click away to save.</P>

        <H>Merging Sessions</H>
        <Ul>
          <Li>Check two or more sessions, then click <strong>Merge Selected →</strong>.</Li>
          <Li>Name the merged session and click <strong>Merge</strong>.</Li>
          <Li>Connections are combined and deduplicated into a new session.</Li>
        </Ul>

        <H>Exporting &amp; Deleting</H>
        <Ul>
          <Li><strong>Export PDF</strong> — downloads Guys map, Ladies map, and action items as a PDF.</Li>
          <Li><strong>Delete</strong> — removes the session record. Connections and action items remain in the database but become unlinked.</Li>
          <Li>To delete multiple at once, check the sessions and click <strong>Delete Selected</strong>.</Li>
        </Ul>
      </Section>

      {/* ── 3. The Map ──────────────────────────────────────────────────────── */}
      <Section title="The Map" emoji="🗺️">
        <H>Reading the Map</H>
        <P>Icon color shows how connected each person is:</P>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px' }}>
          {[['Grey', '#aaa', '0 connections'], ['Green', '#5aab8a', '1–2'], ['Gold', '#c9a84c', '3'],
            ['Orange', '#d4763a', '4'], ['Red', '#c94545', '5+']].map(([label, color, note]) => (
            <div key={label} style={{ display: 'flex', alignItems: 'center', gap: 6,
                                       background: BG_SOFT, borderRadius: 6, padding: '4px 10px' }}>
              <span style={{ width: 10, height: 10, borderRadius: '50%', background: color,
                             display: 'inline-block', flexShrink: 0 }} />
              <span style={{ fontSize: 13, color: BODY }}><strong>{label}</strong> — {note}</span>
            </div>
          ))}
        </div>

        <H>Connection Lines</H>
        <P>Lines are hidden by default to keep the map clean — icon colors still reflect each
           person's count. Click <Badge>Show Lines</Badge> in the toolbar to show all lines.
           Lines for the currently selected person are always visible.</P>

        <H>Creating a Connection</H>
        <Ul>
          <Li>Choose <strong>Established</strong> or <strong>Planned</strong> in the toolbar
              (Planned automatically creates an action item).</Li>
          <Li>Click a person to select them, then click a second person to draw the connection.</Li>
        </Ul>

        <H>Removing a Connection</H>
        <Ul>
          <Li>Select a person, then click someone already connected to them — the connection is removed immediately.</Li>
          <Li>Or click the <strong>×</strong> next to a connection in the side panel.</Li>
        </Ul>

        <H>Moving &amp; Reordering People</H>
        <Ul>
          <Li><strong>Drag</strong> a person to a new tier or D-Group to reassign them.</Li>
          <Li>Click <Badge>Reorder</Badge> on a tier to rearrange people within it — select a person then use the arrow buttons or <strong>← →</strong> keys.</Li>
        </Ul>

        <H>D-Groups</H>
        <P>Click <strong>⚙ Groups</strong> in the toolbar to create or delete D-Groups. Drag people into a D-Group box to assign them.</P>

        <H>Side Panel</H>
        <P>Selecting a person opens a panel showing their details and connections. When no one is selected, it lists anyone with zero connections so no one gets overlooked. Collapse it with the tab on its edge — it stays collapsed until you reopen it.</P>

        <H>Exporting the Map</H>
        <P>When no session is active, an <Badge>Export PDF</Badge> button appears in the top-right corner of the map — downloads a clean two-page roster (Guys and Ladies, no connection lines).</P>
      </Section>

      {/* ── 4. People ───────────────────────────────────────────────────────── */}
      <Section title="People" emoji="👥">
        <P>Add, edit, and delete people from the <strong>People</strong> tab. You can also
           select someone on the map and click <strong>Edit details →</strong> in the side panel.</P>
        <Ul>
          <Li>Assign a <strong>tier</strong> and optionally a <strong>D-Group</strong> (D-Group tier only).</Li>
          <Li>Use the <strong>Notes</strong> field for background, how you met, etc.</Li>
          <Li>Changing someone's gender clears their D-Group assignment.</Li>
          <Li>Deleting a person also removes all their connections and action items.</Li>
        </Ul>
        <Tip>The search box and tier dropdown on the People tab make it easy to find someone in a long list.</Tip>
      </Section>

      {/* ── 5. Action Items ─────────────────────────────────────────────────── */}
      <Section title="Action Items" emoji="✅">
        <P>Action items are follow-up tasks tied to people. They're created automatically
           when you draw a <strong>Planned</strong> connection, or manually via <strong>+ Add Action</strong>.</P>
        <Ul>
          <Li>Click the <strong>text</strong> of any action item to edit it inline.</Li>
          <Li>Check the checkbox to mark it done — it moves to the bottom of the list.</Li>
          <Li>Click <strong>×</strong> to delete it.</Li>
        </Ul>
      </Section>

      {/* ── 6. Tips & Shortcuts ─────────────────────────────────────────────── */}
      <Section title="Tips & Shortcuts" emoji="⌨️">
        <Ul>
          <Li><strong>Everything saves automatically</strong> — no Save button needed.</Li>
          <Li><strong>All data is shared</strong> across every device that accesses the app.</Li>
          <Li><strong>Enter</strong> confirms any open form; <strong>Escape</strong> cancels it.</Li>
          <Li><strong>← →</strong> arrow keys move a person while reorder mode is active.</Li>
          <Li><strong>Scroll / pinch</strong> to zoom; <strong>drag empty space</strong> to pan the map.</Li>
          <Li>Click <strong>Hide</strong> in the header to collapse it and give more room to the map.</Li>
        </Ul>
      </Section>

      {/* ── Footer ─────────────────────────────────────────────────────────── */}
      <div style={{ padding: '20px 0 8px', textAlign: 'center', color: MUTED, fontSize: 13 }}>
        Found a bug or have a suggestion?{' '}
        <a
          href="https://github.com/amchaffey/ministry-map"
          target="_blank"
          rel="noreferrer"
          style={{ color: GREEN, fontWeight: 600 }}>
          Report it on GitHub
        </a>
      </div>

    </div>
  );
}
