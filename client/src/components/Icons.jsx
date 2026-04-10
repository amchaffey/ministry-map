/**
 * @file   Icons.jsx
 * @brief  SVG person silhouette icons rendered inline on the ministry map.
 *
 * Each icon is a `<g>` (SVG group element) containing a single `<path>`.
 * They are rendered inside an `<svg>` element in MapTab.jsx — no separate
 * image files or icon fonts are needed.
 *
 * Icon source: Font Awesome 6 Free (CC BY 4.0)
 *   `person`       → https://fontawesome.com/icons/person
 *   `person-dress` → https://fontawesome.com/icons/person-dress
 *
 * The original Font Awesome viewBox is `0 0 320 512`. The transform
 * `scale(0.05) translate(-160,-250)` maps that coordinate space into the
 * local SVG coordinate system used by MapTab, where each person node is
 * centered at (0,0) with a roughly ±16px footprint.
 *
 * Why inline SVG paths instead of <img> or icon font?
 *   - No network request — paths are bundled with the JS.
 *   - The `fill` prop lets us color each icon dynamically based on connection
 *     count without CSS filter tricks.
 *   - SVG `<g>` elements compose naturally with the rest of the map's SVG tree.
 *
 * @param {string} color - CSS color string applied as the path fill
 */

// Male figure — standing person with arms (Font Awesome `person` icon)
export function GuyIcon({ color }) {
  return (
    // The <g> wrapper applies the coordinate transform to everything inside.
    // `scale(0.05)` shrinks the 320×512 FA coordinate space to ~16×26 units.
    // `translate(-160,-250)` recenters the path so the figure's midpoint sits
    // at the SVG origin (0,0), matching where MapTab places the node center.
    <g transform="scale(0.05) translate(-160,-250)">
      <path fill={color} d="M112 48a48 48 0 1 1 96 0 48 48 0 1 1 -96 0zm40 304l0 128c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-223.1L59.4 304.5c-9.1 15.1-28.8 20-43.9 10.9s-20-28.8-10.9-43.9l58.3-97c17.4-28.9 48.6-46.6 82.3-46.6l29.7 0c33.7 0 64.9 17.7 82.3 46.6l58.3 97c9.1 15.1 4.2 34.8-10.9 43.9s-34.8 4.2-43.9-10.9L232 256.9 232 480c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-128-16 0z" />
    </g>
  );
}

// Female figure — person with dress/skirt silhouette (Font Awesome `person-dress` icon)
export function GalIcon({ color }) {
  return (
    <g transform="scale(0.05) translate(-160,-250)">
      <path fill={color} d="M160 0a48 48 0 1 1 0 96 48 48 0 1 1 0-96zM88 384l-17.8 0c-10.9 0-18.6-10.7-15.2-21.1L93.3 248.1 59.4 304.5c-9.1 15.1-28.8 20-43.9 10.9s-20-28.8-10.9-43.9l53.6-89.2c20.3-33.7 56.7-54.3 96-54.3l11.6 0c39.3 0 75.7 20.6 96 54.3l53.6 89.2c9.1 15.1 4.2 34.8-10.9 43.9s-34.8 4.2-43.9-10.9l-33.9-56.3L265 362.9c3.5 10.4-4.3 21.1-15.2 21.1L232 384l0 96c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-96-16 0 0 96c0 17.7-14.3 32-32 32s-32-14.3-32-32l0-96z" />
    </g>
  );
}
