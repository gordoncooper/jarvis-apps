import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { apply, corners, fromCorners, inverse } from '../src/track/homography.js';
import { agreement, createPattern, refine, search } from '../src/track/lock.js';
import { oneEuro, poseOf } from '../src/track/pose.js';
import { drift, pyramid } from '../src/track/drift.js';
import { readCodes } from '../src/track/reader.js';
import { prepareZXingModule, ZXING_WASM_SHA256 } from '../src/vendor/zxing-wasm/reader/index.js';
import { createEye, thumb } from './eye.mjs';
import { draw, lookAt, luma, project, rng, room, tag } from './scene.mjs';

const W = 480, H = 640, F = 1440, dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wasm = fs.readFileSync(new URL('../src/vendor/zxing-wasm/zxing_reader.wasm', import.meta.url));
prepareZXingModule({ overrides: { wasmBinary: wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.length) } });

const near = (surf) => surf.filter((s) => s.kind === 'tag' || s.ss === 2);
const see = (surf, cam, o = {}) => luma(draw(surf, [].concat(cam), { W, H, ...o }));
const where = (t, cam) => t.corners.map((c) => project(cam, W, H, c).slice(0, 2));
const whole = (data) => ({ data, w: W, x0: 0, y0: 0, x1: W - 1, y1: H - 1 });
// a picture's first pixel has its middle at 0.5; the lock counts from pixel middles
const half = (c) => c.map(([x, y]) => [x - 0.5, y - 0.5]);

test('four corners make the map, and the map gives them back', () => {
  const c = [[10, 20], [110, 35], [100, 140], [5, 120]], Q = fromCorners(c);
  corners(Q).forEach((p, i) => assert.ok(dist2(p, c[i]) < 1e-9));
  const [x, y] = apply(inverse(Q), ...apply(Q, 0.3, -0.7));
  assert.ok(Math.abs(x - 0.3) < 1e-9 && Math.abs(y + 0.7) < 1e-9);
});

test('the pose comes back from the corners', () => {
  for (const [dist, yaw, pitch, roll] of [[0.65, 0, 0, 0], [1, 30, 10, 5], [2, -45, 20, -12], [1.5, 60, -15, 90], [2, 20, 40, 180]]) {
    const cam = lookAt([0, 0, 0], { dist, yaw, pitch, roll, f: F }), t = tag('x', 0.12, [0, 0, 0]), p = poseOf(fromCorners(where(t, cam)), W, H, F);
    const deg = (r) => (r * 180) / Math.PI, up = project(cam, W, H, [0, -1e-4, 0]);
    assert.ok(Math.abs(deg(p.yaw) - yaw) < 0.01, `yaw ${deg(p.yaw)} for ${yaw}`);
    assert.ok(Math.abs(deg(p.pitch) - pitch) < 0.01, `pitch ${deg(p.pitch)} for ${pitch}`);
    assert.ok(Math.abs(p.dist * 0.12 - dist) < 1e-3);
    assert.ok(Math.abs(p.size - (F * 0.12) / dist) < 0.05, 'as wide as it would be face-on');
    assert.ok(dist2([p.x, p.y], [W / 2, H / 2]) < 1e-6);
    const n = Math.hypot(up[0] - W / 2, up[1] - H / 2);
    assert.ok(dist2(p.up, [(up[0] - W / 2) / n, (up[1] - H / 2) / n]) < 1e-3);
  }
});

test('the lock finds a code to a fraction of a pixel, at every distance and angle it is for', () => {
  const surf = near(room(['node1'], { size: 0.119 })), t = surf.at(-1), p = createPattern(t.n, t.bits);
  for (const [dist, yaw, noise, blur] of [[1, 0, 0.014, 0.8], [1, 45, 0.014, 0.8], [2, 0, 0.03, 1.1], [2, 45, 0.03, 1.1], [2, -60, 0.014, 0.8]]) {
    const cam = lookAt([0, 0.005, 0], { dist, yaw, pitch: 10, roll: 4, f: F }), img = whole(see(surf, cam, { noise, blur })), c = half(where(t, cam));
    const off = fromCorners(c.map(([x, y], i) => [Math.round(x + 1.4), Math.round(y - 1.2 + (i % 2))])), s = search(p, img, off, 2.5), r = refine(p, img, s.H);
    assert.ok(r.fit > 0.9, `fits ${r.fit}`);
    corners(r.H).forEach((q, i) => assert.ok(dist2(q, c[i]) < 0.35, `${dist} m, ${yaw}°: corner ${i} is ${dist2(q, c[i]).toFixed(2)} px off`));
  }
});

