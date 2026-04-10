/**
 * @file   utils.js
 * @brief  Shared server-side utilities for formatting database rows.
 *
 * SQLite's `datetime('now')` produces strings in the format "YYYY-MM-DD HH:MM:SS"
 * — no `T` separator, no timezone suffix. This is ambiguous: the ECMAScript spec
 * says `new Date("2026-04-10 14:23:01")` is implementation-defined, so different
 * browsers parse it as local time or UTC inconsistently.
 *
 * JavaScript's `new Date().toISOString()` produces proper ISO-8601 with a `Z`
 * suffix ("2026-04-10T14:23:01.000Z"), which is always parsed as UTC — that is
 * why timestamps set in route handlers (e.g., closed_at) display correctly while
 * timestamps set by SQLite defaults (e.g., started_at) can show the wrong time.
 *
 * `toUTC` normalizes any SQLite datetime string to proper ISO-8601 UTC so all
 * timestamps reach the client in an unambiguous format. Already-correct strings
 * (containing 'T' or 'Z') are returned unchanged.
 */

/**
 * Normalizes a SQLite datetime string to ISO-8601 UTC format.
 *
 * SQLite `datetime('now')` → "2026-04-10 14:23:01"
 * After normalization      → "2026-04-10T14:23:01Z"
 *
 * @param {string|null} str - Raw datetime string from a SQLite row, or null
 * @returns {string|null}     ISO-8601 UTC string, or null if input is null/falsy
 */
export function toUTC(str) {
  if (!str) return null;
  // If it already has a T or Z it came from JS (new Date().toISOString()) and
  // is already correct. Only fixup the "YYYY-MM-DD HH:MM:SS" SQLite format.
  if (str.includes('T') || str.includes('Z')) return str;
  return str.replace(' ', 'T') + 'Z';
}
