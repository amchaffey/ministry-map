/**
 * @file   types.js
 * @brief  Shared constants and pure utility functions used by both the server
 *         and the React client.
 *
 * Because this file is imported by two separate runtimes (Node.js on the
 * server, a browser bundle on the client), it must stay side-effect-free and
 * depend on nothing outside the JS standard library. Think of it as a header
 * shared between two compilation units.
 *
 * ES Module note: `export const` makes each symbol a named export — callers
 * import them with `import { TIERS, connColor } from '…/shared/types.js'`.
 * Unlike C's `#include`, the module is evaluated once and its exports are
 * live bindings (though in practice these are all `const`, so they won't
 * change after initialization).
 */

/**
 * The five relational tiers that structure the ministry map.
 *
 * `order` drives visual layering on the map — lower order = rendered higher
 * (closer to the center of discipleship). The server enforces valid tier
 * values via a CHECK constraint in schema.sql; this object is the single
 * source of truth for labels and sort order in the UI.
 */
export const TIERS = {
  dgroup:    { label: "D-Group",   order: 0 },
  invest:    { label: "Invest",    desc: "Attenders", order: 1 },
  involve:   { label: "Involve",   desc: "Have attended",       order: 2 },
  invite:    { label: "Invite",    desc: "Want to invite",      order: 3 },
  intercede: { label: "Intercede", desc: "Praying for",         order: 4 },
};

/**
 * Icon colors keyed by connection count (index = count, clamped at the last entry).
 *
 * A person with 0 connections gets CONN_COLORS[0] (grey). As they accumulate
 * connections the color shifts from green toward red — a heat-map built from
 * a plain array rather than a lookup table, since `Math.min(n, length-1)`
 * is all that's needed for clamping.
 */
export const CONN_COLORS = [
  "#c0bbb4", // 0 connections
  "#82b5a0", // 1
  "#4a9e6e", // 2
  "#d4a03a", // 3
  "#cf6a3a", // 4
  "#c94545", // 5+
];

/**
 * Returns the display color for a person with `n` connections.
 *
 * Arrow function — equivalent to Rust's `|n| CONN_COLORS[n.min(CONN_COLORS.len()-1)]`.
 * `Math.min` clamps so indices past the end of the array all return the last color.
 */
export const connColor = (n) =>
  CONN_COLORS[Math.min(n, CONN_COLORS.length - 1)];
