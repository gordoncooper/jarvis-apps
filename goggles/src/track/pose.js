// track/pose.js: where a code is, and which way it faces, from where its square lies in the picture.
import { apply, jacobian } from './homography.js';

/**
 * A phone doesn't tell a page its lens. Its main camera sees about 67° along the long side of the picture, a focal length
 * of 0.75 of that side (24 to 28 mm lenses: 0.69 to 0.81). Only the angles below lean on it: place, size and tilt in the
 * picture come from the square itself.
 */
export const FOCAL = 0.75;

/**
 * H takes the code's square, (-1,-1) to (1,1) with y down, to the picture. Returns:
 *   x, y    its middle in the picture
 *   size    how many picture pixels wide the code is, seen face-on from here
 *   up      its own up in the picture, a unit vector
 *   yaw     how far round it the camera stands, in radians; from its right is positive
 *   pitch   how far above it
 *   dist    how far away, in code widths
 *   R, t    the full pose: a point p of the square's space (z into the wall) is at R·p + t from the lens, in half widths
 */
export function poseOf(H, W, Hgt, f = FOCAL * Math.max(W, Hgt)) {
  const [x, y] = apply(H, 0, 0), [a, b, c, d] = jacobian(H);
  // of all directions on the code, the one that doesn't turn away from the camera keeps its full length
  const s = (a * a + b * b + c * c + d * d) / 2, size = 2 * Math.sqrt(s + Math.sqrt(Math.max(0, s * s - (a * d - b * c) ** 2)));
  const len = Math.hypot(b, d), up = [-b / len, -d / len];
  const cx = W / 2, cy = Hgt / 2, col = (i) => [(H[i] - cx * H[6 + i]) / f, (H[3 + i] - cy * H[6 + i]) / f, H[6 + i]];
  let r1 = col(0), r2 = col(1);
  const k = Math.sign(H[8]) / Math.sqrt(norm(r1) * norm(r2)), t = col(2).map((v) => v * k);
  // the nearest pair at right angles: turn each by half of what is missing
  r1 = unit(r1.map((v) => v * k)); r2 = unit(r2.map((v) => v * k));
  const p = unit(r1.map((v, i) => v + r2[i])), q = unit(r1.map((v, i) => v - r2[i]));
  r1 = p.map((v, i) => (v + q[i]) * Math.SQRT1_2); r2 = p.map((v, i) => (v - q[i]) * Math.SQRT1_2);
  const r3 = cross(r1, r2), R = [r1[0], r2[0], r3[0], r1[1], r2[1], r3[1], r1[2], r2[2], r3[2]];
  // the camera, seen from the code: -Rᵀt
  const eye = [r1, r2, r3].map((r) => -(r[0] * t[0] + r[1] * t[1] + r[2] * t[2])), far = norm(eye);
  return { x, y, size, up, yaw: Math.atan2(eye[0], -eye[2]), pitch: Math.asin(-eye[1] / far), dist: far / 2, R, t };
}
const norm = (v) => Math.hypot(v[0], v[1], v[2]), unit = (v) => { const n = norm(v); return v.map((x) => x / n); };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * The One Euro filter (Casiez, Roussel, Vogel 2012): still when the hand is still, quick when it moves.
 * `still` is the cut-off in Hz at rest, `quick` how fast it opens with speed. Angles: pass `turn` to go the short way.
 */
export function oneEuro(still, quick, turn = false) {
  let x = null, dx = 0;
  const wrap = (v) => (turn ? Math.atan2(Math.sin(v), Math.cos(v)) : v), k = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
  const f = (v, dt) => {
    if (x === null || !(dt > 0) || dt > 0.5) { x = v; dx = 0; return x; }
    const step = wrap(v - x);
    dx += k(4, dt) * (step / dt - dx);
    x = x + k(still + quick * Math.abs(dx), dt) * step;
    return x;
  };
  f.reset = () => { x = null; dx = 0; };
  return f;
}
