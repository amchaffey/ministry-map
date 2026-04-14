/**
 * @file   exportSessionPDF.js
 * @brief  Client-side PDF export for ministry maps and sessions.
 *
 * Exports:
 *   exportMapPDF(people, groups)
 *     Generates a two-page landscape-letter PDF of the current ministry map
 *     (Guys + Ladies) with no connections, suitable for printing at any time
 *     without an active session.
 *
 *   exportSessionPDF(session, people, groups)
 *     Generates a landscape-letter PDF for a recorded session:
 *       Page 1: title + Guys map (full page)
 *       Page 2: title + Ladies map (full page)
 *       Page 3: action items (only if the session has any)
 *
 * Approach (both functions):
 *   1. Compute map layout for each gender using the same pure function as MapTab.
 *   2. Build an SVG string for each gender.
 *   3. Parse SVG string → DOM element → svg2pdf renders as native PDF vectors.
 *      This gives crisp lines and text at any zoom, unlike a bitmap screenshot.
 *   4. Trigger browser download.
 */

import { jsPDF }             from 'jspdf';
import { svg2pdf }           from 'svg2pdf.js';
import { TIERS, connColor }  from '../../../shared/types.js';
import { computeMapLayout, PAD, PH } from './mapLayout.js';

// SVG path data for the person silhouettes (Font Awesome 6, CC BY 4.0).
// Rendered with transform="scale(0.05) translate(-160,-250)" to fit a ~16px node.
const GUY_PATH = "M112 48a48 48 0 1 1 96 0 48 48 0 1 1 -96 0zm40 304l0 128c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-223.1L59.4 304.5c-9.1 15.1-28.8 20-43.9 10.9s-20-28.8-10.9-43.9l58.3-97c17.4-28.9 48.6-46.6 82.3-46.6l29.7 0c33.7 0 64.9 17.7 82.3 46.6l58.3 97c9.1 15.1 4.2 34.8-10.9 43.9s-34.8 4.2-43.9-10.9L232 256.9 232 480c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-128-16 0z";
const GAL_PATH = "M160 0a48 48 0 1 1 0 96 48 48 0 1 1 0-96zM88 384l-17.8 0c-10.9 0-18.6-10.7-15.2-21.1L93.3 248.1 59.4 304.5c-9.1 15.1-28.8 20-43.9 10.9s-20-28.8-10.9-43.9l53.6-89.2c20.3-33.7 56.7-54.3 96-54.3l11.6 0c39.3 0 75.7 20.6 96 54.3l53.6 89.2c9.1 15.1 4.2 34.8-10.9 43.9s-34.8 4.2-43.9-10.9l-33.9-56.3L265 362.9c3.5 10.4-4.3 21.1-15.2 21.1L232 384l0 96c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-96-16 0 0 96c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-96z";

/** Escapes characters that are special in XML/SVG text contexts. */
function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ── SVG builder ───────────────────────────────────────────────────────────────

/**
 * Builds an SVG string for one gender's ministry map.
 * Returns both the SVG markup string and the computed SVG height so the caller
 * can scale it correctly onto the PDF page.
 */