test('from one picture to the next it may start a third of a module off, and still lands', () => {
  const surf = near(room(['node1'], { size: 0.119 })), t = surf.at(-1), p = createPattern(t.n, t.bits), cam = lookAt([0, 0.005, 0], { dist: 1, yaw: 10, f: F }), img = whole(see(surf, cam)), c = half(where(t, cam)), Q = fromCorners(c), d = (0.33 * dist2(c[0], c[1])) / t.n;
  for (let a = 0; a < 2 * Math.PI; a += Math.PI / 6) for (const zoom of [0.99, 1, 1.01]) {
    const [x, y] = apply(Q, 0, 0), r = refine(p, img, fromCorners(c.map(([u, v]) => [x + (u - x) * zoom + d * Math.cos(a), y + (v - y) * zoom + d * Math.sin(a)])), { near: true });
    assert.ok(r && dist2(apply(r.H, 0, 0), [x, y]) < 0.15, `${a.toFixed(1)}, ${zoom}: ${r && dist2(apply(r.H, 0, 0), [x, y]).toFixed(2)} px off`);
  }
});

test('a finger over a quarter of the code does not move it', () => {
  const surf = near(room(['node1'], { size: 0.119 })), t = surf.at(-1), p = createPattern(t.n, t.bits), cam = lookAt([0, 0.005, 0], { dist: 1, yaw: 20, f: F }), l = see(surf, cam), c = half(where(t, cam));
  for (let y = Math.round(c[0][1]); y < (c[0][1] + c[2][1]) / 2; y++) l.fill(150, y * W + Math.round(c[0][0]) - 20, y * W + Math.round((c[0][0] + c[1][0]) / 2));
  const r = refine(p, whole(l), fromCorners(c.map(([x, y]) => [x + 1, y - 1])));
  const mid = (q) => apply(q, 0, 0);
  assert.ok(dist2(mid(r.H), mid(fromCorners(c))) < 0.3, `the middle is ${dist2(mid(r.H), mid(fromCorners(c))).toFixed(2)} px off`);
  corners(r.H).forEach((q, i) => assert.ok(dist2(q, c[i]) < 1.5, `corner ${i} is ${dist2(q, c[i]).toFixed(2)} px off`));
});

test('the lock says no where there is no code', () => {
  const [a] = near(room(['node1'], { size: 0.119 })).filter((s) => s.kind === 'tag'), p = createPattern(a.n, a.bits), cam = lookAt([0, 0, 0], { dist: 1, f: F });
  const wall = whole(see(room(['node1']).filter((s) => s.kind !== 'tag'), cam)), H0 = fromCorners(half(where(a, cam))), r = refine(p, wall, search(p, wall, H0, 4).H);
  assert.ok(!r || r.fit < 0.4, `fits ${r?.fit}`);
  assert.equal(agreement(p, whole(new Uint8Array(W * H).fill(90)), H0), 0);
});

test('the picture says how the hand moved', () => {
  const surf = room(['node1', 'node2'], { size: 0.119 }), a = lookAt([0, 0, 0], { dist: 1.5, f: 900 }), first = pyramid(thumb(see(surf, a, { blur: 0 }), W, H, 8));
  for (const o of [{ off: [0.03, 0] }, { off: [-0.02, 0.04], roll: 3 }, { dist: 1.46 }]) {
    const b = lookAt([0, 0, 0], { dist: 1.5, f: 900, ...o }), d = drift(first, pyramid(thumb(see(surf, b, { blur: 0, light: 0.8 }), W, H, 8)));
    for (const X of [[-0.13, 0, 0], [0.13, 0, 0]]) {
      const [x, y] = project(a, W, H, X).map((v) => v / 8 - 0.5), to = project(b, W, H, X), q = apply(d, x, y);
      assert.ok(dist2(q.map((v) => (v + 0.5) * 8), to) < 3, `${JSON.stringify(o)}: ${dist2(q.map((v) => (v + 0.5) * 8), to).toFixed(1)} px off`);
    }
  }
});

