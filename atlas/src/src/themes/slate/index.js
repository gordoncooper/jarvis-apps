// themes/slate/index.js: a control room in blue gray. A rail of pictures at the left, the numbers in the top bar, one
// panel at the right with what is wrong at its head, and the timeline under the world as rows of cells.
import base from '../default/index.js';
import { frame } from './frame.js';
import * as own from './parts.js';

export default {
  id: 'slate',
  name: 'Slate',
  frame,
  parts: { ...base.parts, ...own },
  insets({ box, w, h, small }) {
    const R = box('.insp'), P = box('.side'), T = box('.dock');
    return {
      l: small ? 0 : box('.rail')?.right ?? 0,
      r: small ? 0 : w - Math.min(R?.left ?? w, P?.left ?? w),
      t: (small ? box('.levels') : box('.bar'))?.bottom ?? 0,
      b: h - ((small && R) || T || { top: h }).top,
    };
  },
  colors: {
    spark: { cpu: '#7dbb9f', temp: '#dd9a72', mem: '#b3aae4', net: '#8db4d8', power: '#d9b26c', disk: '#c0ab8f' },
    bad: '#e08478',
    track: '#1d2229',
    none: [43, 50, 58],
  },
  backdrop: {
    sky: ['#363c42', '#30363c', '#292e33'],
    haze: '#2f343b',
    grid: [[1.77, 1.98, 2.19], [0.2, 0.23, 0.25]],
    glow: ['#a9c4dd', 0.008],
  },
  tape: { line: 10, cells: 10, names: 12.4 },
};
