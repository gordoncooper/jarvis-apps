// gfx/room.js: ?source=sample's stand-in for the camera: a shelf of machines with real codes on them, seen by a hand
// that is never quite still. It is painted into the same texture a camera picture would go to, so the reader, the tracker
// and the lamps do the same work on it.
import { codeOf } from '../ui/codes.js';
import { FOCAL } from '../track/pose.js';
import { program, texture } from './gl.js';

const VS = `
uniform mat3 turn; uniform vec3 eye, mid, half_; uniform vec4 lens; out vec3 at, n, w;
void main() {
  // a cube's 36 corners from its number
  int f = gl_VertexID / 6, k = gl_VertexID % 6, a = f / 2, s = (f & 1) * 2 - 1;
  vec2 q = vec2(k == 1 || k == 2 || k == 4 ? 1.0 : -1.0, k == 2 || k == 4 || k == 5 ? 1.0 : -1.0);
  vec3 c; c[a] = float(s); c[(a + 1) % 3] = q.x; c[(a + 2) % 3] = q.y;
  at = c * half_; n = vec3(0.0); n[a] = float(s); w = mid + at;
  vec3 v = turn * w + eye;                                  // x right, y down, z away
  // the target's first row is the picture's first: y stays as it is
  gl_Position = vec4(v.x * lens.x, v.y * lens.y, (v.z - 0.1) * 1.02, v.z);
}`;
const FS = `
in vec3 at, n, w; out vec4 o;
uniform vec3 color, half_; uniform int kind; uniform sampler2D card; uniform float time;
float hash(vec2 p) { return fract(sin(dot(floor(p), vec2(41.3, 289.1))) * 43758.5); }
float soft(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y); }
void main() {
  vec3 c = color, lamp = vec3(-0.9, -1.1, -1.3), l = lamp - w;
  if (kind == 1) { c *= 0.86 + 0.22 * soft(w.xy * 5.0) + 0.05 * soft(w.xy * 60.0); }                       // plaster
  if (kind == 2) { c *= 0.75 + 0.35 * soft(vec2(w.x * 5.0, (w.y + w.z) * 90.0)) + 0.1 * soft(w.xz * 200.0); } // wood
  if (kind == 3 && n.z < 0.0) {                                                                            // a machine's face
    vec2 p = at.xy / half_.xy;
    c *= 0.9 + 0.1 * smoothstep(0.98, 0.9, max(abs(p.x), abs(p.y)));
    if (p.y > 0.80 && p.y < 0.92 && abs(p.x) < 0.62) c *= mod(p.x * 26.0, 1.0) < 0.55 ? 0.25 : 1.0;
    float led = length((at.xy - vec2(half_.x * 0.86, half_.y * 0.86)) * 260.0);
    c = mix(c, vec3(0.5, 1.6, 1.0), smoothstep(1.2, 0.6, led));
  }
  if (kind == 4) c = texture(card, at.xy / half_.xy * 0.5 + 0.5).rgb * vec3(0.93, 0.92, 0.89);
  if (kind == 5) c *= abs(at.y / half_.y) > 0.72 && abs(at.y / half_.y) < 0.80 ? 1.7 : 1.0;                 // a book's bands
  float day = max(0.0, dot(n, normalize(l))) * 2.1 / (0.6 + dot(l, l)) + 0.38 + 0.10 * max(0.0, -n.y);
  if (kind == 1) day *= 0.55 + 0.45 * smoothstep(-0.24, 0.1, abs(w.y + 0.05) - 0.12);                      // the shelf's shade
  c = c * day * vec3(1.06, 0.98, 0.88);
  o = vec4(pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
}`;

const SIZE = 0.119, GAP = 0.255;                          // the printed code, and the machines' distance, in metres

