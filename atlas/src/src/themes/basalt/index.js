// themes/basalt/index.js: warm dark stone. Controls and timeline on two quiet slabs, the numbers standing free at the
// right, sand for what is chosen.
import base from '../default/index.js';
import { frame } from './frame.js';
import * as own from './parts.js';

export default {
  id: 'basalt',
  name: 'Basalt',
  frame,
  parts: { ...base.parts, ...own },
  insets({ box, w, h, small }) {
    const L = box('.ctl'), R = box('.insp'), n = box('.nums'), T = box('.tape');
    const left = R && R.left < w / 2;      // on a tablet the inspector stands where the controls were
    const N = n && n.bottom - n.top > n.right - n.left ? n : { left: w };      // in a line, the numbers take no width
    return {
      l: small ? 0 : (L ?? (left && R))?.right ?? 0,
      r: small ? 0 : w - Math.min(N.left, R && !left ? R.left : w),
      t: box('.bar')?.bottom ?? 0,
      b: small && R ? h - R.top : T ? h - T.top : 0,
    };
  },
  colors: {
    spark: { cpu: '#a3c296', temp: '#dd9a6b', mem: '#aea8d6', net: '#94bccb', power: '#d8b083', disk: '#cfa67e' },
    bad: '#dc7a69',
    track: '#201c19',
    none: [44, 39, 35],
  },
  backdrop: {
    sky: ['#34302c', '#2f2b28', '#252320'],
    haze: '#2b2825',
    grid: [[1.65, 1.52, 1.4], [0.42, 0.39, 0.36]],
    glow: ['#d8b083', 0.007],
  },
  tape: { line: 3, names: 12 },
};
