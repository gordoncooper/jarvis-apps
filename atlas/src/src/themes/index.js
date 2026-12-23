// themes/index.js: the looks the interface can take. The badge at the top left lists them, in this order; the first is
// the default.
//
// A theme is only the interface around the world. The shell (shell/shell.js) keeps every fact, control, key and
// setting, and hands the theme plain data to draw. The world and its labels never see it.
//
//   { id, name,
//     frame,      the interface's HTML, with the hooks the shell fills (themes/contract.js)
//     parts,      one function per piece: data in, HTML out (themes/contract.js)
//     insets,     how much of each edge the panels cover, so the camera frames what is left
//     colors }    for the canvases a stylesheet cannot reach: the sparklines and the timeline
//
// To add one: a folder here with those and a theme.css whose every rule starts with .atlas-<id>, a line in THEMES, and
// an @import in shell/atlas.css. Start from what you keep: { ...base.parts, card: mine }. test/themes.test.mjs fails
// on any control or reading a theme leaves out.
import base from './default/index.js';
import faceplate from './faceplate/index.js';

export const THEMES = [base, faceplate];

/** The theme with this id, or the default. */
export const themeOf = (id) => THEMES.find((t) => t.id === id) ?? THEMES[0];