function buildMapSVG(people, groups, connections, gender, width, personOrder) {
  const layout  = computeMapLayout(people, groups, gender, width, personOrder);
  const svgH    = Math.max(280, layout.height);
  const { pos } = layout;

  const genderIds = new Set(people.filter((p) => p.gender === gender).map((p) => p.id));
  const gConns    = connections.filter(
    (c) => genderIds.has(c.source) && genderIds.has(c.target),
  );

  const connCount = {};
  gConns.forEach((c) => {
    if (c.type === 'established') {
      connCount[c.source] = (connCount[c.source] || 0) + 1;
      connCount[c.target] = (connCount[c.target] || 0) + 1;
    }
  });

  const parts = [];

  // Background — white so printing doesn't waste ink on the warm tint.
  parts.push(`<rect width="${width}" height="${svgH}" fill="#ffffff"/>`);

  // D-Groups section heading
  if (Object.keys(pos).some((k) => k.startsWith('__box_'))) {
    parts.push(
      `<text x="28" y="20" font-size="11" font-weight="700" fill="#888"` +
      ` font-family="helvetica" letter-spacing="0.08em">D-GROUPS</text>`,
    );
  }

  // D-Group boxes
  Object.keys(pos).filter((k) => k.startsWith('__box_')).forEach((k) => {
    const b = pos[k];
    parts.push(
      `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10"` +
      ` fill="none" stroke="#d0cdc6" stroke-width="1.2"/>`,
      `<text x="${b.x + 12}" y="${b.y + 18}" font-size="12" font-weight="700"` +
      ` fill="${b.empty ? '#bbb' : '#444'}" font-family="helvetica">${escXml(b.name)}</text>`,
    );
  });

  // Tier row dividers and labels
  Object.keys(pos).filter((k) => k.startsWith('__tier_')).forEach((k) => {
    const tier = k.replace('__tier_', '');
    const t    = pos[k];
    parts.push(
      `<line x1="${PAD}" x2="${width - PAD}" y1="${t.y + t.rows * PH - 7}" y2="${t.y + t.rows * PH - 7}"` +
      ` stroke="#e8e4de" stroke-width="1"/>`,
      `<text x="32" y="${t.y + 16}" font-size="14" font-weight="700" fill="#555"` +
      ` font-family="helvetica">${escXml(TIERS[tier]?.label ?? tier)}</text>`,
    );
    if (TIERS[tier]?.desc) {
      parts.push(
        `<text x="32" y="${t.y + 31}" font-size="11" fill="#999"` +
        ` font-family="helvetica">${escXml(TIERS[tier].desc)}</text>`,
      );
    }
  });

  // Connection paths
  gConns.forEach((c, ci) => {
    const s = pos[c.source], t = pos[c.target];
    if (!s || !t) return;
    const mx   = (s.x + t.x) / 2, my = (s.y + t.y) / 2;
    const dx   = t.x - s.x,       dy = t.y - s.y;
    const len  = Math.sqrt(dx * dx + dy * dy) || 1;
    const off  = 20 + (ci % 4) * 8;
    const side = ci % 2 === 0 ? 1 : -1;
    const cpx  = mx + (-dy / len) * off * side;
    const cpy  = my + (dx  / len) * off * side;
    const dash = c.type === 'planned' ? '5,4' : 'none';
    const sw   = c.type === 'planned' ? 1.5 : 2;
    parts.push(
      `<path d="M${s.x},${s.y} Q${cpx},${cpy} ${t.x},${t.y}"` +
      ` fill="none" stroke="#7a9e94" stroke-width="${sw}"` +
      ` stroke-dasharray="${dash}" opacity="0.6"/>`,
    );
  });

  // Person icon nodes
  people.filter((p) => p.gender === gender).forEach((p) => {
    const node = pos[p.id];
    if (!node) return;
    const { x, y } = node;
    const color = connColor(connCount[p.id] || 0);
    const pathD = p.gender === 'guys' ? GUY_PATH : GAL_PATH;
    parts.push(
      `<g transform="translate(${x},${y})">`,
      `  <g transform="scale(0.05) translate(-160,-250)">`,
      `    <path fill="${color}" d="${pathD}"/>`,
      `  </g>`,
      `  <text y="22" text-anchor="middle" font-size="11" font-family="helvetica"` +
      `   fill="#333">${escXml(p.name)}</text>`,
      `</g>`,
    );
  });

  const svgString = (
    `<svg xmlns="http://www.w3.org/2000/svg"` +
    ` width="${width}" height="${svgH}" viewBox="0 0 ${width} ${svgH}">` +
    parts.join('\n') +
    `</svg>`
  );

  return { svgString, svgW: width, svgH };
}

// ── SVG → PDF vector renderer ─────────────────────────────────────────────────

/**
 * Parses an SVG string into a DOM element and renders it onto the current
 * jsPDF page as native vector content via svg2pdf.
 *
 * @param {string} svgString  - Complete SVG markup
 * @param {object} doc        - jsPDF instance
 * @param {number} x          - Left edge on the PDF page (pt)
 * @param {number} y          - Top edge on the PDF page (pt)
 * @param {number} width      - Render width on the PDF page (pt)
 * @param {number} height     - Render height on the PDF page (pt)
 */
