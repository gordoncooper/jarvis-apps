// The eye: a long lens over a model town. Drag to move, two fingers or the wheel to come closer, right
// drag or a twist to walk round. It sinks as it closes, from looking down on roofs to standing with people.

import { PerspectiveCamera, Vector3 } from "three";
import { height, PLACES } from "../../../town/map.ts";
import { crowns } from "./nature.ts";

const FOV = 22;
const TAN = Math.tan((FOV * Math.PI) / 360);
/** How steeply to look down into a room. */
const ROOM_PITCH = 0.76;
const TURNS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8, 2.4, -2.4, Math.PI];
const CORNERS = [[0, 0], [0.8, 0.8], [-0.8, 0.8], [0.8, -0.8], [-0.8, -0.8]] as const;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blocks = PLACES.filter((p) => !p.open).map((p) => {
  const flat = Math.abs(Math.sin(p.face)) > 0.5;
  return { id: p.id, x: p.x, z: p.z, hx: (flat ? p.d : p.w) / 2 + 0.3, hz: (flat ? p.w : p.d) / 2 + 0.3, y: height(p.x, p.z), h: p.storeys >= 3 ? 11 : p.storeys * 2.6 + 1.6 };
});

export interface Eye {
  camera: PerspectiveCamera;
  /** 0 far, 1 near, as it is now. */
  close: number;
  /** World units per CSS pixel for each unit of depth. */
  px: number;
  /** World units from top to bottom of the view, at the target. */
  span: number;
  target: Vector3;
  resize(w: number, h: number): void;
  go(x: number, z: number, close: number): void;
  chase(x: number, z: number): void;
  turn(by: number): void;
  /** The building with its roof off: no obstacle, and once you're looking into it, a room to be shown whole. */
  open: string | null;
  /** Set while following someone who has stopped out of doors: worth walking round a house for. */
  still: boolean;
  /** Which way they face, and whether someone is facing them. */
  facing: number;
  company: boolean;
  /** 0 to 1: how far to lean back, for something worth seeing over the hill. */
  tip: number;
  update(dt: number): void;
  /** Where the ground is under a point on the canvas. */
  ground(px: number, py: number, out: Vector3): boolean;
  snap(): void;
  dispose(): void;
}

