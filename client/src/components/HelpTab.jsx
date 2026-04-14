/**
 * @file  HelpTab.jsx
 * @brief In-app user guide — explains every feature of the Ministry Map
 *        for someone using it for the first time.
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

      {/* Page heading */}
      <h1 style={{ fontFamily: "'Newsreader',serif", fontSize: 26, fontWeight: 600,
                   color: BODY, marginBottom: 4 }}>
        How to Use the Ministry Map
      </h1>
      <p style={{ fontSize: 14, color: MUTED, marginBottom: 24, lineHeight: 1.6 }}>
        The Ministry Map helps you track and grow relationships in your house church.
        Record who has connected with whom, note who you want to invest in, and keep
        action items from every meeting all in one place. Click any section below to learn more.
      </p>

      {/* ── 1. Getting Started ──────────────────────────────────────────────── */}
      <Section title="Getting Started" emoji="❔" defaultOpen>
        <H>The Five Tiers</H>
        <P>Every person on the map belongs to one of five tiers:</P>
        <Ul>
          <Li><strong>D-Group</strong> — People in active discipleship groups. They appear inside labeled boxes.</Li>
          <Li><strong>Invest</strong> — People who are not currently in discipleship groups but are active 
          attenders of the house church.</Li>
          <Li><strong>Involve</strong> — People who have attended house church at least once but not consistently.</Li>
          <Li><strong>Invite</strong> — People who have not attended house church but may be interested. 
          They may have attended an event or a "fun" night</Li>
          <Li><strong>Intercede</strong> — People who are probably not interested in house church but want to keep in prayer.</Li>
        </Ul>

        <H>Guys / Ladies / All Filter</H>
        <P>The three buttons in the top-right corner — <Badge>Guys</Badge> <Badge>Ladies</Badge> <Badge>All</Badge> —
           filter the entire app. The map, people list, and action items all update
           to show only the selected group. Start on <strong>Guys</strong> or <strong>Ladies</strong> so the
           map stays readable; switch to <strong>All</strong> when you want the full picture.</P>

        <H>Typical Flow</H>
        <Ul>
          <Li>Start a <strong>Session</strong> when a meeting begins.</Li>
          <Li>Use the <strong>Map</strong> to record who connected with whom.</Li>
          <Li>Add <strong>People</strong> who attended for the first time.</Li>
          <Li>Review <strong>Action Items</strong> that were created during the meeting.</Li>
          <Li>Close the session when the meeting ends to archive everything.</Li>
        </Ul>
      </Section>

      {/* ── 2. Sessions ─────────────────────────────────────────────────────── */}
      <Section title="Sessions" emoji="📋">
        <P>A session is a recording of a single meeting. Every connection and action item
           you create is automatically linked to the current session so you can look back
           at any meeting later.</P>

        <H>Sessions gate all editing</H>
        <P>You must have an active session (or be in Edit Mode on a past session) before
           you can make any changes. Without a session the entire app is read-only.
           A session is required to:</P>
        <Ul>
          <Li>Draw or remove connections on the map.</Li>
          <Li>Drag people to different tiers or D-Groups, or use the Reorder button to rearrange them within a tier.</Li>
          <Li>Add, edit, or delete people.</Li>
          <Li>Create or delete D-Groups.</Li>
          <Li>Add action items.</Li>
        </Ul>
        <Tip>Start a session at the beginning of every meeting — it only takes a few seconds and unlocks everything.</Tip>

        <H>Starting a Session</H>
        <Ul>
          <Li>Go to the <strong>Sessions</strong> tab.</Li>
          <Li>Click <strong>Start Session</strong>.</Li>
          <Li>Optionally type a name (e.g. "Joe's D-Group") — press <strong>Enter</strong> or click <strong>Start</strong>.</Li>
          <Li>A pulsing green dot in the Sessions tab confirms a session is live.</Li>
        </Ul>

        <H>Closing a Session</H>
        <Ul>
          <Li>When the meeting ends, go to the <strong>Sessions</strong> tab and click <strong>Close Session</strong>.</Li>
          <Li>Confirm the prompt. The session is archived and appears in Past Sessions.</Li>
        </Ul>

        <H>Viewing a Past Session</H>
        <Ul>
          <Li>Find the session in the <strong>Past Sessions</strong> list.</Li>
          <Li>Click <strong>View</strong> to open a read-only map showing exactly what was recorded.</Li>
          <Li>A <Badge color="#888">READ ONLY</Badge> banner appears at the top. Click <strong>Exit</strong> to return to the live view.</Li>
        </Ul>

        <H>Editing a Past Session</H>
        <Ul>
          <Li>Click <strong>Edit</strong> on any past session to reopen it for changes.</Li>
          <Li>An <Badge color="#2a5a8a">EDIT MODE</Badge> banner confirms you are editing, not viewing.</Li>
          <Li>An audit note is automatically added to record when the session was edited.</Li>
          <Li>Click <strong>Exit</strong> to return to the live view when done.</Li>
        </Ul>

        <H>Merging Sessions</H>
        <Ul>
          <Li>Check the checkbox on two or more past sessions.</Li>
          <Li>A merge bar appears — click <strong>Merge Selected →</strong>.</Li>
          <Li>Type a name for the merged session and click <strong>Merge</strong>.</Li>
          <Li><strong>Connections</strong> from all selected sessions are combined (deduplicated) into one merged session.</Li>
          <Li><strong>People positions, tiers, and D-Groups are not affected by a merge</strong> — they always reflect
              the current live state of the database, which is the result of whatever was done in the most recent session.</Li>
        </Ul>
        <Tip>Because the live state is always "newest session wins," merging is purely about combining the
             connection history from multiple sessions — not about restoring any particular snapshot.</Tip>

        <H>Exporting a Session</H>
        <Ul>
          <Li>Click <strong>Export PDF</strong> on any past session.</Li>
          <Li>A PDF downloads with the Guys map on one page, the Ladies map on the next,
              and all action items on a final page.</Li>
        </Ul>

        <H>Deleting a Session</H>
        <Ul>
          <Li>Click <strong>Delete</strong> on a past session and confirm.</Li>
          <Li>The session record is removed, but the people, connections, and action items
              that were created remain in the database — they just become unlinked.</Li>
        </Ul>
      </Section>

      {/* ── 3. The Map ──────────────────────────────────────────────────────── */}
      <Section title="The Map" emoji="🗺️">
        <H>Reading the Map</H>
        <P>Each person appears as an icon — a standing figure for guys, a dress silhouette
           for ladies. The icon color shows how connected they are:</P>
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

        <H>Creating a Connection</H>
        <Ul>
          <Li>Make sure a session is active first (see Sessions above).</Li>
          <Li>Choose the connection type in the toolbar:
            <br /><strong>━ Established</strong> — a connection that has already happened.
            <br /><strong>╌ Planned</strong> — a connection you intend to make (creates an action item automatically).
          </Li>
          <Li>Click a person to select them (a green ring appears).</Li>
          <Li>Click a second person to draw the connection line between them.</Li>
        </Ul>

        <H>Removing a Connection</H>
        <Ul>
          <Li>Click the connection line on the map — a confirmation dialog appears.</Li>
          <Li>Alternatively, select a person, then click the <strong>×</strong> next to a connection in the right-hand panel.</Li>
        </Ul>

        <H>Moving People Between Tiers (Drag & Drop)</H>
        <Ul>
          <Li>Click and hold a person icon, then drag it to a new tier or D-Group.</Li>
          <Li>Zones highlight in green as you hover over a valid drop target.</Li>
          <Li>Release to drop — the person lands at the end of the destination zone.</Li>
          <Li>The updated position is saved to the server immediately.</Li>
        </Ul>

        <H>Reordering Within a Tier</H>
        <P>Each tier has a small <Badge>Reorder</Badge> button in its label area. Use it to rearrange
           people within that tier without changing their tier assignment.</P>
        <Ul>
          <Li>Click <Badge>Reorder</Badge> on a tier to enter reorder mode — other tiers and D-Groups dim.</Li>
          <Li>Click any person in that tier to select them (an amber ring appears).</Li>
          <Li><strong>◀</strong> and <strong>▶</strong> arrow buttons appear on either side of the selected person.
              If they are already at the far left or right, only the inward arrow is shown.</Li>
          <Li>Click an arrow to move the person one slot in that direction.</Li>
          <Li>Click the same person again to deselect, or click a different person to switch selection.</Li>
          <Li>Click <Badge>✓ Done</Badge> (the same button) to exit reorder mode.</Li>
        </Ul>
        <Tip>You can also use the <strong>← →</strong> keyboard arrow keys to move the selected person
             while reorder mode is active.</Tip>

        <H>Zoom & Pan</H>
        <Ul>
          <Li><strong>Scroll wheel</strong> or <strong>pinch</strong> to zoom in and out.</Li>
          <Li><strong>Click and drag on empty space</strong> to pan around.</Li>
        </Ul>

        <H>D-Groups</H>
        <Ul>
          <Li>D-Groups are bounded boxes in the top section of the map.</Li>
          <Li>Click the <strong>⚙ Groups</strong> button in the toolbar to create or delete a D-Group.</Li>
          <Li>Each D-Group has a gender (Guys or Ladies) and a name.</Li>
          <Li>Drag people into a D-Group box to assign them to it.</Li>
        </Ul>

        <H>Side Panel</H>
        <Ul>
          <Li>When a person is selected, a panel on the right shows their details and all connections.</Li>
          <Li>Click <strong>Edit details →</strong> in the panel to edit that person's information.</Li>
          <Li>When no one is selected, the panel lists anyone with zero connections so no one gets overlooked.</Li>
          <Li>The panel can be collapsed by clicking the narrow tab on its edge to free up map space.</Li>
        </Ul>
      </Section>

      {/* ── 4. People ───────────────────────────────────────────────────────── */}
      <Section title="People" emoji="👥">
        <H>Adding a Person</H>
        <Ul>
          <Li>Go to the <strong>People</strong> tab and click <strong>+ Add Person</strong>.</Li>
          <Li>Fill in their name, gender, and tier.</Li>
          <Li>If their tier is <strong>D-Group</strong>, an extra field lets you assign them to a specific group.</Li>
          <Li>The <strong>Notes</strong> field is for anything relevant — background, how you met, etc.</Li>
          <Li>Click <strong>Save</strong>. They appear on the map immediately.</Li>
        </Ul>

        <H>Editing a Person</H>
        <Ul>
          <Li>In the <strong>People</strong> tab, click <strong>Edit</strong> in their row.</Li>
          <Li>Or select them on the map and click <strong>Edit details →</strong> in the side panel.</Li>
          <Li>Changing someone's gender will clear their D-Group assignment (guys and ladies have separate groups).</Li>
        </Ul>

        <H>Deleting a Person</H>
        <Ul>
          <Li>Click <strong>Delete</strong> in their row on the People tab and confirm.</Li>
          <Li>This also removes all of their connections and action items.</Li>
        </Ul>

        <H>Searching & Filtering</H>
        <Ul>
          <Li>The search box on the People tab filters by name as you type.</Li>
          <Li>The tier dropdown filters the list to a single tier.</Li>
          <Li>The <strong>Guys / Ladies / All</strong> filter in the header also applies here.</Li>
        </Ul>
      </Section>

      {/* ── 5. Action Items ─────────────────────────────────────────────────── */}
      <Section title="Action Items" emoji="✅">
        <P>Action items are follow-up tasks tied to specific people. They help you remember
           what to do before the next meeting.</P>

        <H>How They're Created</H>
        <Ul>
          <Li>Automatically when you draw a <strong>Planned</strong> connection on the map.</Li>
          <Li>Manually by clicking <strong>+ Add Action</strong> on the <strong>Actions</strong> tab.</Li>
        </Ul>

        <H>Adding an Action Manually</H>
        <Ul>
          <Li>Click <strong>+ Add Action</strong> on the Actions tab.</Li>
          <Li>Type what needs to be done.</Li>
          <Li>Optionally link it to a person using the dropdown.</Li>
          <Li>Optionally set a due date.</Li>
          <Li>Click <strong>Add</strong>.</Li>
        </Ul>

        <H>Completing an Action</H>
        <Ul>
          <Li>Check the checkbox next to the action. The text becomes strikethrough and the item moves to the bottom of the list.</Li>
          <Li>Uncheck it to reopen it.</Li>
        </Ul>

        <H>Deleting an Action</H>
        <Ul>
          <Li>Click the <strong>×</strong> button at the end of the action item row.</Li>
        </Ul>
      </Section>

      {/* ── 6. Tips & Shortcuts ─────────────────────────────────────────────── */}
      <Section title="Tips & Keyboard Shortcuts" emoji="⌨️">
        <H>Keyboard Shortcuts</H>
        <Ul>
          <Li><strong>Enter</strong> — confirm any open form (session name, D-Group name, action text).</Li>
          <Li><strong>Escape</strong> — cancel any open form or close a modal.</Li>
          <Li><strong>← →</strong> — while reorder mode is active and a person is selected, move them left or right within the tier.</Li>
        </Ul>

        <H>Read-Only Mode</H>
        <P>When you open a past session using <strong>View</strong>, the app enters read-only mode.
           You can browse everything but cannot add, edit, or delete anything.
           Switch to <strong>Edit</strong> mode or click <strong>Exit</strong> to return to live data.</P>

        <H>Collapsing the Header</H>
        <Ul>
          <Li>Click <strong>Hide</strong> in the header to collapse it and give more room to the map.
              Click <strong>Show</strong> to restore it.</Li>
        </Ul>

        <H>Saving</H>
        <P>Everything saves automatically the moment you make a change — there is no Save button.
           The only exception is modal forms (Add Person, Add Action, etc.) which have their own
           Save / Add button.</P>

        <H>Data Shared Across Devices</H>
        <P>Everything — people, their positions and tiers, D-Groups, connections, action items,
           and map order — is stored on the server and shared across every device that accesses
           the app. Nothing is stored locally in your browser.</P>
      </Section>

    </div>
  );
}
