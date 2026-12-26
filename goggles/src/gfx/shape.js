// gfx/shape.js: the lamp's shape, in code widths, with 0,0 in the middle of the code and y up. Shared by the shader, the
// wax and the finger.
export const BASE = { lo: -0.82, hi: 0.7, wide: 0.86, slim: 0.69 };      // the foot covers the code and its white border
export const GLASS = { lo: 0.7, hi: 3.2, wide: 0.64, slim: 0.38 };
export const CAP = { hi: 3.66 };
export const PLATE = { x: 0.62, lo: -0.7, hi: 0.6 };                     // where the words are, on the foot
export const BLOBS = 40;

/** Half the glass's width at a height. */
export const glassAt = (y) => { const t = Math.min(1, Math.max(0, (y - GLASS.lo) / (GLASS.hi - GLASS.lo))), s = t * t * (3 - 2 * t); return GLASS.wide + (GLASS.slim - GLASS.wide) * s; };
export const AREA = (GLASS.wide + GLASS.slim) * (GLASS.hi - GLASS.lo);   // the smooth step's mean is a half
