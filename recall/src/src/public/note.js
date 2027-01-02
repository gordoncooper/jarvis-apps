// What the server and the page both have to know of a note's text: its title, and the boxes in its lists.

const ITEM = /^\s*(?:[-*+]|\d{1,9}[.)])\s+(?:\[[ xX]\]\s+)?(\S.*)$/, BOX = /^([\s>]*(?:[-*+]|\d{1,9}[.)])\s+\[)[ xX](?=\]\s)/;

/** Its first line. One that begins with a list is named for the first things on it. @param {string} text */
export function titled(text) {
  const things = [];
  for (const line of text.split("\n", 50).filter((l) => l.trim()).slice(0, 3)) { const m = ITEM.exec(line); if (!m) break; things.push(m[1]); }
  return (things.join(", ") || /^\s*(?:#{1,6}\s+)?(.+)$/m.exec(text)?.[1] || "").replace(/[*_`]+/g, "").trim().slice(0, 120).toWellFormed() || "Note";
}
/** Is this line something on a list? Then it isn't the title, whatever it's called. @param {string} line */
export const listed = (line) => ITEM.test(line);

/**
 * The text with the box of one line ticked, or cleared. The line is the one at `at`, counted from 0, or where others have
 * come or gone above it, the only one that says the same. Null where there's none.
 * @param {string} text @param {string} line @param {number} at @param {boolean} on
 */
export function ticked(text, line, at, on) {
  const bare = (/** @type {string} */ l) => l.replace(BOX, "$1 "), lines = text.split("\n"), same = lines.flatMap((l, i) => (BOX.test(l) && bare(l) === bare(line) ? [i] : []));
  const n = same.includes(at) ? at : same.length === 1 ? same[0] : -1;
  if (n < 0) return null;
  lines[n] = lines[n].replace(BOX, `$1${on ? "x" : " "}`);
  return lines.join("\n");
}
