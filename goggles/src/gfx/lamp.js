// gfx/lamp.js: draws the picture with its lights down, and the lamps on it.
import { BASE, BLOBS, CAP, GLASS, PLATE } from './shape.js';
import { COVER, program, texture } from './gl.js';
import { MOST } from '../track/tracker.js';

const f = (v) => v.toFixed(4);
// cool wax is violet, warm is red, hot is yellow; the height says it too, for eyes that don't tell these apart
const HEAT = `
vec3 heat(float h) {
  vec3 a = vec3(0.36, 0.13, 0.86), b = vec3(0.93, 0.13, 0.50), c = vec3(1.0, 0.40, 0.10), d = vec3(1.0, 0.86, 0.38);
  return h < 0.38 ? mix(a, b, h / 0.38) : h < 0.7 ? mix(b, c, (h - 0.38) / 0.32) : mix(c, d, (h - 0.7) / 0.3);
}`;

const ROOM = `
in vec2 uv; out vec4 o;
uniform sampler2D pic; uniform vec2 size, view, off; uniform float scale, down; uniform int n;
uniform mat3 plane[${MOST}]; uniform vec4 light[${MOST}];
void main() {
  vec2 p = (vec2(uv.x, 1.0 - uv.y) * view - off) / scale;
  vec3 c = texture(pic, p / size).rgb;
  // the lights go down, a little blue, and most of the room's colour with them: colour is the lamps'. Each one lights the
  // box and the wall it stands at
  c = mix(c, vec3(dot(c, vec3(0.3, 0.6, 0.1))), 0.62 * down);
  vec3 lit = mix(vec3(1.0), vec3(0.25, 0.25, 0.34), down); float shade = 0.0;
  for (int i = 0; i < n; i++) {
    vec3 q = plane[i] * vec3(p, 1.0);
    if (q.z <= 0.0) continue;
    vec2 v = q.xy / q.z;                                     // half code widths from the code's middle, y down
    float d = length(vec2(v.x, v.y - clamp(v.y, -6.0, 1.0)));
    lit += light[i].rgb * light[i].a / (1.0 + d * d * 0.30 + d * d * d * 0.03);
    float b = length(max(abs(v - vec2(0.0, 0.2)) - vec2(1.25), 0.0)); // the foot's shadow, over the paper it covers
    shade = max(shade, 1.0 - smoothstep(0.0, 0.8, b));
  }
  lit = lit / (1.0 + 0.22 * down * max(lit.r, max(lit.g, lit.b))) * (1.0 - 0.86 * down * shade);
  vec2 e = uv - 0.5;
  o = vec4(c * lit * (1.0 - 0.5 * down * dot(e, e)), 1.0);
}`;

const VS = `
uniform vec2 view, at; uniform vec4 axes; uniform vec4 box; out vec2 p;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  p = mix(box.xy, box.zw, q);
  vec2 s = at + axes.xy * p.x + axes.zw * p.y;
  gl_Position = vec4(s.x / view.x * 2.0 - 1.0, 1.0 - s.y / view.y * 2.0, 0.0, 1.0);
}`;