test('a code across the room is read, small as it is there', async () => {
  const surf = near(room(['node1'], { size: 0.119 })), t = surf.at(-1);
  for (const [dist, yaw] of [[0.65, 0], [2, 0], [2, 45], [2, -45]]) {
    const cam = lookAt([0, 0, 0], { dist, yaw, pitch: 8, f: 0.69 * 1920 }), [f] = await readCodes(see(surf, cam, { noise: 0.016, blur: 0.9 }), W, H);
    assert.equal(f?.text, t.text, `${dist} m, ${yaw}°`);
    where(t, cam).forEach((c, i) => assert.ok(dist2(f.corners[i], c) < 3));
    assert.deepEqual(f.dark, t.bits, 'the pattern the lock needs comes with it');
  }
});

/** A tracker that has seen `names` from `cam`, and a way to show it more. */
function follow(names, cam, o = {}) {
  const surf = room(names, { size: 0.119, ...o }), eye = createEye(), tags = surf.filter((s) => s.kind === 'tag'), look = (c, more) => eye.see(more?.l || see(surf, c, more), W, H, more?.dt || 1 / 30);
  const read = (list = tags, c = cam) => eye.tracker.found(list.map((t) => ({ text: t.text, n: t.n, dark: t.bits, corners: where(t, c) })), eye.tracker.frame);
  look(cam); read(); look(cam);
  return { eye, tags, look, read, tracker: eye.tracker };
}
const from = (o) => lookAt([0, 0, 0], { dist: 1.6, f: F * 0.6, ...o });

test('codes are followed as the phone moves, and nothing jumps between them', () => {
  const { tags, look } = follow(['node1', 'node2'], from({}));
  for (let i = 1; i <= 8; i++) {
    const cam = from({ yaw: i * 1.5, off: [0.012 * i, -0.006 * i] }), list = look(cam, { seed: i });
    for (const t of tags) {
      const o = list.find((l) => l.key === t.text), [x, y] = project(cam, W, H, t.c);
      assert.equal(o.state, 'locked');
      assert.ok(dist2([o.x, o.y], [x, y]) < 0.3, `picture ${i}: ${dist2([o.x, o.y], [x, y]).toFixed(2)} px`);
    }
  }
});

test('a code that drops out stays a moment, goes with the picture, then goes', () => {
  const { tags, look } = follow(['node1'], from({})), bare = room(['node1']).filter((s) => s.kind !== 'tag'), [t] = tags;
  let cam;
  for (let i = 1; i <= 6; i++) {
    cam = from({ off: [0.01 * i, 0] });
    const [o] = look(cam, { l: see(bare, cam, { seed: i }) });
    assert.equal(o.state, 'held');
    assert.equal(o.alpha, 1);
    assert.ok(dist2([o.x, o.y], project(cam, W, H, t.c)) < 6, 'carried to where the box is');
  }
  assert.equal(look(cam)[0].state, 'locked', 'and caught again without the reader');
  const gone = see(bare, cam, { seed: 1 });
  let list;
  for (let i = 0; i < 14; i++) list = look(cam, { l: gone, dt: 0.1 });
  assert.deepEqual(list, []);
});

test('it stays 0.7 s and is gone after 1.3 s', () => {
  const { look } = follow(['node1'], from({})), l = see(room(['node1']).filter((s) => s.kind !== 'tag'), from({}), { seed: 1 }), alpha = [];
  for (let i = 0; i < 28; i++) alpha.push(look(from({}), { l, dt: 1 / 20 })[0]?.alpha ?? 0);
  assert.ok(alpha[12] > 0.98 && alpha[15] < 0.95 && alpha[15] > 0.7 && alpha[27] === 0, [12, 15, 27].map((i) => alpha[i]).join());
});

