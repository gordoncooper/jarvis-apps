// Sign boards: the shapes a title is painted on, and how much of each is flat enough to letter.

export function boardPath(kind, w, h) {
  const x = w / 2,
    y = h / 2,
    d = [];
  const bend = (...p) => d.push('C' + p.map(([a, b]) => `${(a * x).toFixed(1)} ${(b * y).toFixed(1)}`).join(' '));
  const start = (a, b) => d.push(`M${(a * x).toFixed(1)} ${(b * y).toFixed(1)}`),
    line = (a, b) => d.push(`L${(a * x).toFixed(1)} ${(b * y).toFixed(1)}`);
  switch (kind) {
    case 'arch':
      start(-1, 1);
      line(-1, -0.1);
      bend([-0.8, -1.35], [0.8, -1.35], [1, -0.1]);
      line(1, 1);
      break;
    case 'pediment': // the top of a grandfather clock
      start(-1, 1);
      line(-1, -0.3);
      line(-0.92, -0.5);
      bend([-0.6, -0.5], [-0.5, -1.1], [-0.16, -1.12]);
      line(0.16, -1.12);
      bend([0.5, -1.1], [0.6, -0.5], [0.92, -0.5]);
      line(1, -0.3);
      line(1, 1);
      break;
    case 'kidney':
      start(-1, 0.2);
      bend([-1.02, -1.1], [-0.5, -1.15], [-0.1, -0.95]);
      bend([0.4, -0.8], [0.6, -1.35], [0.9, -0.8]);
      bend([1.15, -0.2], [1, 0.95], [0.45, 1]);
      bend([0, 1.08], [-0.3, 0.8], [-0.6, 1]);
      bend([-0.9, 1.05], [-1, 0.8], [-1, 0.2]);
      break;
    case 'cloud': {
      start(-0.8, 1);
      bend([-1.12, 1], [-1.12, 0.1], [-0.9, 0]);
      bend([-1.05, -0.7], [-0.7, -1.05], [-0.48, -0.78]);
      bend([-0.3, -1.35], [0.2, -1.3], [0.3, -0.86]);
      bend([0.55, -1.25], [0.95, -0.9], [0.84, -0.2]);
      bend([1.12, -0.05], [1.1, 1], [0.8, 1]);
      break;
    }
    case 'burst': {
      // a star that got excited
      const n = 18;
      for (let i = 0; i < n * 2; i++) {
        const a = (i / n) * Math.PI - Math.PI / 2,
          r = i % 2 ? 0.93 : 1.13;
        (i ? line : start)(Math.cos(a) * r, Math.sin(a) * r * 1.06);
      }
      break;
    }
    case 'ribbon':
      start(-0.86, -1);
      line(0.86, -1);
      line(0.86, -0.7);
      line(1, -0.7);
      line(0.92, 0.1);
      line(1, 1);
      line(0.8, 1);
      line(0.8, 0.82);
      line(-0.8, 0.82);
      line(-0.8, 1);
      line(-1, 1);
      line(-0.92, 0.1);
      line(-1, -0.7);
      line(-0.86, -0.7);
      break;
    case 'boomerang':
      start(-1, -0.5);
      bend([-0.4, -1.2], [0.4, -1.2], [1, -0.5]);
      bend([1.04, -0.1], [0.98, 0.8], [0.84, 1]);
      bend([0.4, 0.45], [-0.4, 0.45], [-0.84, 1]);
      bend([-0.98, 0.8], [-1.04, -0.1], [-1, -0.5]);
      break;
    case 'ticket': {
      const r = h * 0.2,
        a = (dx, dy) => `A${r} ${r} 0 0 0 ${dx} ${dy}`;
      return `M${-x + r} ${-y}H${x - r}${a(x, -y + r)}V${y - r}${a(x - r, y)}H${-x + r}${a(-x, y - r)}V${-y + r}${a(-x + r, -y)}Z`;
    }
    case 'blind': {
      const q = (cx, cy, ex, ey) => `Q${cx} ${cy} ${ex} ${ey}`;
      return `M${-x + 6} ${-y}H${x - 6}${q(x, -y, x, -y + 6)}V${y - 6}${q(x, y, x - 6, y)}H${-x + 6}${q(-x, y, -x, y - 6)}V${-y + 6}${q(-x, -y,
        -x + 6, -y)}Z`;
    }
    default:
      start(-1, -1);
      line(1, -1);
      line(0.96, 1);
      line(-0.96, 1);
  }
  return d.join('') + 'Z';
}

/** Share of the width and height that takes letters, and how far down their middle sits. */
export const ROOM = {
  arch: [0.86, 0.74, 3],
  pediment: [0.86, 0.66, 5],
  kidney: [0.8, 0.72, 0],
  cloud: [0.76, 0.66, 4],
  burst: [0.72, 0.62, 0],
  ribbon: [0.76, 0.74, -1],
  ticket: [0.84, 0.76, 0],
  boomerang: [0.78, 0.56, -5],
  blind: [0.9, 0.78, 0],
  slab: [0.88, 0.8, 0],
};