const FS = `
in vec2 p; out vec4 o;
uniform vec4 blob[${BLOBS}], wax[${BLOBS}]; uniform int n;
uniform float px, time, on, load, pool, yaw, alpha, gpu, pick; uniform vec2 net;
uniform sampler2D words;
${HEAT}
float glass(float y) { float t = clamp((y - ${f(GLASS.lo)}) / ${f(GLASS.hi - GLASS.lo)}, 0.0, 1.0); return mix(${f(GLASS.wide)}, ${f(GLASS.slim)}, t * t * (3.0 - 2.0 * t)); }
float edge(float d) { return clamp(0.5 - d * px, 0.0, 1.0); }  // d in lamp units, inside is negative
vec4 over(vec4 a, vec4 b) { return a + b * (1.0 - a.a); }
vec3 grey(vec3 c, float k) { return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, k); }

vec4 bottle(vec2 q) {
  float w = glass(q.y), x = q.x / w, t = (q.y - ${f(GLASS.lo)}) / ${f(GLASS.hi - GLASS.lo)};
  // the liquid, lit by the bulb below it: brighter and warmer the busier the machine
  vec3 deep = mix(vec3(0.03, 0.02, 0.05), vec3(0.10, 0.035, 0.25), on), bulb = mix(vec3(0.30, 0.07, 0.62), vec3(1.0, 0.36, 0.10), load);
  float shine = exp(-t * (2.6 - 0.8 * load)) * (0.75 + 0.45 * load) * (1.0 - 0.35 * x * x);
  vec3 c = deep + bulb * shine;
  float field = 0.0, warm = 0.0, own = 1e-7, best = 0.0, next = 0.0, spark = 0.0, jewel = 0.0, ring = 0.0; vec2 g = vec2(0.0);
  for (int i = 0; i < n; i++) {
    vec4 b = blob[i];
    vec2 d = (q - b.xy) / b.zw;
    float s = dot(d, d);
    if (wax[i].y == 1.0) {                                   // not running as it should: only its skin
      float r = (sqrt(s) - 0.86) * min(b.z, b.w);
      ring = max(ring, edge(abs(r) - 0.022));
    } else if (s < 1.9) {
      float k = 1.0 - s / 1.9; k *= k;
      field += k; g -= k * d;
      if (k > best) { next = best; best = k; } else next = max(next, k);
      k *= k; k *= k; warm += k * wax[i].x; own += k;            // each keeps its own colour up to where they touch
      if (wax[i].y == 2.0) { vec2 e = q - b.xy - vec2(0.0, b.w * 0.52); spark = max(spark, edge(length(e) - 0.085)); jewel = max(jewel, edge(length(e) - 0.112)); }
    }
    if (wax[i].z == pick) ring = max(ring, edge(abs((sqrt(s) - 1.12) * min(b.z, b.w)) - 0.018));
  }
  float top = ${f(GLASS.lo)} + pool + on * 0.018 * sin(q.x * 7.0 + time * 0.7);
  float lie = clamp((top + 0.10 - q.y) / 0.20, 0.0, 1.0) * step(0.001, pool); lie *= lie * 0.9;
  field += lie; g += vec2(0.0, lie * 0.8); lie *= lie; warm += lie * 0.04; own += lie;
  float T = 0.2244, slope = max(fwidth(field), 0.001), wx = clamp((field - T) / slope + 0.5, 0.0, 1.0);
  float h = warm / own, round_ = clamp((field - T) / 0.6, 0.0, 1.0);
  vec2 nrm = normalize(-g + 1e-5) * (1.0 - round_);
  vec3 m = heat(h);
  m *= 0.80 + 0.34 * h + 0.42 * nrm.y * -1.0 * (0.6 + shine) + 0.18 * round_;
  m += pow(max(0.0, dot(normalize(vec3(nrm, 0.55)), normalize(vec3(-0.45, 0.62, 0.62)))), 18.0) * 0.5;
  m *= 1.0 - 0.5 * smoothstep(0.6, 1.0, next / max(best, 0.001));   // a seam where two pods touch
  m = mix(mix(m, vec3(0.03, 0.12, 0.10), jewel), vec3(0.50, 1.0, 0.84), spark);
  c = mix(c, m, wx);
  c = mix(c, vec3(1.0, 0.95, 0.88), ring);
  // switched off: cold wax, no colour, no light
  c = mix(grey(c, 0.12) * vec3(0.62, 0.68, 0.78) * mix(0.7, 1.35, wx) + mix(0.02, 0.10, wx), c, on);
  // the glass: dark at its sides, a window's light down one of them, which slides as you walk round
  c *= 1.0 - 0.55 * pow(abs(x), 5.0);
  float s1 = x + 0.62 - 0.25 * sin(yaw), s2 = x - 0.74 - 0.12 * sin(yaw);
  c += (0.30 * exp(-s1 * s1 * 160.0) + 0.12 * exp(-s2 * s2 * 260.0)) * smoothstep(0.0, 0.12, t) * smoothstep(1.0, 0.86, t);
  return vec4(c, 1.0);
}

vec4 metal(vec2 q, float w, float t) {
  float x = q.x / w, turn = x - 0.22 * sin(yaw);
  vec3 c = mix(vec3(0.80, 0.42, 0.24), vec3(0.36, 0.13, 0.10), smoothstep(-0.2, 1.0, abs(turn + 0.28)));
  c += vec3(1.0, 0.82, 0.62) * 0.7 * exp(-pow((turn + 0.42) * 5.0, 2.0)) + 0.18 * exp(-pow((turn - 0.66) * 9.0, 2.0));
  c = mix(grey(c, 0.25) * 0.55, c, on) * (0.86 + 0.14 * t);
  return vec4(c, 1.0);
}

void main() {
  vec4 c = vec4(0.0);
  vec2 q = p;
  float w = glass(q.y);
  // the foot: copper, with a dark enamel front that holds the words
  float ft = clamp((q.y - ${f(BASE.lo)}) / ${f(BASE.hi - BASE.lo)}, 0.0, 1.0), fw = mix(${f(BASE.wide)}, ${f(BASE.slim)}, smoothstep(0.0, 1.0, ft));
  float inFoot = min(edge(abs(q.x) - fw), min(edge(${f(BASE.lo)} - q.y), edge(q.y - ${f(BASE.hi)})));
  if (inFoot > 0.0) {
    vec4 m = metal(q, fw, ft);
    float e = max(abs(q.x) - fw + 0.045, max(${f(BASE.lo + 0.07)} - q.y, q.y - ${f(BASE.hi - 0.055)}));
    m = mix(m, vec4(mix(vec3(0.055, 0.035, 0.085), vec3(0.10, 0.06, 0.14), ft) + 0.05 * exp(-pow((q.x / fw + 0.55) * 3.0, 2.0)), 1.0), edge(e));
    vec2 uv = vec2(q.x / ${f(PLATE.x)} * 0.5 + 0.5, (${f(PLATE.hi)} - q.y) / ${f(PLATE.hi - PLATE.lo)});
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) m = over(texture(words, uv), m);
    c = over(m * inFoot, c);
  }
  float inGlass = min(edge(abs(q.x) - w), min(edge(${f(GLASS.lo)} - q.y), edge(q.y - ${f(GLASS.hi)})));
  if (inGlass > 0.0) c = over(bottle(q) * inGlass, c);
  // the cap; a machine with a GPU has a lamp in it: lit when the GPU is taken, dark when it is free
  float ct = (q.y - ${f(GLASS.hi)}) / ${f(CAP.hi - GLASS.hi)}, cw = ${f(GLASS.slim + 0.03)} * sqrt(max(0.0, 1.0 - 0.62 * ct * ct)), inCap = min(edge(abs(q.x) - cw), min(edge(-ct * 0.47), edge((ct - 1.0) * 0.47)));
  if (inCap > 0.0) c = over(metal(q, cw, ct) * inCap, c);
  if (gpu > 0.0) {
    float d = length(q - vec2(0.0, ${f((GLASS.hi + CAP.hi) / 2 + 0.01)}));
    vec3 g = gpu > 1.5 ? mix(vec3(0.35, 1.0, 0.78), vec3(0.94, 1.0, 0.98), exp(-d * 14.0)) : vec3(0.05, 0.10, 0.10);
    c = over(vec4(mix(grey(g, 0.1) * 0.4, g, on), 1.0) * edge(d - 0.135), over(vec4(0.09, 0.05, 0.05, 1.0) * edge(d - 0.165), c));
    if (gpu > 1.5) c.rgb += vec3(0.20, 0.95, 0.70) * on * 0.55 * exp(-d * 6.0) * (1.0 - edge(d - 0.135));
  }
  // the cord, which is its network cable: light runs in along it and out
  float cx = clamp((q.x - fw) / 0.86, 0.0, 1.0), cy = -0.60 - 0.30 * cx * cx * (3.0 - 2.0 * cx), end = 1.62;
  if (q.x > fw - 0.02 && q.x < end) {
    float d = abs(q.y - cy) / sqrt(1.0 + pow(0.9 * cx * (1.0 - cx) * 2.3, 2.0)), fade = smoothstep(1.62, 1.25, q.x);
    vec3 k = vec3(0.10, 0.07, 0.13) + 0.10 * exp(-pow((q.y - cy - 0.012) * 60.0, 2.0));
    c = over(vec4(k, 1.0) * edge(d - 0.034) * fade * (1.0 - c.a), c);
    vec2 s = vec2(fract(q.x * 2.6 + time * (0.35 + 1.3 * net.x)), fract(q.x * 2.6 - time * (0.35 + 1.3 * net.y) + 0.5)) - 0.5;
    vec2 a = exp(-s * s * 90.0) * step(0.001, net) * (0.45 + 0.75 * net);
    c.rgb += on * fade * (a.x * vec3(0.35, 0.95, 1.0) + a.y * vec3(1.0, 0.72, 0.30)) * exp(-d * d * 900.0);
  }
  // its glow in the room
  float dy = clamp(q.y, ${f(GLASS.lo)}, ${f(GLASS.hi)}), out_ = length(vec2(max(0.0, abs(q.x) - glass(dy)), q.y - dy));
  c.rgb += (1.0 - c.a) * on * mix(vec3(0.42, 0.10, 0.80), vec3(1.0, 0.36, 0.14), load) * (0.30 + 0.35 * load) * exp(-out_ * 3.2) * smoothstep(1.6, 0.9, abs(q.x)) * smoothstep(${f(CAP.hi + 0.35)}, ${f(CAP.hi - 0.25)}, q.y);
  o = c * alpha;
}`;

