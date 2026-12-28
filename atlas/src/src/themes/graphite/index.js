// themes/graphite/index.js: a workbench in neutral grays. Everything is docked: the elevations and their controls in a
// sidebar, and one table along the bottom, where every machine's row runs on into its last fifteen minutes.
import base from '../default/index.js';
import { frame } from './frame.js';
import * as own from './parts.js';

export default {
  id: 'graphite',
  name: 'Graphite',
  frame,
  parts: { ...base.parts, ...own },
  insets({ box, w, h, small }) {
    const R = box('.insp'), T = box('.dock');
    return {
      l: small ? 0 : box('.side')?.right ?? 0,
      r: small || !R ? 0 : w - R.left,
      t: (small ? box('.levels') : box('.glance'))?.bottom ?? 0,
      b: h - ((small && R) || T || { top: h }).top,
    };
  },
  colors: {
    spark: { cpu: '#7fb99a', temp: '#d9966a', mem: '#a79dd8', net: '#8fb4cf', power: '#cca452', disk: '#b9a58a' },
    bad: '#dc7568',
    track: '#17171800',        // clear: the table's rules run on behind the rows
    none: [39, 39, 42],
  },
  backdrop: {
    sky: ['#2c2c2e', '#28282a', '#232324'],
    haze: '#262627',
    grid: [[1.5, 1.5, 1.54], [0.55, 0.55, 0.57]],
    glow: ['#c9cbd2', 0.006],
  },
  tape: { line: 8, cells: 9.6 },
};