export function makeEye(canvas: HTMLCanvasElement, onMoved: () => void): Eye {
  const camera = new PerspectiveCamera(FOV, 1, 1, 600);
  let [w, h] = [1, 1];
  const want = { x: -1, z: -3, close: 0, yaw: 0 };
  const at = { x: -1, z: -3, close: 0, yaw: 0, pitch: 0.7, y: 2 };
  /** Looking into a room: how much so, the turn that gives a clear view, and whether they've zoomed for themselves. */
  const room = { much: 0, turn: 0, now: 0, id: "", base: 0, free: false };
  /** Walking round what hides the person being followed. */
  const aside = { turn: 0, x: 1e9, z: 0, base: 0, facing: 9, company: false };
  /** The last look found no way past what's in front. */
  let blind = false;
  let was = { x: 1e9, z: 0, yaw: 0, close: 0, tip: 0, open: null as string | null, pitch: 0 };
  let tip = 0;
  let drift = { x: 0, z: 0 };
  const dir = new Vector3();
  const ray = new Vector3();
  const near = 3.1;

  /** How tall a slice of town the view takes in at a given closeness. */
  const spanOf = (close: number) => {
    const portrait = Math.max(0, Math.min(1, (1.25 - w / h) / 0.75));
    const far = portrait > 0 ? Math.min(124, mix(78, 66, portrait) / (w / h)) : Math.max(76, 122 / (w / h));
    const c = Math.max(-0.35, Math.min(1.12, close));
    return far * (1 + 0.1 * tip * Math.max(0, 1 - c * 3)) * (near / far) ** c;
  };
  const pitchOf = (close: number) => {
    const portrait = Math.max(0, Math.min(1, (1.25 - w / h) / 0.75));
    const c = Math.max(0, Math.min(1, close));
    return mix(mix(0.74 - 0.3 * tip, 0.92 - 0.24 * tip, portrait), 0.19, c ** 1.5);
  };

  const eye: Eye = {
    camera, close: 0, px: 0.001, span: 70, target: new Vector3(), open: null, still: false, facing: 0, company: false, tip: 0,
    resize(width, high) {
      w = Math.max(1, width);
      h = Math.max(1, high);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      eye.px = (2 * TAN) / h;
      was.x = 1e9;
    },
    go(x, z, close) { want.x = x; want.z = z; want.close = close; drift.x = drift.z = 0; },
    chase(x, z) { want.x = x; want.z = z; },
    turn(by) { want.yaw += by; },
    snap() { const r = inside(want.x, want.z); room.much = room.now = 0; if (r) { facing(r); room.much = 1; room.now = room.turn; } tip = eye.tip; at.yaw = want.yaw + room.now; at.x = want.x; at.z = want.z; at.close = Math.min(want.close, r ? whole(r) : roomAt(want.x, want.z)); at.y = height(at.x, at.z); at.pitch = pitchOf(at.close); eye.update(0); at.pitch = clearPitch(pitchOf(at.close)); eye.update(0); },
    update(dt) {
      if (!drag.size && dt > 0) {
        want.x += drift.x * dt; want.z += drift.z * dt;
        const slow = Math.exp(-dt * 5);
        drift.x *= slow; drift.z *= slow;
      }
      want.x = Math.max(-54, Math.min(56, want.x));
      want.z = Math.max(-48, Math.min(40, want.z));
      const k = dt ? 1 - Math.exp(-dt * (drag.size ? 22 : 4.2)) : 0;
      at.x += (want.x - at.x) * k;
      at.z += (want.z - at.z) * k;
      const r = inside(want.x, want.z);
      if (r) facing(r); else { room.id = ""; room.free = false; }
      const slow = dt ? 1 - Math.exp(-dt * 2.4) : 0;
      room.much += ((r ? 1 : 0) - room.much) * slow;
      if (!r && eye.still && at.close > 0.6) goRound(); else if (!eye.still && at.close < 0.5) aside.turn = 0;
      room.now += ((r ? room.turn : aside.turn) - room.now) * slow;
      tip += (eye.tip - tip) * slow;
      at.close += (Math.min(want.close, r ? (room.free ? 2 : whole(r)) : roomAt(at.x, at.z)) - at.close) * k;
      at.yaw += (want.yaw + room.now - at.yaw) * k;
      const c = Math.max(0, Math.min(1, at.close));
      const lift = mix(mix(1.2, 1.02, c), 0.5, room.much);
      at.y += (Math.max(0, height(at.x, at.z)) - at.y) * (dt ? 1 - Math.exp(-dt * 6) : 1);
      const span = spanOf(at.close);
      const dist = span / (2 * TAN);
      if (dt) at.pitch += (steady() - at.pitch) * (1 - Math.exp(-dt * 4));
      dir.set(Math.sin(at.yaw) * Math.cos(at.pitch), Math.sin(at.pitch), Math.cos(at.yaw) * Math.cos(at.pitch));
      // Right back, the whole sheet sits square in the frame whatever was being looked at.
      const loose = Math.min(1, Math.max(0, at.close / 0.3));
      const wide = Math.min(1, w / h);
      eye.target.set(mix(mix(at.x, 1, wide), at.x, loose), mix(3, at.y, loose) + lift, mix(-6.5 - 9 * tip, at.z, loose));
      // The whole room, sat a little low to leave a place above it for its lid.
      if (r && !room.free) {
        const up = span * 0.085 / Math.sin(at.pitch);
        eye.target.x += ((r.x + (at.x - r.x) * 0.3) - Math.sin(at.yaw) * up - eye.target.x) * room.much;
        eye.target.z += ((r.z + (at.z - r.z) * 0.3) - Math.cos(at.yaw) * up - eye.target.z) * room.much;
      }
      camera.position.copy(eye.target).addScaledVector(dir, dist);
      const floor = height(camera.position.x, camera.position.z) + 0.6;
      if (camera.position.y < floor) camera.position.y = floor;
      camera.near = Math.max(0.5, dist * 0.25);
      camera.far = dist + 190;
      camera.up.set(0, 1, 0);
      camera.lookAt(eye.target);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      eye.close = c;
      eye.span = span;
    },
    ground(px, py, out) {
      ray.set((px / w) * 2 - 1, 1 - (py / h) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      let t = camera.near;
      const far = camera.far;
      let before = t;
      for (let i = 0; i < 160 && t < far; i++) {
        out.copy(camera.position).addScaledVector(ray, t);
        const over = out.y - Math.max(0, height(out.x, out.z));
        if (over < 0.02) {
          let [a, b] = [before, t];
          for (let j = 0; j < 8; j++) {
            const m = (a + b) / 2;
            out.copy(camera.position).addScaledVector(ray, m);
            if (out.y > Math.max(0, height(out.x, out.z))) a = m; else b = m;
          }
          return true;
        }
        before = t;
        t += Math.max(0.15, over * 0.8);
      }
      return false;
    },
    dispose() {
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", moved);
      for (const e of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.removeEventListener(e, up);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("contextmenu", still);
    },
  };

  /** The opened building, if that's what is being looked at. */
  function inside(x: number, z: number): (typeof blocks)[number] | null {
    if (!eye.open) return null;
    for (const b of blocks) if (b.id === eye.open) return Math.abs(x - b.x) < b.hx + 0.2 && Math.abs(z - b.z) < b.hz + 0.2 ? b : null;
    return null;
  }

  /** How close to come so that the whole of a room is in the frame, whatever the frame's shape. */
  function whole(b: (typeof blocks)[number]): number {
    const [s, c] = [Math.abs(Math.sin(at.yaw)), Math.abs(Math.cos(at.yaw))];
    const wide = 2 * (c * b.hx + s * b.hz);
    const deep = 2 * (s * b.hx + c * b.hz);
    const span = Math.max((wide * 1.1) / (w / h), (deep * Math.sin(ROOM_PITCH) + 2.3 * Math.cos(ROOM_PITCH)) * 1.3);
    const far = spanOf(0);
    return Math.log(span / far) / Math.log(near / far);
  }

  /** Finds the smallest turn from which no other building stands between the eye and the room. */
  function facing(b: (typeof blocks)[number]): void {
    if (room.id === b.id && Math.abs(want.yaw - room.base) < 0.12) return;
    room.id = b.id;
    room.base = want.yaw;
    const dist = spanOf(whole(b)) / (2 * TAN);
    let best = 1e9;
    for (const by of TURNS) {
      const yaw = want.yaw + by;
      const [cx, cy, cz] = [Math.sin(yaw) * Math.cos(ROOM_PITCH), Math.sin(ROOM_PITCH), Math.cos(yaw) * Math.cos(ROOM_PITCH)];
      let cost = Math.abs(by) * 1.1;
      for (const [px, pz] of CORNERS) {
        const [x0, z0] = [b.x + px * b.hx, b.z + pz * b.hz];
        let hit = false;
        for (const o of blocks) {
          if (o === b || hit || (o.x - b.x) ** 2 + (o.z - b.z) ** 2 > 500) continue;
          for (let t = 1; t < Math.min(dist, 16); t += 0.6) if (Math.abs(x0 + cx * t - o.x) < o.hx && Math.abs(z0 + cz * t - o.z) < o.hz && b.y + 0.4 + cy * t < o.y + o.h) { hit = true; break; }
        }
        if (hit) cost += 1;
      }
      if (cost < best) { best = cost; room.turn = by; }
    }
  }

  /** How close the eye may come here without going through a wall. */
  function roomAt(x: number, z: number): number {
    for (const b of blocks) if (b.id !== eye.open && Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz) return b.h > 9 ? 0.4 : 0.56;
    return 2;
  }

  /** The smallest turn from which whoever is being followed isn't behind a house or a tree. */
  function goRound(): void {
    if ((aside.x - want.x) ** 2 + (aside.z - want.z) ** 2 < 2 && Math.abs(aside.base - want.yaw) < 0.12 && aside.company === eye.company && Math.cos(aside.facing - eye.facing) > 0.8) return;
    aside.x = want.x; aside.z = want.z; aside.base = want.yaw; aside.company = eye.company; aside.facing = eye.facing;
    const level = pitchOf(at.close);
    let best = 1e9;
    for (const by of TURNS) {
      // Two people talking are best seen from the side; one alone, from in front.
      const front = Math.cos(want.yaw + by - eye.facing);
      const cost = Math.abs(by) * 0.35 + Math.abs(clearPitch(level, want.yaw + by, want.x, want.z) - level) * 3 + (blind ? 2 : 0) + (eye.company ? Math.abs(front) * 1.3 : (1 - front) * 0.3);
      if (cost < best - 0.001) { best = cost; aside.turn = by; }
    }
  }

  /** The pitch to make for, looked for again only when the view has moved enough to matter. */
  function steady(): number {
    if (Math.abs(at.x - was.x) + Math.abs(at.z - was.z) > 0.2 || Math.abs(at.yaw - was.yaw) > 0.03 || Math.abs(at.close - was.close) > 0.01 || Math.abs(tip - was.tip) > 0.01 || eye.open !== was.open) {
      was = { x: at.x, z: at.z, yaw: at.yaw, close: at.close, tip, open: eye.open, pitch: clearPitch(pitchOf(at.close)) };
    }
    return was.pitch;
  }

  /** Close in, a wall or a tree between the eye and what it's looking at tips the view: up over a roof, down under leaves, whichever is nearer. */
  function clearPitch(level: number, yaw = at.yaw, tx = at.x, tz = at.z): number {
    blind = false;
    // Looking into a room means looking down into it.
    if (inside(tx, tz)) return ROOM_PITCH;
    if (at.close < 0.55) return level;
    const dist = spanOf(at.close) / (2 * TAN);
    const close = (o: { x: number; z: number }) => (o.x - tx) ** 2 + (o.z - tz) ** 2 < (dist + 9) ** 2;
    // Looking at a house, not past one.
    const walls = blocks.filter((b) => b.id !== eye.open && close(b) && !(Math.abs(tx - b.x) < b.hx && Math.abs(tz - b.z) < b.hz));
    const leaves = crowns.filter(close);
    let over = 0;
    for (let i = 0; i < 27; i++) {
      const p = level + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.07;
      if (p < Math.min(level, 0.16) || p > 1.25) continue;
      const [cx, cy, cz] = [Math.sin(yaw) * Math.cos(p), Math.sin(p), Math.cos(yaw) * Math.cos(p)];
      if (walls.some((b) => {
        for (let t = 0.6; t < dist; t += 0.5) if (Math.abs(tx + cx * t - b.x) < b.hx && Math.abs(tz + cz * t - b.z) < b.hz && at.y + 1.1 + cy * t < b.y + b.h) return true;
        return false;
      })) continue;
      if (p >= level) over ||= p;
      if (!leaves.some((l) => behind(l, tx, at.y + 0.5, tz, cx, cy, cz, dist) || behind(l, tx, at.y + 1.75, tz, cx, cy, cz, dist))) return p;
    }
    // No way past the leaves: over the roofs will have to do.
    blind = true;
    return over || 1.25;
  }

  /** Whether the way from a point towards the eye goes through a tree's leaves, with an arm's length to spare. */
  function behind(l: (typeof crowns)[number], x: number, y: number, z: number, cx: number, cy: number, cz: number, dist: number): boolean {
    for (let t = 0; t < dist; t += 0.4) {
      const up = (y + cy * t - l.y) / (l.h + 0.1);
      if (up > 1) return false;
      if (up < -1) continue;
      // Fuller at its corners than an egg.
      const out = ((x + cx * t - l.x) ** 2 + (z + cz * t - l.z) ** 2) / (l.r + 0.35) ** 2;
      if (out * out + up ** 4 < 1) return true;
    }
    return false;
  }

  // ------------------------------------------------------------ hands on the paper
  const drag = new Map<number, { x: number; y: number }>();
  const [g0, g1] = [new Vector3(), new Vector3()];
  let turning = false;
  let last = 0;

  const local = (e: PointerEvent | WheelEvent) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const still = (e: Event) => e.preventDefault();
  const zoom = (by: number, x: number, y: number) => {
    // Once they've zoomed a room for themselves it's theirs to frame.
    if (room.id && !room.free) { room.free = true; want.close = at.close; }
    const before = spanOf(want.close);
    want.close = Math.max(-0.3, Math.min(1.1, want.close + by));
    // Keep what's under the finger under the finger.
    if (eye.ground(x, y, g0)) {
      const k = 1 - spanOf(want.close) / before;
      want.x += (g0.x - want.x) * k;
      want.z += (g0.z - want.z) * k;
    }
  };
  function down(e: PointerEvent): void {
    drag.set(e.pointerId, local(e));
    canvas.setPointerCapture(e.pointerId);
    turning = e.button === 2 || e.shiftKey;
    drift.x = drift.z = 0;
    last = e.timeStamp;
  }
  function moved(e: PointerEvent): void {
    const from = drag.get(e.pointerId);
    if (!from) return;
    const to = local(e);
    if (drag.size === 1) {
      const [dx, dy] = [to.x - from.x, to.y - from.y];
      if (Math.abs(dx) + Math.abs(dy) < 0.5) return;
      if (turning) want.yaw -= dx * 0.006;
      else {
        const s = (spanOf(at.close) / h);
        const [sx, sz] = [-dx * s, (-dy * s) / Math.max(0.35, Math.sin(at.pitch))];
        const [c, n] = [Math.cos(at.yaw), Math.sin(at.yaw)];
        const [mx, mz] = [sx * c + sz * n, -sx * n + sz * c];
        want.x += mx; want.z += mz;
        const dt = Math.max(0.008, (e.timeStamp - last) / 1000);
        drift.x = drift.x * 0.6 + (mx / dt) * 0.4 * 0.35; drift.z = drift.z * 0.6 + (mz / dt) * 0.4 * 0.35;
      }
      last = e.timeStamp;
      onMoved();
    } else if (drag.size === 2) {
      let other = from;
      for (const [id, p] of drag) if (id !== e.pointerId) other = p;
      const [a, b] = [Math.hypot(from.x - other.x, from.y - other.y), Math.hypot(to.x - other.x, to.y - other.y)];
      const [mx, my] = [(to.x + other.x) / 2, (to.y + other.y) / 2];
      if (a > 8 && b > 8) zoom(Math.log(b / a) / Math.log(spanOf(0) / near), mx, my);
      want.yaw += Math.atan2(Math.sin(Math.atan2(to.y - other.y, to.x - other.x) - Math.atan2(from.y - other.y, from.x - other.x)), Math.cos(Math.atan2(to.y - other.y, to.x - other.x) - Math.atan2(from.y - other.y, from.x - other.x)));
      if (eye.ground((from.x + other.x) / 2, (from.y + other.y) / 2, g0) && eye.ground(mx, my, g1)) { want.x += g0.x - g1.x; want.z += g0.z - g1.z; }
      onMoved();
    }
    from.x = to.x; from.y = to.y;
  }
  function up(e: PointerEvent): void {
    drag.delete(e.pointerId);
    if (e.timeStamp - last > 90) drift.x = drift.z = 0;
  }
  function wheel(e: WheelEvent): void {
    e.preventDefault();
    const p = local(e);
    zoom(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * 0.0016, p.x, p.y);
    onMoved();
  }
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", moved);
  for (const e of ["pointerup", "pointercancel", "lostpointercapture"] as const) canvas.addEventListener(e, up);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("contextmenu", still);
  drift = { x: 0, z: 0 };
  return eye;
}
