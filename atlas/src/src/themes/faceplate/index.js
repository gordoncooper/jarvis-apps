// themes/faceplate/index.js: the front panel of a lab instrument. The world is the screen set into it: levels on the
// left, numbered soft keys underneath, everything to read and set on the right.
import base from '../default/index.js';
import { frame } from './frame.js';
import * as own from './parts.js';

export default {
  id: 'faceplate',
  name: 'Faceplate',
  frame,
  parts: { ...base.parts, ...own },
  /** The stylesheet places the screen; the camera frames whatever it is given. */
  insets({ box, w, h }) {
    const s = box('.screen');
    return s ? { l: s.left, r: w - s.right, t: s.top, b: h - s.bottom } : { l: 0, r: 0, t: 0, b: 0 };
  },
  colors: {
    spark: { cpu: '#3ddc84', temp: '#ff8a1f', mem: '#8f9bff', net: '#4fd8ff', power: '#ffc233', disk: '#ffc233' },      // on dark windows, like the world
    bad: '#ff4d5e',
    track: '#0b0f13',
    none: [30, 36, 43],
  },
  backdrop: base.backdrop,      // the screen shows Default's blue black
};
