/**
 * @file   mapLayout.js
 * @brief  Pure layout computation for the ministry map SVG.
 *
 * Extracted from MapTab's useMemo so the same layout logic can be reused
 * outside of React (e.g. in the PDF export utility). The function is
 * intentionally pure — no side effects, no DOM access, no React hooks.
 *
 * @param {Array}  people       - Full people array (all genders)
 * @param {Array}  groups       - Full groups array (all genders)
 * @param {string} genderFilter - 'guys' | 'ladies' | 'all'
 * @param {number} svgW         - Width of the SVG container in pixels
 * @param {Array}  personOrder  - Ordered array of person IDs (derived from server-side displayOrder)
 * @returns {{ pos: Object, height: number }}
 *   pos maps personId → {x,y}, '__box_<id>' → {x,y,w,h,name}, '__tier_<name>' → {y,rows}
 *   height is the total SVG height needed
 */

export const PAD      = 28;
export const PW       = 68;
export const PH       = 56;
export const LABEL_W  = 90;

export function computeMapLayout(people, groups, genderFilter, svgW, personOrder) {
  const W        = svgW;
  const filtered = people.filter((p) => genderFilter === 'all' || p.gender === genderFilter);
  const fGroups  = groups.filter((g) => genderFilter === 'all' || g.gender === genderFilter);
  const pos = {};
  let y = 16;

  const oOf   = (id) => { const i = personOrder.indexOf(id); return i === -1 ? 9999 : i; };
  const sortP = (arr) => [...arr].sort((a, b) => oOf(a.id) - oOf(b.id));

  // ── D-Group section ──────────────────────────────────────────────────────────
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
      const boxX    = PAD + gi * (boxW + gap);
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
          y: y + 42 + Math.floor(pi / cols) * PH,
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
          y: y + 42 + Math.floor(pi / cols) * PH,
        };
      });
      pos['__box_unassigned'] = { x: boxX, y, w: boxW, h, name: 'Unassigned' };
    }

    Object.keys(pos).filter((k) => k.startsWith('__box_')).forEach((k) => { pos[k].h = maxBoxH; });
    y += maxBoxH + 24;
  }

  // ── Tier rows ────────────────────────────────────────────────────────────────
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
}