const NAME = 'in vec2 p; out vec4 o; uniform sampler2D words; uniform float alpha; void main() { o = texture(words, vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5)) * alpha; }';

export function createLamps(gl) {
  const room = program(gl, COVER, ROOM), lamp = program(gl, VS, FS), name = program(gl, VS, NAME), blob = new Float32Array(BLOBS * 4), wax = new Float32Array(BLOBS * 4), none = texture(gl);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  const planes = new Float32Array(9 * MOST), lights = new Float32Array(4 * MOST);

  return {
    /** The picture under everything. `fit` is { scale, x, y }: picture pixels to view pixels. */
    picture(pic, size, view, fit, down, lit) {
      gl.disable(gl.BLEND);
      gl.useProgram(room.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pic);
      gl.uniform1i(room.at.pic, 0);
      gl.uniform2f(room.at.size, ...size);
      gl.uniform2f(room.at.view, ...view);
      gl.uniform2f(room.at.off, fit.x, fit.y);
      gl.uniform1f(room.at.scale, fit.scale);
      gl.uniform1f(room.at.down, down);
      const n = Math.min(MOST, lit.length);
      // columns first, and with its sign so that in front of the lens is positive
      lit.slice(0, n).forEach(({ plane: m, color, power }, i) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) planes[i * 9 + c * 3 + r] = m[r * 3 + c]; lights.set([...color, power], i * 4); });
      gl.uniform1i(room.at.n, n);
      gl.uniformMatrix3fv(room.at.plane, false, planes);
      gl.uniform4fv(room.at.light, lights);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    /**
     * One lamp. `at` its code's middle in view pixels, `up` its up there, `size` a code width in pixels. `look` is
     * { blobs, pool, on, load, gpu, net, words, yaw, alpha, pick, time }.
     */
    draw(view, { at, up, size }, look, px = size) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(lamp.p);
      const u = lamp.at, n = Math.min(BLOBS, look.blobs.length);
      look.blobs.slice(0, n).forEach((b, i) => { blob.set([b.x, b.y, b.w, b.h], i * 4); wax.set([b.heat, b.kind, i + 1, 0], i * 4); });
      gl.uniform2f(u.view, ...view);
      gl.uniform2f(u.at, ...at);
      gl.uniform4f(u.axes, -up[1] * size, up[0] * size, up[0] * size, up[1] * size);
      gl.uniform4f(u.box, -1.65, BASE.lo - 0.2, 1.65, CAP.hi + 0.35);
      gl.uniform4fv(u.blob, blob);
      gl.uniform4fv(u.wax, wax);
      gl.uniform1i(u.n, n);
      gl.uniform1f(u.px, px);
      for (const k of ['time', 'on', 'load', 'pool', 'yaw', 'alpha', 'gpu']) gl.uniform1f(u[k], look[k] || 0);
      gl.uniform1f(u.pick, 1 + look.blobs.findIndex((b) => b.key === look.pick));
      gl.uniform2f(u.net, ...look.net);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, look.words || none);
      gl.uniform1i(u.words, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    /** A name, as { tex, ratio } from words.js, `high` pixels high, on a lamp already drawn. */
    name(view, at, up, high, { tex, ratio }, alpha) {
      const u = name.at, h = high / 2, w = h * ratio;
      gl.enable(gl.BLEND);
      gl.useProgram(name.p);
      gl.uniform2f(u.view, ...view);
      gl.uniform2f(u.at, ...at);
      gl.uniform4f(u.axes, -up[1] * w, up[0] * w, up[0] * h, up[1] * h);
      gl.uniform4f(u.box, -1, -1, 1, 1);
      gl.uniform1f(u.alpha, alpha);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(u.words, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
  };
}