test('a lamp nobody can place goes at once where it could stand on the next machine, and stays where it could not', () => {
  const bare = room(['node1']).filter((s) => s.kind !== 'tag'), left = (dt, step) => {
    const { look } = follow(['node1'], from({}));
    look(from({}), { dt });
    return [1, 2, 3].map((i) => { const cam = from({ off: [step * i, 0] }); return +(look(cam, { l: see(bare, cam, { seed: i }), dt })[0]?.alpha ?? 0).toFixed(2); });
  };
  assert.deepEqual(left(1 / 30, 0.004), [1, 1, 1], 'no hand gets a machine further in a thirtieth of a second');
  assert.deepEqual(left(1 / 9, 0.004), [0, 0, 0], 'in a ninth one can');
  // and where two pictures have nothing in common, nothing says where it went
  const { look } = follow(['node1'], from({})), dots = (k) => Uint8Array.from({ length: W * H }, (_, i) => ((((i % W) >> 5) * 7 + ((i / W) >> 5) * 13 + k * 31) % 11) * 23);
  assert.deepEqual(look(null, { l: dots(4), dt: 1 / 15 }), []);
});

const film = new Map();
/** A plain wall with six small boxes close together, all looking alike but for their codes. Its pictures are kept. */
function row() {
  const surf = room(['node1', 'node2', 'node3', 'node4', 'node5', 'node6'], { size: 0.09, gap: 0.16 }).filter((s) => !(s.kind === 'plate' && s.w === 0.25)), tags = surf.filter((s) => s.kind === 'tag'), eye = createEye();
  surf[0].at = () => [0.36, 0.35, 0.33];
  eye.tracker.know(tags.map((t) => ({ text: t.text, n: t.n, dark: t.bits })));
  const cam = (x) => lookAt([x, 0, 0], { dist: 1, f: F * 0.75 }), read = (x, at) => eye.tracker.found(tags.map((t) => ({ text: t.text, n: t.n, dark: t.bits, corners: where(t, cam(x)) })).filter((f) => f.corners.every(([u]) => u > 0 && u < W)), at);
  const picture = (x, seed, blur) => { const id = [x, seed, blur].join(); if (!film.has(id)) film.set(id, see(surf, blur ? [-1, 0, 1].map((k) => cam(x + (k * blur) / 2)) : cam(x), { seed })); return film.get(id); };
  /** Each lamp that is up, and the machine whose code is nearest to it. */
  const look = (x, seed, blur = 0) => eye.see(picture(x, seed, blur), W, H, 1 / 9).map((o) => { const d = (t) => dist2([o.x, o.y], project(cam(x), W, H, t.c)); return [o.key.slice(-5), tags.reduce((a, b) => (d(b) < d(a) ? b : a)).name, o.state]; });
  return { surf, eye, look, read };
}

test('a hand that sweeps on by a machine or two: no lamp on the wrong one, and the right ones at once', () => {
  for (const boxes of [1, 2]) for (const late of [true, false]) {
    const { eye, look, read } = row(), a = -0.16, b = a + boxes * 0.16;
    look(a, 1);
    if (!late) { read(a, eye.tracker.frame); look(a, 2); }
    const at = eye.tracker.frame, all = [look((a + b) / 2, 3, 0.02), look(b, 4)];
    read(a, at);                                             // what the reader made of the first picture comes only now
    for (let i = 5; i < 8; i++) all.push(look(b, i));
    for (const l of all.flat()) assert.equal(l[0], l[1], `${boxes} on, ${late ? 'read late' : 'followed'}: ${l}`);
    if (!late) assert.ok(all[1].some((l) => l[2] === 'locked'), 'in the first sharp picture');
    assert.ok(all.at(-1).some((l) => l[2] === 'locked'));
  }
});