async function renderSVGtoPDF(svgString, doc, x, y, width, height) {
  const parser = new DOMParser();
  const svgDoc = parser.parseFromString(svgString, 'image/svg+xml');
  const svgEl  = svgDoc.documentElement;
  await svg2pdf(svgEl, doc, { x, y, width, height });
}

// ── Date formatter ────────────────────────────────────────────────────────────

function fmtDate(isoStr) {
  if (!isoStr) return '';
  return new Date(isoStr).toLocaleString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
    hour: 'numeric', minute: '2-digit',
  });
}

// ── Main export functions ─────────────────────────────────────────────────────

/**
 * Generates and downloads a snapshot PDF of the current ministry map.
 * No session is required — connection lines are omitted so the map reflects
 * the current tier/group structure only. Useful for printing a clean roster.
 *
 * @param {Array} people - All people in the system
 * @param {Array} groups - All groups in the system
 */
export async function exportMapPDF(people, groups) {
  const personOrder = [...people]
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .map((p) => p.id);

  const EXPORT_W = 900;
  const guys   = buildMapSVG(people, groups, [], 'guys',   EXPORT_W, personOrder);
  const ladies = buildMapSVG(people, groups, [], 'ladies', EXPORT_W, personOrder);

  const doc    = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const PG_W   = 792;
  const PG_H   = 612;
  const MARGIN = 30;
  const USE_W  = PG_W - MARGIN * 2;

  const HEADER_H = 44;
  const MAP_TOP  = MARGIN + HEADER_H;
  const MAP_H    = PG_H - MAP_TOP - MARGIN;

  const todayStr = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });

  const drawHeader = (label) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(45, 106, 90);
    doc.text('Ministry Map', MARGIN, MARGIN + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(120, 120, 120);
    doc.text(`${label}  ·  ${todayStr}`, MARGIN, MARGIN + 28);
  };

  const fitMap = (svgW, svgH) => {
    const aspect = svgH / svgW;
    const imgW   = USE_W;
    const imgH   = Math.min(MAP_H, Math.round(USE_W * aspect));
    return { imgW, imgH };
  };

  drawHeader('Guys');
  const guysSize = fitMap(guys.svgW, guys.svgH);
  await renderSVGtoPDF(guys.svgString, doc, MARGIN, MAP_TOP, guysSize.imgW, guysSize.imgH);

  doc.addPage();
  drawHeader('Ladies');
  const ladiesSize = fitMap(ladies.svgW, ladies.svgH);
  await renderSVGtoPDF(ladies.svgString, doc, MARGIN, MAP_TOP, ladiesSize.imgW, ladiesSize.imgH);

  const fileDate = new Date().toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric',
  });
  doc.save(`Ministry Map - ${fileDate}.pdf`);
}

/**
 * Generates and downloads a PDF for the given session.
 *
 * @param {object} session - Full session (must include .connections and .actions)
 * @param {Array}  people  - All people in the system
 * @param {Array}  groups  - All groups in the system
 */
