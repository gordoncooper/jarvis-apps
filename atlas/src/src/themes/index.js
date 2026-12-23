// themes/index.js: the looks the interface can take. The badge at the top left lists them, in this order; the first is
// the default.
//
// A theme is the interface around the world, and the backdrop behind it. The shell (shell/shell.js) keeps every fact,
// control, key and setting, and hands the theme plain data to draw. What stands in the world, its lights and its labels
// are the same in every theme.
//
//   { id, name,
//     frame,      the interface's HTML, with the hooks the shell fills (themes/contract.js)
//     parts,      one function per piece: data in, HTML out (themes/contract.js)
//     insets,     how much of each edge the panels cover, so the camera frames what is left
//     colors,     for the canvases a stylesheet cannot reach: the sparklines and the timeline
//     backdrop,   what is behind the world: { sky: [center, halfway, corners], haze: what far things fade into,
//                 grid: [fine lines, coarse lines] on the ground, [r, g, b] each, past 1 on a lighter sky,
//                 glow: [color, strength] of the light under the machines on Hardware }. The world is shown through a
//                 film curve that darkens the sky: Basalt's #34302c is seen as #231f1b
//     tape }      optional: how the timeline draws its rows (shell/timeline.js, look). It has the machines section's rows, so
//                 a frame can set the two side by side
//
// What a theme decides, the hard rules, and how to add one: README.md here.
import base from './default/index.js';
import faceplate from './faceplate/index.js';
import basalt from './basalt/index.js';
import graphite from './graphite/index.js';
import slate from './slate/index.js';
import afterdark from './afterdark/index.js';

export const THEMES = [base, faceplate, basalt, graphite, slate, afterdark];

/** The theme with this id, or the default. */
export const themeOf = (id) => THEMES.find((t) => t.id === id) ?? THEMES[0];