test('a phone swayed before the row while its codes come in: no lamp takes over another one\'s mistake', () => {
  // one wide picture of the row, and the phone's view slid over it: a picture costs next to nothing
  const surf = row().surf, wide = 2000, cam = lookAt([0, 0, 0], { dist: 1, f: 972 }), pan = luma(draw(surf, [cam], { W: wide, H, seed: 1 }));
  const tags = surf.filter((s) => s.kind === 'tag').map((t) => ({ text: t.text, n: t.n, dark: t.bits, p: project(cam, wide, H, t.c), corners: t.corners.map((q) => project(cam, wide, H, q).slice(0, 2)) }));
  const view = (x, smear, r) => {
    const o = new Uint8Array(W * H), n = Math.max(1, Math.round(smear)), a = Math.round(x - smear / 2);
    for (let v = 0; v < H; v++) { const e = v * wide + a; let sum = 0; for (let k = 0; k < n; k++) sum += pan[e + k]; for (let u = 0; u < W; u++) { o[v * W + u] = sum / n + (r() - 0.5) * 6; sum += pan[e + u + n] - pan[e + u]; } }
    return o;
  };
  for (const seed of [31, 54]) {
    const r = rng(seed), far = 100 + 90 * r(), w = 3.5 + 3 * r(), ph = 6.28 * r(), mid = (wide - W) / 2 + (r() - 0.5) * 300, eye = createEye(), at = (t) => mid + far * Math.sin(w * t + ph) + 0.25 * far * Math.sin(2.7 * w * t + 2 * ph);
    eye.tracker.know(tags);
    let reading = null;
    for (let i = 0; i < 30; i++) {
      const t = i / 7, x = at(t), smear = Math.abs(at(t + 0.005) - at(t - 0.005)), lamps = eye.see(view(x, smear, r), W, H, 1 / 7);
      if (reading && i >= reading.due) { eye.tracker.found(reading.list, reading.at); reading = null; }
      // the reader answers a picture or two later, sees nothing in a blur, and misses one code in four
      reading ||= { due: i + 1 + (r() < 0.4 ? 1 : 0), at: eye.tracker.frame, list: smear > 5 ? [] : tags.filter((q) => q.corners.every(([a]) => a - x > 3 && a - x < W - 3) && r() < 0.75).map((q) => ({ ...q, corners: q.corners.map(([a, b]) => [a - x, b]) })) };
      for (const o of lamps) { const d = (q) => dist2([q.p[0] - x, q.p[1]], [o.x, o.y]), on = tags.reduce((a, b) => (d(b) < d(a) ? b : a)); assert.ok(on.text === o.key || o.alpha < 0.3, `seed ${seed}, picture ${i}: ${o.key.slice(-5)} stands on ${on.text.slice(-5)}`); }
    }
  }
});

test('where the view is another one, or a box was moved, no lamp stands where its box was before', () => {
  const names = ['node1', 'node2', 'node3'], cam = from({}), { look, tracker } = follow(names, cam, { gap: 0.17 }), hidden = (gap) => room(names, { size: 0.119, gap }).filter((s) => s.name !== 'node1');
  tracker.know(names.map((n) => tag(`https://goggles.apps.home.lan/#node=${n}`, 1, [0, 0, 0])).map((t) => ({ text: t.text, n: t.n, dark: t.bits })));
  const up = () => tracker.list().filter((o) => o.alpha > 0.3).map((o) => o.key.slice(-5)).sort();
  // node1 gets covered while the others are followed: its lamp stays
  look(cam, { l: see(hidden(0.17), cam, { seed: 2 }) });
  assert.deepEqual(up(), names);
  // the same with a jump of half a box: all are lost and two are found as they stood, so the third is known too
  const on = from({ off: [0.055, 0] });
  look(on, { l: see(hidden(0.17), on, { seed: 3 }) });
  assert.deepEqual(up(), names);
  // and a jump to where they stand further apart: nothing says where node1 is
  look(cam, { l: see(hidden(0.21), cam, { seed: 4 }) });
  for (let i = 5; i < 8; i++) { look(cam, { l: see(hidden(0.21), cam, { seed: i }) }); assert.ok(!up().includes('node1'), `picture ${i}: ${up()}`); }
});