export async function exportSessionPDF(session, people, groups) {
  // Derive display order from the server-side displayOrder field on each person.
  const personOrder = [...people]
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .map((p) => p.id);

  const conns   = session.connections ?? [];
  const actions = session.actions     ?? [];

  // ── Build SVG maps ──────────────────────────────────────────────────────────
  // Use a wide SVG coordinate space so the map has room to breathe. svg2pdf will
  // scale the coordinate space down to fit the PDF page dimensions we specify.
  const EXPORT_W = 900;

  const guys   = buildMapSVG(people, groups, conns, 'guys',   EXPORT_W, personOrder);
  const ladies = buildMapSVG(people, groups, conns, 'ladies', EXPORT_W, personOrder);

  // ── Create PDF ──────────────────────────────────────────────────────────────
  // Landscape letter: 792 × 612 pt. Margins: 30pt. Usable width: 732pt.
  const doc    = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' });
  const PG_W   = 792;
  const PG_H   = 612;
  const MARGIN = 30;
  const USE_W  = PG_W - MARGIN * 2; // 732 pt

  // Header block: session name + date on every map page.
  const HEADER_H = 44; // pt reserved at top for title + date line
  const MAP_TOP  = MARGIN + HEADER_H;
  const MAP_H    = PG_H - MAP_TOP - MARGIN; // remaining vertical space for the map

  const drawHeader = (label) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.setTextColor(45, 106, 90);
    doc.text(session.name || 'Ministry Session', MARGIN, MARGIN + 14);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(120, 120, 120);
    const dateStr = fmtDate(session.startedAt);
    const labelStr = dateStr ? `${label}  ·  ${dateStr}` : label;
    doc.text(labelStr, MARGIN, MARGIN + 28);
  };

  // Scale helper: given an SVG's natural width/height, compute the rendered
  // dimensions that fit within USE_W × MAP_H while preserving aspect ratio.
  const fitMap = (svgW, svgH) => {
    const aspect = svgH / svgW;
    const imgW   = USE_W;
    const imgH   = Math.min(MAP_H, Math.round(USE_W * aspect));
    return { imgW, imgH };
  };

  // ── Page 1: Guys ────────────────────────────────────────────────────────────
  drawHeader('Guys');
  const guysSize = fitMap(guys.svgW, guys.svgH);
  await renderSVGtoPDF(guys.svgString, doc, MARGIN, MAP_TOP, guysSize.imgW, guysSize.imgH);

  // ── Page 2: Ladies ──────────────────────────────────────────────────────────
  doc.addPage();
  drawHeader('Ladies');
  const ladiesSize = fitMap(ladies.svgW, ladies.svgH);
  await renderSVGtoPDF(ladies.svgString, doc, MARGIN, MAP_TOP, ladiesSize.imgW, ladiesSize.imgH);

  // ── Page 3: Action items (only if any exist) ────────────────────────────────
  if (actions.length > 0) {
    doc.addPage();
    let curY = MARGIN;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(45, 106, 90);
    doc.text('Action Items', MARGIN, curY + 16);
    curY += 36;

    const sorted = [...actions].sort((a, b) => {
      if (a.status === b.status) return 0;
      return a.status === 'open' ? -1 : 1;
    });

    const LINE_H = 18;
    doc.setFontSize(11);

    sorted.forEach((action) => {
      if (curY > PG_H - MARGIN * 2) { doc.addPage(); curY = MARGIN; }

      const isDone  = action.status === 'done';
      const person  = people.find((p) => p.id === action.personId);
      const prefix  = person ? `${person.name}: ` : '';

      // Status bullet
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(isDone ? 100 : 45, isDone ? 160 : 106, isDone ? 100 : 90);
      doc.text(isDone ? '✓' : '○', MARGIN, curY);

      // Person name prefix (bold)
      doc.setTextColor(60, 60, 60);
      doc.text(prefix, MARGIN + 16, curY);
      const prefixW = doc.getTextWidth(prefix);

      // Action text (normal, word-wrapped)
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(80, 80, 80);
      const maxW  = USE_W - 16 - prefixW;
      const lines = doc.splitTextToSize(action.text || '', maxW);
      lines.forEach((line, li) => {
        if (li === 0) {
          doc.text(line, MARGIN + 16 + prefixW, curY);
        } else {
          curY += LINE_H;
          if (curY > PG_H - MARGIN) { doc.addPage(); curY = MARGIN; }
          doc.text(line, MARGIN + 16, curY);
        }
      });

      if (action.dueDate) {
        curY += LINE_H * 0.75;
        doc.setFontSize(9);
        doc.setTextColor(150, 150, 150);
        doc.text(`Due: ${action.dueDate}`, MARGIN + 16, curY);
        doc.setFontSize(11);
      }

      curY += LINE_H * 1.3;
    });
  }

  // ── Trigger download ────────────────────────────────────────────────────────
  const safeName = (session.name || 'Session').replace(/[/\\:*?"<>|]/g, '-');
  const dateStr  = session.startedAt
    ? new Date(session.startedAt).toLocaleDateString('en-US', {
        month: 'short', day: 'numeric', year: 'numeric',
      })
    : '';
  doc.save(`${safeName}${dateStr ? ` - ${dateStr}` : ''}.pdf`);
}