export function createRoom(gl, names) {
  const pr = program(gl, VS, FS), vao = gl.createVertexArray(), aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const cards = names.map((name) => {
    const { n, dark } = codeOf(`https://sample.goggles/#node=${name}`), k = 12, q = n + 8, c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = c.height = q * k;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#0c0c0e';
    for (let i = 0; i < n * n; i++) if (dark[i]) g.fillRect(((i % n) + 4) * k, (Math.floor(i / n) + 4) * k, k, k);
    const tex = texture(gl, { min: gl.LINEAR_MIPMAP_LINEAR });
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return { tex, half: (SIZE * q) / n / 2 };
  });
  const things = [], put = (kind, mid, half, color, card) => things.push({ kind, mid, half, color, card });
  put(1, [0, 0, 0.42], [6, 4, 0.01], [0.52, 0.49, 0.44]);
  for (const y of [0.128, 0.62, -0.62]) put(2, [0, y, 0.2], [2.2, 0.014, 0.21], [0.50, 0.28, 0.13]);
  names.forEach((_, i) => {
    const x = (i - (names.length - 1) / 2) * GAP;
    put(3, [x, 0.012, 0.09], [0.095, 0.1, 0.085], i % 2 ? [0.075, 0.078, 0.085] : [0.10, 0.10, 0.11]);
    put(4, [x, 0, 0.0035], [cards[i].half, cards[i].half, 0.0005], [1, 1, 1], cards[i].tex);
  });
  // books, a box: something to look at that isn't a machine
  const ink = [[0.55, 0.12, 0.10], [0.10, 0.22, 0.34], [0.62, 0.44, 0.12], [0.14, 0.28, 0.18], [0.40, 0.16, 0.30], [0.70, 0.64, 0.52]];
  for (let s = 0; s < 2; s++) for (let i = 0, x = s ? -0.8 : 0.84; i < 9; i++) { const w = 0.012 + ((i * 7 + s * 3) % 5) * 0.004, h = 0.085 + ((i * 5 + s) % 4) * 0.012; x += w * (s ? -1 : 1); put(5, [x, 0.114 - h, 0.16], [w - 0.001, h, 0.07], ink[(i * 2 + s) % 6]); x += w * (s ? -1 : 1); }
  for (let i = 0, x = -0.62; i < 22; i++) { const w = 0.014 + ((i * 5) % 6) * 0.004, h = 0.10 + ((i * 3) % 5) * 0.014; x += w; if (i % 9 !== 6) put(5, [x, 0.606 - h, 0.16], [w - 0.001, h, 0.08], ink[(i * 5) % 6]); x += w; }

  const view = { yaw: -12, pitch: 9, dist: 1.05, x: innerHeight > innerWidth ? GAP : 0,   // a phone held upright sees three: at rest, at work and silent
    y: -0.08 }, to = { ...view };
  let last = 0, msaa = null, fb = gl.createFramebuffer();

  const sway = (t, a, s) => a * (Math.sin(t * 0.9 + s) + 0.45 * Math.sin(t * 2.3 + s * 2.1) + 0.06 * Math.sin(t * 21 + s * 3.3));
  return {
    to,
    fresh() { return performance.now() - last > 31; },
    size(vw, vh) { return vh >= vw ? [1080, 1920] : [1920, 1080]; },
    /** Look somewhere else: a finger's or a mouse's way in pixels, or a zoom. */
    turn(dx, dy) { to.yaw = Math.max(-58, Math.min(58, to.yaw + dx * 0.12)); to.pitch = Math.max(-8, Math.min(48, to.pitch + dy * 0.12)); },
    zoom(k) { to.dist = Math.max(0.45, Math.min(2.4, to.dist * k)); },
    paint(tex, W, H) {
      last = performance.now();
      const t = last / 1000;
      for (const k in view) view[k] += (to[k] - view[k]) * 0.08;
      const a = ((view.yaw + sway(t, 0.7, 1)) * Math.PI) / 180, b = ((view.pitch + sway(t, 0.5, 2)) * Math.PI) / 180, c = sway(t, 0.012, 3), f = FOCAL * Math.max(W, H);
      const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
      // round the up axis, then nod, then tilt the head; row by row
      const Y = [ca, 0, sa, 0, 1, 0, -sa, 0, ca], X = [1, 0, 0, 0, cb, -sb, 0, sb, cb], Z = [cc, -sc, 0, sc, cc, 0, 0, 0, 1];
      const m = (P, Q) => P.map((_, i) => P[i - (i % 3)] * Q[i % 3] + P[i - (i % 3) + 1] * Q[(i % 3) + 3] + P[i - (i % 3) + 2] * Q[(i % 3) + 6]);
      const R = m(Z, m(X, Y)), at = [view.x + sway(t, 0.006, 4), view.y + sway(t, 0.006, 5), 0];
      const eye = [0, 1, 2].map((r) => -(R[r * 3] * at[0] + R[r * 3 + 1] * at[1] + R[r * 3 + 2] * at[2]) + (r === 2 ? view.dist : 0));
      if (!msaa || msaa.w !== W || msaa.h !== H) {
        msaa?.free();
        const color = gl.createRenderbuffer(), depth = gl.createRenderbuffer(), o = gl.createFramebuffer(), s = Math.min(4, gl.getParameter(gl.MAX_SAMPLES));
        gl.bindRenderbuffer(gl.RENDERBUFFER, color); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.RGBA8, W, H);
        gl.bindRenderbuffer(gl.RENDERBUFFER, depth); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, s, gl.DEPTH_COMPONENT16, W, H);
        gl.bindFramebuffer(gl.FRAMEBUFFER, o);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, color);
        gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        msaa = { w: W, h: H, fb: o, free() { gl.deleteRenderbuffer(color); gl.deleteRenderbuffer(depth); gl.deleteFramebuffer(o); } };
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, msaa.fb);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0.05, 0.05, 0.05, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
      gl.useProgram(pr.p); gl.bindVertexArray(vao);
      gl.uniformMatrix3fv(pr.at.turn, false, [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]]);
      gl.uniform3fv(pr.at.eye, eye);
      gl.uniform4f(pr.at.lens, (2 * f) / W, (2 * f) / H, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(pr.at.card, 0);
      for (const o of things) { gl.uniform1i(pr.at.kind, o.kind); gl.uniform3fv(pr.at.mid, o.mid); gl.uniform3fv(pr.at.half_, o.half); gl.uniform3fv(pr.at.color, o.color); gl.bindTexture(gl.TEXTURE_2D, o.card || cards[0].tex); gl.drawArrays(gl.TRIANGLES, 0, 36); }
      gl.bindVertexArray(null);
      gl.disable(gl.DEPTH_TEST);
      // to the texture the eye reads
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, msaa.fb);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb);
      gl.blitFramebuffer(0, 0, W, H, 0, 0, W, H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    },
  };
}
