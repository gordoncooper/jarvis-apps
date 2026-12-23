// themes/afterdark/index.js: a night street's signage around the world. Steel plates on posts at both sides, the
// elevation's name in neon, light boxes for what is on, lamp boards for numbers, and one long board under it all.
import base from '../default/index.js';
import { frame } from './frame.js';
import * as own from './parts.js';

export default {
  id: 'afterdark',
  name: 'After Dark',
  frame,
  parts: { ...base.parts, ...own },
  insets({ box, w, h, small }) {
    const R = box('.insp'), P = box('.ctl'), T = box('.board');
    return {
      l: small ? 0 : box('.stack')?.right ?? 0,
      r: small ? 0 : w - Math.min(R?.left ?? w, P?.left ?? w),
      t: (small ? box('.kpis') : box('.hang'))?.bottom ?? 0,
      b: h - (small ? Math.min(R?.top ?? h, box('.cam')?.top ?? h, T?.top ?? h) : T?.top ?? h),
    };
  },
  colors: {
    spark: { cpu: '#3ddc84', temp: '#ff8a1f', mem: '#8f9bff', net: '#4fd8ff', power: '#ffc233', disk: '#ffc233' },
    bad: '#ff4d5e',
    track: '#0a0808',
    none: [24, 30, 32],
  },
  backdrop: base.backdrop,
  tape: { cells: 12.8, lamps: 3, names: 13.5 },
};
