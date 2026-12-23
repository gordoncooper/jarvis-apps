// themes/default/index.js: an operator's console: near-black, panel blues, color only where it carries state.
import { frame } from './frame.js';
import * as parts from './parts.js';

export default {
  id: 'default',
  name: 'Default',
  frame,
  parts,
  /** box(selector) → where an element is, in the root's own pixels, or null while it is away. */
  insets({ box, w, h, small }) {
    const L = box('#left'), R = box('#right'), cam = box('#camtools'), tl = box('#tl')?.top ?? h;
    // the navigation bar floats in the world: it does not push the middle down, except where it spans the width
    return {
      l: small ? 0 : L ? L.right : 0,
      r: small ? 0 : Math.max(R ? w - R.left : 0, cam ? w - cam.left : 0),
      t: (small ? box('#nav')?.bottom : box('#top')?.bottom) ?? 0,
      b: h - (small ? Math.min(tl, cam?.top ?? tl, R ? R.top : tl) : tl),
    };
  },
  colors: {
    spark: { cpu: '#3ddc84', temp: '#ff8a1f', mem: '#7a8bff', net: '#4fd8ff', power: '#ff9f43', disk: '#ff9f43' },
    bad: '#ff4d5e',            // the bar of a pod that is broken
    track: '#0b1018',          // the timeline behind its rows
    none: [20, 26, 36],        // and where a machine has no reading
  },
  backdrop: {
    sky: ['#101a28', '#080c13', '#04060a'],
    haze: '#05080d',
    grid: [[0.16, 0.28, 0.42], [0.24, 0.42, 0.62]],
    glow: ['#7cc2e4', 0.1],
  },
};
