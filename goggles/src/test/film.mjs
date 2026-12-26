// test/film.mjs: a film of the shelf from known places, as a hand would hold the phone, and where each code is in it.
//
//   node test/film.mjs film.y4m      renders it (about seven minutes on two cores, 2 GB)
//
// Each picture carries its number in its top left corner, sixteen squares of black or white, so a test that drops
// pictures still knows which one it looks at.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import { draw, i420, lookAt, project, room } from './scene.mjs';

export const W = 1080, H = 1920, F = 0.75 * H, FPS = 30, STAMP = 16;
export const HOST = 'goggles.localhost:8799';   // a name of this machine's own, so a browser gives the page its camera without a certificate
const NAMES = ['node1', 'node2', 'node3'];

// [what, seconds, { dist, yaw, pitch }, more]: held as still as a hand can, unless it says otherwise
const still = (dist, yaw, pitch) => [`${dist} m, ${yaw}°`, 1, { dist, yaw, pitch }];
export const SHOTS = [
  ...[0.65, 1, 1.5, 2].flatMap((d) => [still(d, 0, 8), still(d, 30, 12), still(d, -45, 6)]),
  still(1.5, 55, 10), ['1 m, from 50° above', 1, { dist: 1, yaw: 8, pitch: 50 }],
  ['2 m, 45°, dim', 1, { dist: 2, yaw: 45, pitch: 10 }, { light: 0.3, noise: 0.03 }],
  ['walking in, 2 to 0.8 m', 3, { dist: 2, yaw: -25, pitch: 10 }, { to: { dist: 0.8, yaw: 20, pitch: 14 }, shake: 2 }],
  ['quick pan', 2, { dist: 1.3, yaw: 10, pitch: 8 }, { pan: 0.16 }],
  ['a hand in front for 0.4 s', 2, { dist: 1.2, yaw: 20, pitch: 10 }, { hand: [0.8, 1.2] }],
];
let n = 0;
export const PLAN = SHOTS.map(([what, s, from, more = {}]) => { const p = { what, first: n, count: Math.round(s * FPS), from, ...more }; n += p.count; return p; });
export const COUNT = n;

/** The camera at time t of a shot: drift, sway and tremor of a hand, on top of the shot's own way. */
function camera(shot, t) {
  const k = shot.to ? Math.min(1, t / (shot.count / FPS)) : 0, e = k * k * (3 - 2 * k), go = (q) => shot.from[q] + (shot.to ? (shot.to[q] - shot.from[q]) * e : 0), a = shot.shake || 1;
  const hand = (amp, s) => a * amp * (Math.sin(t * 2.5 + s) + 0.5 * Math.sin(t * 10.7 + s * 2) + 0.15 * Math.sin(t * 52 + s * 3));
  return lookAt([shot.pan ? shot.pan * Math.sin(t * 5) * go('dist') : 0, 0, 0], { dist: go('dist') * (1 + hand(0.006, 1)), yaw: go('yaw') + hand(0.6, 2), pitch: go('pitch') + hand(0.5, 3), roll: hand(0.7, 4), f: F, off: [hand(0.008, 5), hand(0.008, 6)] });
}
const at = (i) => { const shot = PLAN.find((s) => i < s.first + s.count); return { shot, t: (i - shot.first) / FPS }; };
const OPEN = 1 / 100;                    // seconds the shutter is open, as indoors in the evening

const scene = () => room(NAMES, { host: HOST, size: 0.119 });

/** Where picture i has each code: { name, x, y, size, up, corners } in pixels, at the middle of the exposure. */
export function truth(i) {
  const { shot, t } = at(i), cam = camera(shot, t + OPEN / 2), P = (X) => project(cam, W, H, X).slice(0, 2);
  return scene().filter((s) => s.kind === 'tag').map((s) => {
    const [x, y] = P(s.c), h = 1e-4;
    // how large the code looks: the most that a step on its face moves in the picture, whichever way the step goes
    const ax = P([s.c[0] + h, s.c[1], s.c[2]]).map((v, j) => (v - [x, y][j]) / h), ay = P([s.c[0], s.c[1] + h, s.c[2]]).map((v, j) => (v - [x, y][j]) / h);
    let most = 0;
    for (let q = 0; q < 180; q++) { const c = Math.cos((q * Math.PI) / 180), d = Math.sin((q * Math.PI) / 180); most = Math.max(most, Math.hypot(ax[0] * c + ay[0] * d, ax[1] * c + ay[1] * d)); }
    const l = Math.hypot(...ay);
    return { name: s.name, x, y, size: most * s.size, up: [-ay[0] / l, -ay[1] / l], corners: s.corners.map(P) };
  });
}

function picture(i) {
  const { shot, t } = at(i), poses = [0.17, 0.5, 0.83].map((k) => camera(shot, t + k * OPEN)), im = draw(scene(), poses, { W, H, seed: i + 1, noise: shot.noise || 0.016, light: shot.light || 1 });
  if (shot.hand && t >= shot.hand[0] && t < shot.hand[1]) for (let y = 650; y < 1500; y++) for (let x = 0; x < W; x++) { const e = (y * W + x) * 3, v = 0.9 + 0.1 * Math.sin(x / 90 + y / 140); im.rgb[e] = 188 * v; im.rgb[e + 1] = 132 * v; im.rgb[e + 2] = 108 * v; }
  return framed(im, i);
}

/** Picture i as a film holds it, its number in the corner. */
export function framed(im, i) {
  for (let b = 0; b < 16; b++) for (let y = 0; y < STAMP; y++) for (let x = 0; x < STAMP; x++) { const e = (y * im.W + b * STAMP + x) * 3; im.rgb[e] = im.rgb[e + 1] = im.rgb[e + 2] = (i >> b) & 1 ? 255 : 0; }
  return Buffer.concat([Buffer.from('FRAME\n'), ...i420(im)]);
}
export const header = (w, h, fps) => Buffer.from(`YUV4MPEG2 W${w} H${h} F${fps}:1 Ip A1:1 C420mpeg2\n`);
/** For a page: numberOf(gl, eye) gives the number of the picture it looks at. */
export const numbered = (stamp) => {
  let fb = null;
  window.numberOf = (gl, eye) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, (fb ??= gl.createFramebuffer()));
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, eye.pic, 0);
    const row = new Uint8Array(stamp * 16 * 4);
    gl.readPixels(0, stamp >> 1, stamp * 16, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    let i = 0;
    for (let b = 0; b < 16; b++) if (row[(b * stamp + (stamp >> 1)) * 4] > 127) i |= 1 << b;
    return i;
  };
};

if (process.argv[1] === import.meta.filename) {
  const [out, from, step] = process.argv.slice(2), frame = (W * H * 3) / 2 + 6;
  // played at a third of its speed: a machine without a GPU can then keep up, and what moves between two pictures is as in life
  const head = header(W, H, FPS / 3);
  if (from === undefined) {
    fs.writeFileSync(out, head);
    const cores = 2;
    await Promise.all(Array.from({ length: cores }, (_, k) => new Promise((ok, no) => fork(import.meta.filename, [out, k, cores]).on('exit', (c) => (c ? no(new Error(`part ${k} failed`)) : ok())))));
    console.log(`${COUNT} pictures`);
  } else {
    const fd = fs.openSync(out, 'r+');
    for (let i = +from; i < COUNT; i += +step) { const b = picture(i); fs.writeSync(fd, b, 0, b.length, head.length + i * frame); }
    fs.closeSync(fd);
  }
}