test('a code with a hand on it goes with its neighbour, not with the wall behind them', () => {
  const { tags, look } = follow(['node1', 'node2'], from({})), [a] = tags;
  for (let i = 1; i <= 10; i++) {
    const cam = from({ yaw: 3 * Math.sin(i / 6), pitch: 2 * Math.sin(i / 9), off: [0.012 * Math.sin(i / 7), 0] }), l = see(room(['node1', 'node2'], { size: 0.119 }), cam, { seed: i }), [x, y] = project(cam, W, H, a.c);
    for (let v = Math.max(0, Math.round(y - 60)); v < y + 60; v++) l.fill(140, v * W + Math.max(0, Math.round(x - 60)), v * W + Math.round(x + 60));
    const o = look(cam, { l }).find((t) => t.key === a.text);
    assert.equal(o.state, 'held');
    assert.ok(dist2([o.x, o.y], [x, y]) < 2.5, `picture ${i}: ${dist2([o.x, o.y], [x, y]).toFixed(1)} px`);
  }
});

test("a neighbour's code is not taken for this one, though nine squares in ten are the same", () => {
  const cam = from({ yaw: 40 }), { look, tracker } = follow(['node4'], cam), names = ['node1', 'node2', 'node3', 'node4'];
  tracker.know(names.map((n) => tag(`https://goggles.apps.home.lan/#node=${n}`, 1, [0, 0, 0])).map((t) => ({ text: t.text, n: t.n, dark: t.bits })));
  look(cam, { l: see(room(['node2'], { size: 0.119 }), cam, { seed: 1 }) });
  assert.deepEqual(tracker.list().map((o) => [o.key.slice(-5), o.state]), [['node2', 'locked']], 'it is taken for what it is');
});

test('one code hanging twice keeps its lamp where it stands', () => {
  const cam = from({}), { tags: [t], look, tracker } = follow(['node1'], cam), at = where(t, cam), away = at.map(([x, y]) => [x + 90, y]);
  tracker.found([{ text: t.text, n: t.n, dark: t.bits, corners: away }], tracker.frame);
  const [o] = look(cam);
  assert.ok(o.state === 'locked' && dist2([o.x, o.y], project(cam, W, H, t.c)) < 0.3);
});

test('a phone that swings away and back finds the code at once, whatever an older reading said', () => {
  const { tags: [t], look, read } = follow(['node1'], from({})), away = from({ yaw: 35, off: [0.12, 0.05] });
  look(away);
  read([t], from({ off: [-0.1, 0] }));
  look(away);
  read([t], away);
  const [o] = look(away);
  assert.equal(o.state, 'locked');
  assert.ok(dist2([o.x, o.y], project(away, W, H, t.c)) < 0.3, `${dist2([o.x, o.y], project(away, W, H, t.c)).toFixed(2)} px`);
});

test('when pictures are skipped, a code that went too far is found by how its neighbour went', () => {
  const { look } = follow(['node1', 'node2'], from({}));
  look(from({}), { seed: 2 });
  assert.deepEqual(look(from({ yaw: 13, off: [0.02, 0] }), { seed: 3 }).map((o) => o.state), ['locked', 'locked']);
});

test('when another machine hangs where one was, the reader has the last word', () => {
  const cam = from({}), { look, read, tracker } = follow(['node1'], cam), other = room(['node2'], { size: 0.119 }), t = other.filter((s) => s.kind === 'tag');
  look(cam, { l: see(other, cam) });
  read(t);
  look(cam, { l: see(other, cam) });
  assert.deepEqual(tracker.list().map((o) => [o.key, o.state]), [[t[0].text, 'locked']]);
});

test('an angle is steadied at rest and followed on the move', () => {
  const f = oneEuro(0.8, 1, true), out = [];
  for (let i = 0; i < 60; i++) out.push(f((i % 2 ? 0.02 : -0.02) + Math.PI, 1 / 30));
  const last = out.slice(-10).map((v) => Math.atan2(Math.sin(v - Math.PI), Math.cos(v - Math.PI)));
  assert.ok(Math.max(...last) - Math.min(...last) < 0.012, 'and across the half turn');
  for (let i = 0; i < 30; i++) out.push(f(Math.PI + i * 0.05, 1 / 30));
  assert.ok(Math.abs(out.at(-1) - Math.PI - 29 * 0.05) < 0.15);
});

test("the libraries are upstream's", async () => {
  const { createHash } = await import('node:crypto');
  assert.equal(createHash('sha256').update(wasm).digest('hex'), ZXING_WASM_SHA256);
});
