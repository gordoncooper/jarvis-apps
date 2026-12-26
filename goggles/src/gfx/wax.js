// gfx/wax.js: the wax in one lamp. A pod is a blob: its area is the share of the machine's memory it holds, and the more
// CPU it uses the hotter it is and the higher it floats. What the machine uses outside its pods lies at the bottom.
import { label, quiet } from '../ui/say.js';
import { AREA, BLOBS, GLASS, glassAt } from './shape.js';

const LEAST = 0.05;                       // a pod nobody could see still gets a bead
const FULL = 0.72;                        // round things don't pack better than this: past it all wax shrinks alike

/** CPU to heat, 0 to 1, on a log scale: nothing under 5 thousandths of a core, all of it at the whole machine. */
export const heatOf = (used, cores) => (used == null || !cores ? 0 : Math.min(1, Math.max(0, Math.log(Math.max(used, 1e-6) / 0.005) / Math.log(cores / 0.005))));

// asked for less movement, the wax only goes where it belongs
const CALM = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0) / 4294967296; };

export function createWax() {
  const blobs = new Map();
  let pool = 0, poolTo = 0, still = false, warm = 9;

  return {
    /** Cold: all of it at the bottom, to rise again as the lamp warms. */
    melt() { warm = 0; pool = poolTo; for (const b of blobs.values()) Object.assign(b, { r: b.to, heat: 0, y: 0, born: true }); },
    /** The machine as join() gives it. */
    set(node) {
      still = quiet(node);
      // a machine that is silent has no heat to show; with no news of any of them, the last there was
      const heatIn = (used) => (node.state === 'silent' ? 0 : heatOf(used, node.cores));
      const all = node.pods.map((p) => ({ key: p.key, mem: p.mem || 0, used: p.cores, heat: heatIn(p.cores), name: label(node, p), kind: p.trouble || p.ready === false ? 1 : p.gpu ? 2 : 0 }));
      // more pods than the shader draws: the smallest go in one blob
      const list = all.slice(0, all.length > BLOBS ? BLOBS - 1 : BLOBS), rest = all.slice(list.length);
      if (rest.length) list.push({ key: '…', mem: rest.reduce((s, p) => s + p.mem, 0), heat: heatIn(rest.reduce((s, p) => s + (p.used || 0), 0)), name: '', kind: 0 });
      const size = (m) => (node.memBytes ? (m / node.memBytes) * AREA : 0), sum = list.reduce((s, b) => s + size(b.mem), 0) + (node.own || 0) * AREA, k = Math.min(1, (FULL * AREA) / (sum || 1));
      poolTo = ((node.own || 0) * AREA * k) / (2 * GLASS.wide);
      const here = new Set(list.map((b) => b.key));
      for (const [key, b] of blobs) if (!here.has(key)) b.to = 0;
      for (const b of list) {
        const to = Math.max(LEAST, Math.sqrt((size(b.mem) * k) / Math.PI)), was = blobs.get(b.key);
        if (was) Object.assign(was, { to, heatTo: b.heat, kind: b.kind, name: b.name });
        else { const a = hash(b.key), c = hash(`${b.key}~`); blobs.set(b.key, { key: b.key, to, r: blobs.size ? 0 : to, heat: b.heat, heatTo: b.heat, kind: b.kind, name: b.name, a, c, x: (a - 0.5) * 0.7, z: (c - 0.5) * 0.7, y: 0, born: true }); }
      }
    },
    /** `t` and `dt` in seconds. */
    step(t, dt) {
      const d = Math.min(0.05, dt), slow = (warm += d) < 4 ? 0.75 : 1.6, ease = 1 - Math.exp(-d / 0.8);
      pool += (poolTo - pool) * ease;
      const list = [...blobs.values()], floor = GLASS.lo + pool;
      for (const b of list) {
        b.r += (b.to - b.r) * ease;
        b.heat += (b.heatTo - b.heat) * ease;
        if (b.to === 0 && b.r < 0.01) { blobs.delete(b.key); continue; }
        b.w = Math.min(b.r, 0.84 * glassAt(b.y || floor));
        b.h = Math.min((b.r * b.r) / (b.w || 1), (GLASS.hi - floor) * 0.45);
        const lo = floor + b.h * 0.72, hi = GLASS.hi - 0.12 - b.h, busy = still || CALM ? 0 : 1;
        const sway = busy * (0.03 + 0.16 * b.heat), rise = lo + (hi - lo) * b.heat + sway * Math.sin(t * (0.25 + 0.5 * b.heat) + b.a * 6.28);
        if (b.born) { b.y = Math.max(lo, rise); b.born = false; }
        const room = Math.max(0, glassAt(b.y) * 0.94 - b.w), turn = t * busy * (0.1 + 0.22 * b.heat) + b.c * 6.28;
        // toward where it belongs, slowly: wax is thick
        b.y += (Math.max(lo, Math.min(hi, rise)) - b.y) * (1 - Math.exp(-d / slow));
        b.x += (Math.cos(turn) * room * 0.8 - b.x) * (1 - Math.exp(-d / 2.5));
        b.z += (Math.sin(turn) * room * 0.8 - b.z) * (1 - Math.exp(-d / 2.5));
      }
      // two blobs push each other away, the small one more
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j], dx = b.x - a.x, dy = b.y - a.y, w = 1.04 * (a.w + b.w), h = 1.04 * (a.h + b.h), q = Math.hypot(dx / w, dy / h);
        if (q >= 1 || !(w > 0)) continue;
        const push = (1 - q) * Math.min(1, d * 5), n = Math.hypot(dx, dy) || 1, ux = dx / n || a.a - b.a, uy = dy / n, ma = a.r * a.r, mb = b.r * b.r, m = ma + mb || 1;
        a.x -= ux * w * push * (mb / m); a.y -= uy * h * push * (mb / m); b.x += ux * w * push * (ma / m); b.y += uy * h * push * (ma / m);
      }
      for (const b of list) {
        b.y = Math.max(floor + b.h * 0.6, Math.min(GLASS.hi - 0.05 - b.h, b.y));
        const room = Math.max(0, glassAt(b.y) * 0.96 - b.w), out = Math.hypot(b.x, b.z);
        if (out > room) { const k = room / out; b.x *= k; b.z *= k; }
      }
    },
    /** What to draw: { key, name, x, y, w, h, heat, kind }, seen from `yaw` round the lamp. */
    list(yaw = 0) { const c = Math.cos(yaw), s = Math.sin(yaw); return [...blobs.values()].filter((b) => b.w > 0).map((b) => ({ key: b.key, x: b.x * c - b.z * s, z: b.x * s + b.z * c, y: b.y, w: b.w, h: b.h, heat: b.heat, kind: b.kind, name: b.name })); },
    get pool() { return pool; },
  };
}
