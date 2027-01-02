// Draws the sheet that figure.js folds: paper, light, the table it stands on and the wall behind.
//
// The sheet lives in textures, `across` points by RINGS, and the graphics chip folds it there. Light is worked out on
// the paper too, point by point of the sheet and not of the screen: it can't shimmer, it costs the same on any screen,
// and it can be spread over frames, since a point keeps its place when the paper moves.
//
//   fold     where each point is and which way it faces
//   deep     depth, seen from the key light, from the one behind, and from a few of 32 directions each frame
//   seen     for each point, which of those directions reach it: how light sinks into a fold
//   again    what the paper throws back at itself, from the light of the frame before: how it reddens there
//   light    all of that together, for both sides, with soft shadows
//   along    the same, smoothed along each pleat
//   room     the table and the wall, coarse, for there's nothing sharp in them
//   sheet    the picture of the paper, as fine as the chip can keep up with
//   print    everything onto the page, with a grain that keeps the dark from banding

export const PLEATS = 52, RINGS = 160, FIELD = 16, SLIPS = 24, ROWS = 9, STALK = 12;
const WAYS = 32, OPEN = 24;                        // directions light comes from; the first OPEN are the whole sphere
const FADE = 1;                                    // seconds from one light to the other
const TAU = Math.PI * 2;
export const EYE = [0, 2.1, 9], AIM = 0.6;         // the camera looks at a point this high above the table

// ---------------------------------------------------------------- what the shaders share

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
#define PI 3.14159265
#define MATT .82
#define SIDES ${PLEATS * 2}.
#define EDGE ${11 / PLEATS / 2}
float ease(float a, float b, float x) { x = clamp((x - a) / (b - a), 0., 1.); return x * x * (3. - 2. * x); }
float hash(float n) { return fract(sin(n * 127.1 + 311.7) * 43758.5453); }
// The sheet's points stand closer together where it's creased, for that's where it bends and where light and shadow meet.
float spread(float x) { x *= SIDES; return (x - .62 * sin(2. * PI * x) / (2. * PI)) / SIDES; }
// Light falls off into a fold along a curve, and a straight line between the few points of the lean light would make it
// brighter than it is. So its root is what's kept there, and it's squared once it has been read.
uniform float bent; vec4 unbent(vec4 x) { return mix(x, x * x, bent); }
float hash2(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;
const FULL = `${HEAD} void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }`;

// A small lamp and the depth map drawn from it. Its shadow is as soft as the lamp is wide and the paper that throws it
// is far away: look for that paper first, then blur by it.
const LAMP = `
struct Lamp { mat4 view; vec3 from; vec4 aim; vec3 color; vec4 lens; };      // aim: and how wide it shines; lens: zoom, near, far, radius
float cone(Lamp l, vec3 p) { vec3 d = p - l.from; float z = dot(d, d); float c = dot(d, l.aim.xyz) / sqrt(z); return .97 * pow(ease(l.aim.w, 1., c), 11.6) / z; }   // soft at the edge, for the lamp is wide
vec2 disc(int i, float n, float spin) { float a = float(i) * 2.39996 + spin; return sqrt((float(i) + .5) / n) * vec2(cos(a), sin(a)); }
uniform ivec2 taps;                                // to find it, and to blur by it
float lit(sampler2D deep, sampler2DShadow cut, Lamp l, vec3 p, float spin, float lift, float reach) {
  vec4 h = l.view * vec4(p, 1.); vec3 m = h.xyz / h.w * .5 + .5; float z = h.w, near = l.lens.y, far = l.lens.z;
  if (abs(m.x - .5) > .9 || abs(m.y - .5) > .9) return 1.;                  // its shadow is wider than the sheet
  float front = max(near, z - reach), size = l.lens.w * l.lens.x * .5, wide = size * (z - front) / (z * front), sum = 0., n = 0.;
  for (int i = 0; i < taps.x; i++) {
    float d = textureLod(deep, m.xy + disc(i, float(taps.x), spin) * wide, 0.).r, b = near * far / (far - d * (far - near));
    if (d < 1. && b < z - lift) { float k = 1. / (.2 + z - b); sum += b * k; n += k; }
  }
  if (n == 0.) return 1.;
  float b = sum / n, blur = max(size * (z - b) / (z * b), 1.3 / float(textureSize(deep, 0).x)), q = z - lift * .7 - blur * z / l.lens.x * .8;
  float c = min(.99999, far * (q - near) / (q * (far - near))), light = 0.;
  for (int i = 0; i < taps.y; i++) light += textureLod(cut, vec3(m.xy + disc(i, float(taps.y), spin) * blur, c), 0.);
  return light / float(taps.y);
}`;

// Scene light to screen colours: AgX with some contrast, which lets red go bright without going pink. Fitted.
const FILM = `
vec3 film(vec3 x) {
  x = log2(max(mat3(.080792, .016396, .024913, .047735, .14643, .06167, .038983, .01334, .089806) * x, 1e-6));
  x = 1.67653 / pow(1. + exp((-3.92271 - x) * 1.10422), vec3(.42085));
  x = max(mat3(1.0246, -.16612, -.66456, .30865, .7508, -.09072, -.78093, -.047956, 1.3142) * x - vec3(.03888, .02568, .0303), 1e-6);
  x = min(x * x / (x + vec3(.00235, .01743, .03152)), 1.); x.b = max(0., x.b - .06 * ease(.52, .74, (x.r - x.g) / (x.r + 1e-4)) * ease(.88, .78, x.r));      // red stays free of blue, until it's very bright
  return x;
}`;

// ---------------------------------------------------------------- the sheet

// One ring of the sheet, from figure.js, and the point at `q` (0 to 1, seam to seam) on it.
const SHEET = `
uniform sampler2D rings, field; uniform vec4 stalk[${STALK}];
struct Ring { vec3 u, v, bend; float r, roll, wrung, depth, flow, slant, wrap, ruffle, petal, soft, apart, s; vec2 skew; };
Ring ring(int j) {
  j = clamp(j, 0, ${RINGS - 1});
  vec4 a = texelFetch(rings, ivec2(j, 0), 0), b = texelFetch(rings, ivec2(j, 1), 0), c = texelFetch(rings, ivec2(j, 2), 0), d = texelFetch(rings, ivec2(j, 3), 0), e = texelFetch(rings, ivec2(j, 4), 0), f = texelFetch(rings, ivec2(j, 5), 0);
  return Ring(b.xyz, c.xyz, f.xyz, a.w, b.w, c.w, d.x, d.y, d.z, d.w, e.x, e.y, e.z, e.w, float(j) / ${RINGS - 1}., texelFetch(rings, ivec2(j, 6), 0).xy);
}
// The field of pushes and pulls between the pleats, read smoothly.
vec4 pushed(vec2 at) {
  vec2 size = vec2(${PLEATS + 1}, ${FIELD}), p = at * (size - 1.), i = floor(p), f = p - i, g = f * f, h = g * f;
  vec2 a = (1. - 3. * f + 3. * g - h) / 6., b = (4. - 6. * g + 3. * h) / 6., c = (1. + 3. * f + 3. * g - 3. * h) / 6., d = h / 6., lo = a + b, hi = c + d;
  vec2 x = (i - .5 + b / lo) / size, y = (i + 1.5 + d / hi) / size;
  return (textureLod(field, x, 0.) * lo.x + textureLod(field, vec2(y.x, x.y), 0.) * hi.x) * lo.y + (textureLod(field, vec2(x.x, y.y), 0.) * lo.x + textureLod(field, y, 0.) * hi.x) * hi.y;
}
float wave(float ph, float soft) { float w = sin(PI * (ph + .5)); return mix(.55 * asin(w * .985) / 1.39738 + .45 * w, w, soft); }
vec3 point(Ring k, float q) {
  float ph = q * ${PLEATS * 2}., s = k.s, fold = ph * .5, i = floor(fold), f = fold - i;
  vec4 push = pushed(vec2(q, s));
  // Folded by hand: no two pleats are quite as deep.
  float deep = 1. + .13 * (mix(hash(i), hash(i + 1.), ease(0., 1., f)) * 2. - 1.), shift = sin(q * 23. + s * 5.) * sin(q * 9. - s * 7. + 2.);
  float corner = max(0., 1. - q / .085) * max(0., 1. - q / .085) + max(0., 1. - (1. - q) / .085) * max(0., 1. - (1. - q) / .085);
  float ruffle = k.ruffle * (.5 * sin(3. * ${TAU} * q + 6.0 + 1.3 * s) + .34 * sin(5. * ${TAU} * q + .3 + 1.3 * s) + .18 * sin(8. * ${TAU} * q + 4.4 + 1.3 * s)) + push.y;
  float angle = k.roll * (q - .5) + k.wrung + .012 * shift * (1. - .5 * s) + push.x + sign(q - .5) * corner * .17 * ease(.3, .7, s);
  float along = sqrt(1. - k.flow * k.flow), extra = k.slant * cos((q - .5) * ${TAU}) - k.petal * corner;
  // A pleat that is pulled open gets shallow, and one that is squeezed gets deep.
  float depth = k.depth * deep * (1. + .10 * shift) * clamp(1. - push.z, .15, 1.6) * (1. - .7 * corner * ease(.4, .8, s));
  vec3 dir = k.u * sin(angle) - k.v * cos(angle);
  // Which way is out just here, once the sheet flares and bends. Pleats stand up straight across, so that the rim is cut
  // like a star, but where they run slantwise they stand up from the paper, or they'd fold over each other.
  vec2 way = normalize(vec2(along * (1. - dot(dir, k.bend) * k.r), -k.flow));
  vec2 stand = normalize(mix(vec2(1., 0.), way, ease(.0, 1.3, abs(k.r * (k.skew.x * (q - .5) + k.skew.y))) + 1e-5)) * wave(ph, k.soft) * depth;
  float rr = k.r * (1. + k.wrap * (q - .5)) + stand.x + extra * k.flow + ruffle * along * .9, tt = extra * along - ruffle * k.flow * .6 + stand.y;
  // Where the sheet goes round more than once, its layers keep clear of each other.
  float gap = k.apart - k.wrap * k.r * way.x; gap = (.5 * (gap + sqrt(gap * gap + 1e-4)) * (q - .5) + sign(q - .5) * corner * .08 * ease(.5, .85, s)) * min(1., k.apart * 40.); rr += gap * way.x; tt += gap * way.y;
  vec3 p = dir * rr + cross(k.v, k.u) * tt;
  return p;
}
// Paper that hangs down beside its own stalk goes around it, not through.
vec3 clear(vec3 p, float s) {
  float h = p.y * ${(STALK - 1) / 0.9}, w = ease(.46, .62, s) * (1. - ease(${STALK - 2}., ${STALK - 1}., h)); if (w <= 0. || h >= ${STALK - 1}.) return p;
  vec4 a = mix(stalk[int(h)], stalk[int(h) + 1], fract(h)); vec2 d = p.xz - a.xy; float l = length(d) + 1e-5, r = a.z + .035;
  p.xz = a.xy + d / l * mix(l, r + .035 * log(1. + exp(min((l - r) / .035, 60.))), w); return p;
}`;

const FOLD = `${HEAD}${SHEET}
uniform float across;
layout(location = 0) out vec4 at; layout(location = 1) out vec4 facing;
float value(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.), f.x), f.y); }
void main() {
  int j = int(gl_FragCoord.y); float q = spread(floor(gl_FragCoord.x) / across), h = .15 / across;
  Ring k = ring(j), lo = ring(j - 1), hi = ring(j + 1);
  vec3 c = texelFetch(rings, ivec2(j, 0), 0).xyz, p = point(k, q), below = texelFetch(rings, ivec2(max(j - 1, 0), 0), 0).xyz, above = texelFetch(rings, ivec2(min(j + 1, ${RINGS - 1}), 0), 0).xyz;
  p = clear(c + p, k.s) - c;
  vec3 up = clear(above + point(hi, q), hi.s) - clear(below + point(lo, q), lo.s), round = clear(c + point(k, q + h), k.s) - clear(c + point(k, q - h), k.s);
  // The table is solid, and paper that is pressed on it gives way softly.
  float y = c.y + p.y; p.y = (y > .02 ? y : .003 + .017 * exp((y - .02) / .017)) - c.y;
  vec2 cell = vec2(q * 11., k.s * 2.58);
  at = vec4(p, value(cell * 1.7) * .5 + value(cell * 3.9 + 7.) * .3 + value(cell * 8.3 + 3.) * .2);
  facing = vec4(normalize(cross(up, round) + vec3(0., 1e-9, 0.)), wave(q * ${PLEATS * 2}., k.soft));
}`;

// A corner of the sheet is a number, across first and then up, and its place is looked up.
const CORNER = `
uniform sampler2D rings, at, facing; uniform int points;
vec3 place(ivec2 k) { return texelFetch(rings, ivec2(k.y, 0), 0).xyz + texelFetch(at, k, 0).xyz; }
`;
// The slips of paper its words are written on: SLIPS times a grid of 9 by 13, bent and curled in the air.
const SLIP = `
uniform vec4 slips[${SLIPS * 4}];
vec3 slip(int n, vec2 g, out vec3 normal) {        // g: -1 to 1 across and along
  g *= 1. - .05 * pow(abs(g.x * g.y), 6.); g += .012 * vec2(sin(g.y * 11. + float(n)), sin(g.x * 9. + float(n) * 2.));
  vec4 a = slips[n * 4], l = slips[n * 4 + 1], w = slips[n * 4 + 2], b = slips[n * 4 + 3]; vec3 k = cross(l.xyz, w.xyz);
  float x = g.x * .56 * (1. + .015 * sin(g.y * 9. + b.z)), ridge = sqrt(g.x * g.x + .035), tip = g.x * g.y * g.y * g.y;
  float h = ridge * b.x + b.y * g.y * g.y * (1. + .45 * g.y) + b.w * g.x * g.y + .10 * tip, hx = g.x / ridge * b.x + b.w * g.y + .10 * g.y * g.y * g.y, hy = b.y * (2. * g.y + 1.35 * g.y * g.y) + b.w * g.x + .3 * g.x * g.y * g.y;
  normal = normalize(k - w.xyz * hx / .56 - l.xyz * hy);
  return a.xyz + a.w * (w.xyz * x + l.xyz * g.y * (1. - .30 * b.y * b.y) + k * h);
}`;
const GRID = `vec2 cell(int id) { return vec2(id % 9, id / 9) / vec2(4., 6.) - 1.; }`;

const DEEP = `${HEAD}${CORNER} uniform mat4 view; void main() { gl_Position = view * vec4(place(ivec2(gl_VertexID % points, gl_VertexID / points)), 1.); }`;
const DEEPSLIP = `${HEAD}${SLIP}${GRID} uniform mat4 view; void main() { vec3 n; gl_Position = view * vec4(slip(gl_InstanceID, cell(gl_VertexID), n), 1.); }`;
const NOTHING = `${HEAD} void main() {}`;

// ---------------------------------------------------------------- light on the paper

// Does this direction reach the point? On whichever side of the paper faces it.
const SEEN = `${HEAD}${CORNER}
uniform vec2 every; uniform int first; uniform mat4 view; uniform vec3 way; uniform sampler2DShadow cut; out vec4 o;
void main() {
  ivec2 k = ivec2((gl_FragCoord.xy - vec2(0, first)) * every); k = min(k, ivec2(points - 1, ${RINGS - 1}));
  vec3 n = texelFetch(facing, k, 0).xyz, p = place(k) + n * (dot(n, way) < 0. ? -.007 : .007) + way * .010;
  vec3 m = (view * vec4(p, 1.)).xyz * .5 + .5; float r = 1.2 / float(textureSize(cut, 0).x), see = 0.;
  for (int i = 0; i < 4; i++) see += textureLod(cut, vec3(m.xy + vec2(i & 1, i >> 1) * r * 2. - r, m.z), 0.);
  o = vec4(see * .25);
}`;

// What one side of the paper gives back, averaged over a pleat.
const PAINT = `
vec3 inside(float s, float cloud) {
  float w = s + cloud * .05 - .025;
  vec3 c = mix(vec3(.13, .008, .014), vec3(.33, .018, .018), ease(0., .32, w)); c = mix(c, vec3(.68, .050, .024), ease(.32, .58, w));
  c = mix(c, vec3(.84, .105, .044), ease(.58, .82, w)); return mix(c, vec3(.90, .165, .075), ease(.82, 1., w));
}
vec3 outside(float cloud, float ridge) { return vec3(1.15, 1., .95) * mix(mix(vec3(.80, .68, .52), vec3(.90, .80, .66), cloud * .55), vec3(.97, .91, .81), ease(.6, 1., ridge) * .32); }
const vec3 THROUGH = vec3(.92, .17, .07);
`;
const AGAIN = `${HEAD}${LAMP.replace(/uniform ivec2 taps[^]*/, '')}${CORNER}${PAINT}
uniform sampler2D inner, outer; uniform Lamp key, back; uniform float thin; uniform vec2 size;
layout(location = 0) out vec4 a; layout(location = 1) out vec4 b;
void main() {
  vec2 uv = gl_FragCoord.xy / size; ivec2 k = ivec2(uv * vec2(points, ${RINGS}));
  vec3 n = texelFetch(facing, k, 0).xyz, p = place(k); vec4 in_ = unbent(textureLod(inner, uv, 0.)), out_ = unbent(textureLod(outer, uv, 0.));
  float x = dot(n, normalize(key.from - p)) * in_.a * cone(key, p), y = dot(n, normalize(back.from - p)) * out_.a * cone(back, p);
  vec3 i_ = in_.rgb + max(0., -x) * key.color + max(0., -y) * back.color, o_ = out_.rgb + max(0., x) * key.color + max(0., y) * back.color;
  // The tip of a pleat looks out into the room. Hardly anything of what it's lit by goes into the fold beside it.
  float high = texelFetch(facing, k, 0).w * .5 + .5, deep = texelFetch(rings, ivec2(k.y, 3), 0).x * 2. / EDGE;
  a = vec4((1. - thin) * MATT * inside(uv.y, .5) * i_ + thin * THROUGH * o_, 1.) * (1. - TIP * deep * (1. - high) * (1. - high));
  b = vec4((1. - thin) * MATT * vec3(.92, .76, .62) * o_ + thin * THROUGH * i_, 1.) * (1. - TIP * deep * high * high);
  // One bad point must not spread from here over all of it, and stay.
  if (!all(lessThan(a + b, vec4(40.)))) a = b = vec4(0., 0., 0., 1.);
}`;

const LIGHT = `${HEAD}${LAMP}${CORNER}${PAINT}
uniform Lamp key, back; uniform sampler2D seen, innerAgain, outerAgain, keyDeep, backDeep; uniform sampler2DShadow keyCut, backCut;
uniform vec2 size, coarse; uniform vec3 ways[${WAYS}], sky[${WAYS}], bulbs[7], ember[7], coal, coalColor;
layout(location = 0) out vec4 inner; layout(location = 1) out vec4 outer;
// What comes from all around the ring, and most of it from across
vec3 round_(sampler2D again, vec2 uv) { vec3 c = vec3(0.); for (int i = 1; i < 8; i++) c += textureLod(again, vec2(fract(uv.x + float(i) * .125), uv.y), 3.5).rgb * (i > 1 && i < 7 ? 1. : .6); return c / 5.6; }
void main() {
  vec2 uv = gl_FragCoord.xy / size; ivec2 k = min(ivec2(floor(gl_FragCoord.xy) * (vec2(points, ${RINGS}) - 1.) / (size - 1.) + .5), ivec2(points - 1, ${RINGS - 1}));
  vec3 n = texelFetch(facing, k, 0).xyz, p = place(k), i_ = vec3(0.), o_ = vec3(0.);
  // The room's light, from the directions that reach this point. What doesn't is paper, and that is lit too.
  vec2 at = clamp(uv * coarse, vec2(.5), coarse - .5) / vec2(textureSize(seen, 0)), all = vec2(1e-4), shut = vec2(0.);
  for (int q = 0; q < ${WAYS / 4}; q++) {
    vec4 see = textureLod(seen, at + vec2(0., float(q) * coarse.y / float(textureSize(seen, 0).y)), 0.);
    for (int h = 0; h < 4; h++) {
      int w = q * 4 + h; float d = dot(n, ways[w]);
      if (d > 0.) { o_ += sky[w] * d * see[h]; if (w < ${OPEN}) { all.y += d; shut.y += d * (1. - see[h]); } }
      else { i_ -= sky[w] * d * see[h]; if (w < ${OPEN}) { all.x -= d; shut.x -= d * (1. - see[h]); } }
    }
  }
  shut /= all;
  // Most of what a fold is lit by comes off its other flank, from as deep in it, so it darkens and reddens inwards.
  float ph = (floor(gl_FragCoord.x) / (size.x - 1.)) * SIDES, deep = texelFetch(rings, ivec2(k.y, 3), 0).x * 2. / EDGE, near = .15 + .5 * deep;
  vec2 a_ = vec2((4. * floor(ph * .5 + .5) - ph) / SIDES, uv.y), b_ = vec2((4. * floor(ph * .5) + 2. - ph) / SIDES, uv.y);
  float roomy = ease(.13, .33, texelFetch(rings, ivec2(k.y, 0), 0).w);
  // This goes round and round, frame after frame. So neither factor may be much over 1, or the light would grow for ever.
  i_ += mix(1., 1.2, roomy) * shut.x * mix(round_(innerAgain, uv), textureLod(innerAgain, a_, 0.).rgb, near);
  o_ += shut.y * mix(textureLod(outerAgain, uv, 2.).rgb, textureLod(outerAgain, b_, 0.).rgb, .3 + .6 * deep) * 1.15;
  // Deep between two pleats that nearly touch, hardly any of it is left.
  float high = texelFetch(facing, k, 0).w * .5 + .5, tight_ = deep * deep * deep; o_ *= 1. - tight_ * .85 * (1. - high) * (1. - high * .5); i_ *= 1. - tight_ * .4 * high * high;
  // The ember: a row of small lamps along the middle of the sheet, which only its lining sees. figure.js says how much of
  // each gets this far, past the narrowest place on the way.
  vec4 passA = texelFetch(rings, ivec2(k.y, 7), 0), passB = texelFetch(rings, ivec2(k.y, 8), 0); float inside_ = GLOW * (1. - .5 * deep * high);
  for (int q = 0; q < 7; q++) { vec3 d = bulbs[q] - p; float z = dot(d, d) + .004; i_ += ember[q] * (q < 4 ? passA[q] : passB[q - 4]) * inside_ * max(0., -dot(n, d) / sqrt(z) * .5 + .05) / z; }
  // Lying over its own foot, it lights that too.
  if (uv.y < .22) { vec3 d = coal - p; float z = dot(d, d) + .05; o_ += coalColor * max(0., dot(n, d) / sqrt(z)) / z * ease(.22, .12, uv.y) * high * high * .42; }
  vec3 a = key.from - p, b = back.from - p; float x = dot(n, normalize(a)), y = dot(n, normalize(b));
  inner = vec4(i_, lit(keyDeep, keyCut, key, p + n * (x < 0. ? -.003 : .003), 0., .0035, REACH));
  outer = vec4(o_, lit(backDeep, backCut, back, p + n * (y < 0. ? -.005 : .005), 0., .006, REACH));
}`;

// Between tight pleats the few looks at a depth map don't agree from ring to ring. Along a pleat light changes slowly, so
// that is the way to smooth it, and never across. Where the pleats are open hardly at all, or it would smear the shadows.
// After a change from one light to the other, `keep` of what the other one left is still in it.
const ALONG = `${HEAD} uniform sampler2D rings, inner, outer, wasInner, wasOuter; uniform float keep, wasBent; uniform vec2 was; layout(location = 0) out vec4 a; layout(location = 1) out vec4 b;
void main() {
  ivec2 k = ivec2(gl_FragCoord.xy); int top = textureSize(inner, 0).y - 1; float all = 0., deep = texelFetch(rings, ivec2(k.y * ${RINGS} / (top + 1), 3), 0).x * 2. / EDGE, far = mix(.6, SMOOTH, ease(.80, .97, deep)); a = b = vec4(0.);
  for (int i = -6; i <= 6; i++) { ivec2 at = ivec2(k.x, clamp(k.y + i, 0, top)); float w = exp(-float(i * i) / (far * far)); all += w; a += texelFetch(inner, at, 0) * w; b += texelFetch(outer, at, 0) * w; }
  a /= all; b /= all;
  if (keep > 0.) { vec2 at = (vec2(k) / vec2(textureSize(inner, 0) - 1) * (was - 1.) + .5) / was; vec4 x = texture(wasInner, at), y = texture(wasOuter, at); a = mix(a, mix(x, x * x, wasBent), keep); b = mix(b, mix(y, y * y, wasBent), keep); }
  if (bent > 0.) { a = sqrt(max(a, 0.)); b = sqrt(max(b, 0.)); }
}`;

// ---------------------------------------------------------------- the paper itself, drawn once: fibres

const FIBRES = `${HEAD} uniform float size; out vec4 o;
float value(vec2 p, vec2 round) { vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f); vec2 a = mod(i, round), b = mod(i + 1., round); return mix(mix(hash2(a), hash2(vec2(b.x, a.y)), f.x), mix(hash2(vec2(a.x, b.y)), hash2(b), f.x), f.y); }
float cloth(vec2 p, vec2 round, int n) { float v = 0., a = .5, t = 0.; for (int i = 0; i < n; i++) { v += a * value(p + float(i) * 17., round); t += a; a *= .64; p *= 2.; round *= 2.; } return v / t; }
float band(float x) { return clamp((x - .34) / .32, 0., 1.); }
vec3 weave(vec2 u) {                               // repeats at 1 in both ways
  vec2 bent = u + .012 * (vec2(cloth(u * 6., vec2(6), 3), cloth(u * 6. + 40., vec2(6), 3)) - .5);
  float a = band(cloth(vec2(bent.x * 96. + bent.y * 4., bent.y * 11.), vec2(96, 11), 4)), b = band(cloth(vec2(bent.x * 14., bent.y * 72. - bent.x * 3.), vec2(14, 72), 4));
  float h = 0.; for (int i = 0; i < 3; i++) { vec2 w = u + .10 * (vec2(cloth(u * 4. + float(i) * 9., vec2(4), 2), cloth(u * 4. + 60. + float(i) * 9., vec2(4), 2)) - .5); h = max(h, 1. - min(1., abs(cloth(w * vec2(9 + i * 4, 21 - i * 4) + float(i) * 31., vec2(9 + i * 4, 21 - i * 4), 2) - .5) * 46.)); }
  return vec3(a, h * h * (3. - 2. * h), a * .45 + b * .35 + h * .15);
}
void main() {
  vec2 u = gl_FragCoord.xy / size; vec3 c = weave(u); float e = 1. / size;
  o = vec4(c.xy, clamp(.5 + (weave(u + vec2(e, 0)).z - weave(u - vec2(e, 0)).z) / e * .5 * .0045, 0., 1.), clamp(.5 + (weave(u + vec2(0, e)).z - weave(u - vec2(0, e)).z) / e * .5 * .0045, 0., 1.));
}`;

// ---------------------------------------------------------------- the picture

// Every other corner of the full light's sheet comes out of the middle between its neighbours, where the lean one has none.
const SHEETV = `${HEAD}${CORNER} uniform mat4 cam; uniform float keep; centroid out vec3 p; centroid out vec3 n; centroid out vec4 uv; centroid out float q;
struct Corner { vec3 p, n; vec4 uv; float q; };
Corner corner(ivec2 k) { vec4 f = texelFetch(facing, k, 0); return Corner(place(k), f.xyz, vec4(vec2(k) / vec2(points - 1, ${RINGS - 1}), f.w, texelFetch(at, k, 0).w), spread(float(k.x) / float(points - 1))); }
void main() {
  ivec2 k = ivec2(gl_VertexID % points, gl_VertexID / points); Corner c = corner(k); p = c.p; n = c.n; uv = c.uv; q = c.q;
  if (keep > 0. && (k.x & 1) == 1) { Corner a = corner(k - ivec2(1, 0)), b = corner(k + ivec2(1, 0)); p = mix(p, (a.p + b.p) * .5, keep); n = mix(n, (a.n + b.n) * .5, keep); uv = mix(uv, (a.uv + b.uv) * .5, keep); q = mix(q, (a.q + b.q) * .5, keep); }
  gl_Position = cam * vec4(p, 1.);
}`;
const LOOK = `${HEAD}${LAMP.replace(/uniform ivec2 taps[^]*/, '')}${PAINT}${FILM}
uniform Lamp key, back; uniform sampler2D inner, outer, fibres; uniform vec2 grid; uniform float thin, ev;
vec2 lay(vec2 uv) { return (uv * (grid - 1.) + .5) / grid; }
float shine(vec3 n, vec3 l, vec3 v, float rough) {         // paper has next to none
  vec3 h = normalize(l + v); float a = rough * rough, d = dot(n, h), k = d * d * (a * a - 1.) + 1., f = 1. - max(0., dot(v, h)); f *= f;
  return .7 * a * a / (4. * k * k) * (.030 + .97 * f * f * (1. - max(0., dot(v, h)))) / max(.25, dot(l, h) * dot(l, h) * 2.);
}
out vec4 o;`;
const SHEETF = `${LOOK} centroid in vec3 p; centroid in vec3 n; centroid in vec4 uv; centroid in float q;
void main() {
  bool out_ = gl_FrontFacing; vec2 cell = vec2(q, uv.y) * vec2(11., 2.58); vec4 f = texture(fibres, cell); float brush = texture(fibres, cell.yx * vec2(.45, .9) + .37).x * .55 + texture(fibres, cell.yx * vec2(1.2, 2.3)).x * .45, s = uv.y, ridge = uv.z, cloud = uv.w;
  // Fibres stand a little out of the surface.
  vec3 N = normalize(n), one = normalize(cross(N, vec3(.2, .97, .1))), g = (vec3(f.zw, .5) - .5) * GRAIN; N = normalize(N + (one * g.x + cross(N, one) * g.y) * (out_ ? 1. : -1.));
  vec3 v = normalize(vec3(${EYE}) - p), a = key.from - p, b = back.from - p, la = normalize(a), lb = normalize(b);
  vec4 li = unbent(texture(inner, lay(uv.xy))), lo = unbent(texture(outer, lay(uv.xy)));
  vec3 A = key.color * (cone(key, p) * li.a), B = back.color * (cone(back, p) * lo.a); float x = dot(N, la), y = dot(N, lb), side = out_ ? 1. : -1.;
  vec3 near = (out_ ? lo.rgb : li.rgb) + A * max(0., x * side) + B * max(0., y * side), far = (out_ ? li.rgb : lo.rgb) + A * max(0., -x * side) + B * max(0., -y * side), c;
  if (out_) { c = outside(cloud, ridge); c = mix(c, vec3(.72, .57, .40), .06 + f.x * .18); c = mix(c, vec3(.99, .94, .86), f.y * .07); }
  else {
    c = inside(s, cloud); c = mix(c, vec3(.93, .16, .06), .30 * ease(-.4, -1., ridge)); c = mix(c, vec3(.46, .020, .014), .05 + f.x * .16); c = mix(c, vec3(.97, .30, .14), f.y * .04);
    // The pigment was laid on by hand, and stops just short of the edge.
    float dry = s + (brush - .55) * .05 * ease(.3, .6, cloud) + (cloud - .5) * .012; c = mix(c, vec3(.95, .52, .36), .55 * ease(.950, .990, dry)); c = mix(c, vec3(.95, .80, .62), ease(.984, .996, dry) * .85);
  }
  float t = thin * (.8 + .4 * cloud) ;
  vec3 sum = (c * near * MATT * (1. - t) + mix(THROUGH, vec3(.55, .06, .03), .1 + f.x * .4) * far * t) / PI, m = N * side;
  float rough = mix(.54, .66, f.x), edge = 1. - max(0., dot(m, v)); edge *= edge;
  sum += A * max(0., x * side) * shine(m, la, v, rough) + B * max(0., y * side) * shine(m, lb, v, rough) + near * edge * edge * vec3(.10, .086, .074) / PI;
  o = vec4(film(sum * ev), 1.);
}`;

// The cut edge, a hair of pale paper along the rim and up both sides of the seam, never thinner than a pixel can show.
const EDGEV = `${HEAD}${CORNER} uniform mat4 cam; uniform float view; uniform int line; out vec3 p; out vec4 uv; out vec3 across; out float r;
void main() {
  int i = gl_VertexID >> 1; float side = float(gl_VertexID & 1) * 2. - 1.;
  ivec2 k = line == 0 ? ivec2(i, ${RINGS - 1}) : ivec2(line == 1 ? 0 : points - 1, i), step = line == 0 ? ivec2(1, 0) : ivec2(0, 1);
  p = place(k); vec3 a = place(max(k - step, ivec2(0))), b = place(min(k + step, ivec2(points - 1, ${RINGS - 1}))), eye = normalize(vec3(${EYE}) - p), w = normalize(cross(b - a, eye));
  float s = float(k.y) / ${RINGS - 1}., thick = (line == 0 ? .0042 : .0036 * ease(.55, .72, s)), pixel = (cam * vec4(p, 1.)).w / view;
  float wide = max(thick, .62 * pixel); uv = vec4(vec2(k) / vec2(points - 1, ${RINGS - 1}), side, line == 0 ? 1. : ease(.55, .66, s) * thick / max(thick, wide * .5)); across = w; r = wide;
  gl_Position = cam * vec4(p + w * side * wide + eye * (thick + .002), 1.);
}`;
const EDGEF = `${LOOK} in vec3 p; in vec4 uv; in vec3 across; in float r;
void main() {
  if (uv.w < .02) discard;
  vec3 v = normalize(vec3(${EYE}) - p), N = normalize(across * uv.z + v * sqrt(max(0., 1.05 - uv.z * uv.z))), la = normalize(key.from - p), lb = normalize(back.from - p);
  vec4 li = unbent(texture(inner, lay(uv.xy))), lo = unbent(texture(outer, lay(uv.xy)));
  vec3 A = key.color * (cone(key, p) * li.a), B = back.color * (cone(back, p) * lo.a);
  vec3 sum = (li.rgb * .3 + lo.rgb * .6 + A * (.12 + .88 * max(0., dot(N, la))) + B * (.12 + .88 * max(0., dot(N, lb)))) * vec3(.90, .80, .66) / PI;
  o = vec4(film(sum * ev), 1.) * min(1., uv.w);
}`;

// Every ridge is worn a little paler, and gets a line of its own there: where the pleats are gathered so tightly that a
// ridge is thinner than a point of the screen, the paper alone would break up into dots, and crawl as it moves.
const RIDGEV = `${HEAD}${CORNER} uniform mat4 cam; uniform float view; out vec3 p; out vec4 uv; flat out float side; out vec3 n;
void main() {
  int i = gl_InstanceID + 1, j = gl_VertexID >> 1, per = (points - 1) / ${PLEATS * 2}; ivec2 k = ivec2(i * per, j); side = (i & 1) == 0 ? 1. : -1.;
  p = place(k); vec3 eye = normalize(vec3(${EYE}) - p), a = place(ivec2(k.x, max(j - 1, 0))), b = place(ivec2(k.x, min(j + 1, ${RINGS - 1}))), w = normalize(cross(b - a, eye) + vec3(1e-7));
  n = texelFetch(facing, k, 0).xyz * side; float pixel = (cam * vec4(p, 1.)).w / view, across = 2. * float(gl_VertexID & 1) - 1., apart = distance(p, place(ivec2(k.x + (i > ${PLEATS} ? -2 : 2) * per, j))) / pixel;
  uv = vec4(vec2(k) / vec2(points - 1, ${RINGS - 1}), across, min(1., apart / 7.) * ease(.05, .4, dot(n, eye)) * ease(3.2, 1.2, .0045 / pixel) * ease(1., .93, uv.y));
  gl_Position = cam * vec4(p + w * across * pixel * 1.35 + eye * (.003 + pixel), 1.);
}`;
const RIDGEF = `${LOOK} in vec3 p; in vec4 uv; flat in float side; in vec3 n;
void main() {
  vec3 N = normalize(n), a = key.from - p, b = back.from - p; vec4 li = unbent(texture(inner, lay(uv.xy))), lo = unbent(texture(outer, lay(uv.xy)));
  vec3 A = key.color * (cone(key, p) * li.a), B = back.color * (cone(back, p) * lo.a); float x = dot(N, normalize(a)), y = dot(N, normalize(b));
  vec3 near = (side > 0. ? lo.rgb : li.rgb) + A * max(0., x) + B * max(0., y), far = (side > 0. ? li.rgb : lo.rgb) + A * max(0., -x) + B * max(0., -y);
  vec3 c = side > 0. ? vec3(.92, .84, .72) : inside(uv.y, .5) * 1.1, sum = (c * near * MATT * (1. - thin) + THROUGH * far * thin) / PI;
  float o_ = .5 * uv.w * ease(1., .15, abs(uv.z)); o = vec4(film(sum * ev), 1.) * o_;
}`;

const SLIPV = `${HEAD}${SLIP}${GRID} uniform mat4 cam; out vec3 p; out vec3 n; out vec2 g; flat out vec4 more;
void main() { g = cell(gl_VertexID); p = slip(gl_InstanceID, g, n); more = vec4(slips[gl_InstanceID * 4 + 3].z, slips[gl_InstanceID * 4].w, slips[gl_InstanceID * 4 + 1].w, slips[gl_InstanceID * 4 + 2].w); gl_Position = cam * vec4(p, 1.); }`;
const SLIPF = `${LOOK} in vec3 p; in vec3 n; in vec2 g; flat in vec4 more; uniform vec3 air;
void main() {
  vec3 v = normalize(vec3(${EYE}) - p), N = normalize(n) * (gl_FrontFacing ? 1. : -1.), la = normalize(key.from - p), lb = normalize(back.from - p);
  vec4 f = texture(fibres, (g + more.x) * .21);
  // a line of ink on each half, as long as a word, drawn with a round nib
  float end = g.x < 0. ? more.z : more.w; vec2 q = vec2(abs(abs(g.x) - .5) * .56, g.y - clamp(g.y, -.62, end - .06)); float away = length(q) - .034 * (1. + .10 * sin(g.y * 7. + more.x)), ink = clamp(.5 - away / (fwidth(away) + 1e-4), 0., 1.);
  vec3 c = mix(mix(vec3(.97, .85, .73), vec3(.88, .72, .57), .3 + f.x * .3), vec3(.36, .09, .05), ink * .92);
  vec3 A = key.color * cone(key, p), B = back.color * cone(back, p); float x = dot(N, la), y = dot(N, lb);
  vec3 near = air * mix(1., .4, ease(1.7, 3., p.y)) * max(.12, .62 + .30 * N.y + .55 * dot(N, vec3(-.62, .25, .45))) + A * max(0., x) + B * max(0., y), far = air + A * max(0., -x) + B * max(0., -y);
  o = vec4(film((c * near * .68 + c * vec3(1., .82, .62) * far * .32) / PI * ev), 1.);
}`;

// ---------------------------------------------------------------- the room

// The sheet upside down under the table, lit as it is: what a satin table shows of it.
const MIRRORV = `${HEAD}${CORNER} uniform mat4 cam; uniform sampler2D inner, outer; out vec3 p; out vec3 n; out vec2 uv;
void main() { ivec2 k = ivec2(gl_VertexID % points, gl_VertexID / points); p = place(k); n = texelFetch(facing, k, 0).xyz; uv = vec2(k) / vec2(points - 1, ${RINGS - 1}); gl_Position = cam * vec4(p.x, -p.y, p.z, 1.); }`;
const MIRRORF = `${LOOK} in vec3 p; in vec3 n; in vec2 uv;
void main() {
  bool out_ = !gl_FrontFacing; float side = out_ ? 1. : -1.; vec4 li = unbent(texture(inner, lay(uv))), lo = unbent(texture(outer, lay(uv))); vec3 N = normalize(n);
  vec3 A = key.color * (cone(key, p) * li.a), B = back.color * (cone(back, p) * lo.a); float x = dot(N, normalize(key.from - p)) * side, y = dot(N, normalize(back.from - p)) * side;
  vec3 near = (out_ ? lo.rgb : li.rgb) + A * max(0., x) + B * max(0., y), far = (out_ ? li.rgb : lo.rgb) + A * max(0., -x) + B * max(0., -y);
  o = vec4(((out_ ? vec3(.85, .74, .60) : inside(uv.y, .5)) * near * MATT * (1. - thin) + THROUGH * far * thin) / PI, 1.);
}`;

// One surface, table in front and wall behind with a wide bend between them, hit by each ray from the eye.
const ROOM = `${HEAD}${LAMP}${FILM}
uniform Lamp key, back, coal; uniform sampler2D keyDeep, backDeep, coalDeep, mirror; uniform sampler2DShadow keyCut, backCut, coalCut; uniform vec4 frame; uniform vec2 size; uniform vec3 rayX, rayY, rayZ, foot, air; uniform float ev, wall, rim, satin, narrow, dim;
out vec4 o;
float value(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3. - 2. * f); return mix(mix(hash2(i), hash2(i + vec2(1, 0)), f.x), mix(hash2(i + vec2(0, 1)), hash2(i + 1.), f.x), f.y); }
void main() {
  vec2 at = gl_FragCoord.xy / size; vec3 eye = vec3(${EYE}), d = normalize(rayZ + rayX * (at.x * 2. - 1.) + rayY * (at.y * 2. - 1.)), p, n = vec3(0., 1., 0.);
  // table to z = -3.2, then a quarter of a round of 2.2, then the wall
  float t = d.y < -1e-4 ? -eye.y / d.y : 1e4; p = eye + d * t;
  if (p.z < -3.2) {
    vec2 c = eye.yz - vec2(2.2, -3.2); float B = dot(c, d.yz), A = dot(d.yz, d.yz), C = dot(c, c) - 4.84; t = (-B + sqrt(max(0., B * B - A * C))) / A; p = eye + d * t; n = vec3(0., (2.2 - p.y) / 2.2, (-3.2 - p.z) / 2.2);
    if (p.y > 2.2) { t = (-5.4 - eye.z) / d.z; p = eye + d * t; n = vec3(0., 0., 1.); }
  }
  float far = ease(-.2, -3.4, p.z), grain = .35 + .3 * value(p.xz * vec2(.9, .8) + p.y);
  vec3 c = mix(vec3(.30, .205, .125), vec3(.057, .094, .078), far) * (1. - .30 * grain * (1. - .8 * far));
  // light: the key with the sheet's soft shadow in it, a wash of green on the wall, and the room
  float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.283, shade = lit(keyDeep, keyCut, key, p, spin, .006, 9.);
  vec3 a = key.from - p, l = normalize(a), sum = key.color * vec3(.86, .80, .74) * (cone(key, p) * max(0., dot(n, l)) * shade);
  Lamp wide_ = back; wide_.lens.w *= 1.5;                  // another light stands there, and it's wider
  float behind = lit(backDeep, backCut, wide_, p, spin, .02, 9.); sum += back.color * (cone(back, p) * max(0., dot(n, normalize(back.from - p))) * behind);
  vec3 w = vec3(-.4, 7.4, -1.2) - p; float wz = dot(w, w), wide = max(0., dot(w, vec3(-.047, .752, .658)) / sqrt(wz)); sum += vec3(.72, .88, .80) * wall * max(0., dot(n, w) / sqrt(wz)) * pow(wide, 5.) / wz;
  vec3 r = vec3(3.6, 4.4, -3.4) - p; float rz = dot(r, r); sum += vec3(.62, .80, .86) * rim * max(0., dot(n, r)) * max(0., dot(r, vec3(.60, .55, -.58))) / (rz * rz) * (.2 + .8 * behind) * (.45 + .55 * ease(-4.5, .5, p.x));
  // under and close around the foot less of the room gets in
  vec2 near = (p.xz - foot.xy) / foot.z; float under = p.y < .3 ? 1. / (1. + pow(dot(near, near), 2.) * 1.6) : 0.;
  sum += air * (1. - .75 * under) * (.7 + .3 * n.y);
  vec3 glow = vec3(0.);
  // the ember's light falls out from under the sheet, and onto the table
  if (coal.color.r > .01) { vec3 e = coal.from - p; float z = dot(e, e) + .30, open_ = p.y > .05 ? 0. : ease(3., 1., length(p.xz - coal.from.xz)) * lit(coalDeep, coalCut, coal, p, spin, .03, 9.); sum += coal.color * max(0., dot(n, e) / sqrt(z)) / z * open_; glow = coal.color / z * open_ * pow(max(0., dot(n, normalize(normalize(e) - d))), 7.); }
  vec3 color = c * sum / PI + glow * GLEAM;
  // satin: at this slant the table gives back a good part of what stands on it, the more smeared the higher that is
  float flat_ = ease(-3.3, -1.2, p.z);
  if (flat_ > 0.) {
    float up = max(0., -d.y), fresnel = .036 + .964 * pow(1. - up, 5.), low = max(0., (frame.z - at.y)) ; vec3 seen = vec3(0.); float all = 0.;
    // what stands close to the table is still clear in it, and what's high is a glow
    float far_ = low * low / (low + .010);
    for (int i = 0; i < 24; i++) {
      float u = (float(i) + hash2(gl_FragCoord.xy)) / 24., g = (u * 2. - 1.); vec2 off = vec2(cos(float(i) * 2.4 + spin) * (.004 + far_ * .19 + far_ * far_ * .25) / narrow, g * (.022 + far_ * 1.15));
      float k = exp(-2.2 * g * g); vec4 x = textureLod(mirror, at + off, clamp(far_ * 60., 0., 4.)); seen += mix(vec3(.022, .020, .014) * dim, x.rgb, x.a) * k; all += k;
    }
    // and it gleams a little towards the lights behind
    vec3 hb = normalize(normalize(back.from - p) - d), hr = normalize(normalize(vec3(3.6, 4.4, -3.4) - p) - d);
    color += satin * flat_ * (back.color * cone(back, p) * behind * .22 * pow(max(0., dot(n, hb)), 26.) + vec3(.62, .80, .86) * rim / rz * .07 * pow(max(0., dot(n, hr)), 26.) * (.35 + .65 * behind));
    color += seen / all * fresnel * satin * flat_ * mix(.65, 1.1, ease(.02, .16, low)) * (1. - .45 * ease(.10, .30, low));
  }
  o = vec4(film(color * ev), 1.);
}`;

const PRINT = `${HEAD} uniform sampler2D room, sheet; uniform vec4 part; uniform vec2 size, used, texels; out vec4 o;
vec3 smooth_(vec2 at) {                            // the coarse room, without a trace of its points
  vec2 n = vec2(textureSize(room, 0)), p = at * n - .5, i = floor(p), f = p - i, g = f * f, h = g * f;
  vec2 a = (1. - 3. * f + 3. * g - h) / 6., b = (4. - 6. * g + 3. * h) / 6., d = h / 6., lo = a + b, hi = 1. - lo, x = (i - .5 + b / lo) / n, y = (i + 1.5 + d / hi) / n;
  return (textureLod(room, x, 0.).rgb * lo.x + textureLod(room, vec2(y.x, x.y), 0.).rgb * hi.x) * lo.y + (textureLod(room, vec2(x.x, y.y), 0.).rgb * lo.x + textureLod(room, y, 0.).rgb * hi.x) * hi.y;
}
void main() {
  vec2 at = gl_FragCoord.xy / size; vec3 c = smooth_(at);
  vec2 k = (gl_FragCoord.xy - part.xy) / part.zw; if (k.x > 0. && k.x < 1. && k.y > 0. && k.y < 1.) { vec4 s = textureLod(sheet, clamp(k * used, vec2(.5), used - .5) / texels, 0.); c = c * (1. - s.a) + s.rgb; }
  float r = length(vec2((at.x - .5) * .9, .53 - at.y)); c *= 1. - .44 * pow(clamp(r - .32, 0., 1.), 1.3);
  o = vec4(c + (hash2(gl_FragCoord.xy) + hash2(gl_FragCoord.xy + 71.7) - 1.) * GRAIN, 1.);
}`;

// ---------------------------------------------------------------- the painter

const norm = a => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// Looks from `eye` along `aim`: a lens of `zoom`, or none at all for light that comes from everywhere far.
function look(out, eye, aim, zoom, near, far, flat) {
  const x = norm(cross(aim, Math.abs(aim[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])), y = cross(x, aim), a = -dot(x, eye), b = -dot(y, eye), c = -dot(aim, eye);
  const k = flat ? 2 / (far - near) : (far + near) / (far - near), m = flat ? -(far + near) / (far - near) : -2 * far * near / (far - near);
  for (let i = 0; i < 3; i++) { out[i * 4] = x[i] * zoom; out[i * 4 + 1] = y[i] * zoom; out[i * 4 + 2] = aim[i] * k; out[i * 4 + 3] = flat ? 0 : aim[i]; }
  out[12] = a * zoom; out[13] = b * zoom; out[14] = c * k + m; out[15] = flat ? 1 : c;
  return out;
}

export function createPainter(canvas) {
  const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no WebGL 2');
  // Whether there's no graphics chip, and it's the processor that draws. Then its name is one of these.
  const named = gl.getExtension('WEBGL_debug_renderer_info'), soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const fine = gl.getExtension('EXT_color_buffer_float'), half = fine ?? gl.getExtension('EXT_color_buffer_half_float');
  if (!half) throw new Error('no drawing into textures finer than the screen');
  const sharp = gl.getExtension('EXT_texture_filter_anisotropic'), side = gl.getExtension('KHR_parallel_shader_compile'), clock = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const sharpest = sharp ? Math.min(8, gl.getParameter(sharp.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;
  const textures = [], frames = [], programs = [], others = [];

  // ---- programs, compiled beside the page where the browser can

  const program = (vertex, fragment, defines = '') => {
    const p = { gl: gl.createProgram(), at: null, shaders: [] };
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type); gl.shaderSource(s, source.replace('\n', `\n${defines}\n`)); gl.compileShader(s); gl.attachShader(p.gl, s); p.shaders.push(s);
    }
    gl.linkProgram(p.gl); programs.push(p);
    return p;
  };
  const finish = p => {
    if (!gl.getProgramParameter(p.gl, gl.LINK_STATUS)) throw new Error([gl.getProgramInfoLog(p.gl), ...p.shaders.map(s => gl.getShaderInfoLog(s))].filter(Boolean).join('\n') || 'context lost');
    for (const s of p.shaders) gl.deleteShader(s);
    p.at = {}; gl.useProgram(p.gl);
    for (let i = 0, unit = 0, n = gl.getProgramParameter(p.gl, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const { name, type } = gl.getActiveUniform(p.gl, i), at = gl.getUniformLocation(p.gl, name), short = name.replace('[0]', '');
      // Every texture keeps the unit it gets here.
      if (type === gl.SAMPLER_2D || type === gl.SAMPLER_2D_SHADOW) { gl.uniform1i(at, unit); p.at[short] = unit++; } else p.at[short] = at;
    }
  };
  const run = {
    fold: program(FULL, FOLD), deep: program(DEEP, NOTHING), deepSlip: program(DEEPSLIP, NOTHING), seen: program(FULL, SEEN), again: program(FULL, AGAIN, '#define TIP .4'),
    light: program(FULL, LIGHT, '#define GLOW 1.9\n#define REACH .45'), along: program(FULL, ALONG, '#define SMOOTH 1.3'), fibres: program(FULL, FIBRES), sheet: program(SHEETV, SHEETF, '#define GRAIN .18'), edge: program(EDGEV, EDGEF), ridge: program(RIDGEV, RIDGEF), slip: program(SLIPV, SLIPF),
    mirror: program(MIRRORV, MIRRORF), room: program(FULL, ROOM, '#define GLEAM .045'), print: program(FULL, PRINT, '#define GRAIN .0062'),
  };
  let ready = false, proven = false;

  // ---- textures and what is drawn into them

  const texture = (w, h, format, { linear = false, mips = 0, repeat = false } = {}) => {
    const t = { gl: gl.createTexture(), w, h }; textures.push(t); gl.bindTexture(gl.TEXTURE_2D, t.gl);
    gl.texStorage2D(gl.TEXTURE_2D, mips || 1, format, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : linear ? gl.LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, linear || mips ? gl.LINEAR : gl.NEAREST);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    return t;
  };
  const target = (colors, depth) => {
    const f = { gl: gl.createFramebuffer(), w: (colors[0] ?? depth).w, h: (colors[0] ?? depth).h }; frames.push(f); gl.bindFramebuffer(gl.FRAMEBUFFER, f.gl);
    colors.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.gl, 0));
    if (depth) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth.gl, 0);
    gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]); if (!colors.length) gl.readBuffer(gl.NONE);
    // Asked once for all, before the first picture: the answer makes the page wait for the chip.
    const state = proven ? gl.FRAMEBUFFER_COMPLETE : gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (state !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`cannot draw into a texture (${state})`);
    return f;
  };
  const drop = (...list) => { for (const t of list) if (t) { gl.deleteTexture(t.gl); const at = textures.findIndex(each => each.gl === t.gl); if (at >= 0) textures.splice(at, 1); } };
  const dropFrame = f => { if (f) { gl.deleteFramebuffer(f.gl); frames.splice(frames.indexOf(f), 1); } };
  const depthMap = size => { const map = texture(size, size, gl.DEPTH_COMPONENT24), frame = target([], map); return { ...map, frame, view: new Float32Array(16) }; };
  // The same depth, but asked "is this nearer?", with the answer blurred over four points.
  const cut = gl.createSampler(); others.push(() => gl.deleteSampler(cut));
  for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(cut, k, v);

  const rings = texture(RINGS, ROWS, gl.RGBA32F), field = texture(PLEATS + 1, FIELD, gl.RGBA16F, { linear: true });
  // What reaches where on the sheet, eight sheets of it over each other with four directions to each, and what it throws back.
  const SEEN_W = PLEATS * 8, SEEN_H = 80, seen = texture(SEEN_W, SEEN_H * WAYS / 4, gl.RGBA8, { linear: true }), see = target([seen]);
  const innerAgain = texture(PLEATS * 8, 64, gl.RGBA16F, { mips: 7 }), outerAgain = texture(PLEATS * 8, 64, gl.RGBA16F, { mips: 7 }), again = target([innerAgain, outerAgain]);
  const nothing = gl.createVertexArray(); others.push(() => gl.deleteVertexArray(nothing));

  // ---- what depends on how fine it is

  let points = 0, sheet = null, lean = null, anew = false;   // the sheet's own textures, and whether they're empty
  let was = null, keep = 0;                                  // the light from before a change, and how much of it is left
  const grids = new Map();
  // `per` points to one side of a pleat, and light worked out for every one of them, but only every `rows`th ring.
  function weave(per, rows) {
    const n = PLEATS * 2 * per + 1; if (n === points && sheet.h === RINGS / rows) return;
    if (sheet) { drop(sheet.at, sheet.facing, sheet.rawInner, sheet.rawOuter, was?.inner, was?.outer); was = sheet; keep = 1; [sheet.fold, sheet.raw, sheet.light].forEach(dropFrame); for (const { buffer } of grids.values()) gl.deleteBuffer(buffer); grids.clear(); }
    points = n;
    const s = sheet = { bent: Number(lean), at: texture(n, RINGS, fine ? gl.RGBA32F : gl.RGBA16F), facing: texture(n, RINGS, gl.RGBA16F) };
    s.fold = target([s.at, s.facing]);
    s.w = n; s.h = RINGS / rows;
    s.inner = texture(s.w, s.h, gl.RGBA16F, { linear: true }); s.outer = texture(s.w, s.h, gl.RGBA16F, { linear: true }); s.light = target([s.inner, s.outer]);
    s.rawInner = texture(s.w, s.h, gl.RGBA16F); s.rawOuter = texture(s.w, s.h, gl.RGBA16F); s.raw = target([s.rawInner, s.rawOuter]);
    gl.bindFramebuffer(gl.FRAMEBUFFER, s.light.gl); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    anew = true;
  }
  // Two triangles a cell, leaving out all but every `x`th and `y`th line. Seen from outside they turn left.
  function grid(x, y) {
    const name = `${x},${y}`; let g = grids.get(name); if (g) return g;
    const across = [], up = []; for (let i = 0; i < points; i += x) across.push(i); if (across.at(-1) !== points - 1) across.push(points - 1); for (let j = 0; j < RINGS; j += y) up.push(j); if (up.at(-1) !== RINGS - 1) up.push(RINGS - 1);
    const index = new Uint32Array((across.length - 1) * (up.length - 1) * 6); let n = 0;
    // from the rim down: it's usually nearest, and hides the rest early
    for (let j = up.length - 2; j >= 0; j--) for (let i = 0; i < across.length - 1; i++) { const a = up[j] * points + across[i], b = up[j] * points + across[i + 1], c = up[j + 1] * points + across[i], d = up[j + 1] * points + across[i + 1]; index[n++] = a; index[n++] = c; index[n++] = b; index[n++] = b; index[n++] = c; index[n++] = d; }
    g = { buffer: gl.createBuffer(), n }; gl.bindVertexArray(nothing); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.buffer); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); grids.set(name, g);
    return g;
  }
  const slipGrid = gl.createBuffer(), SLIPN = 8 * 12 * 6; others.push(() => gl.deleteBuffer(slipGrid));
  { const index = new Uint16Array(SLIPN); let n = 0; for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) { const a = y * 9 + x; for (const c of [a, a + 1, a + 9, a + 9, a + 1, a + 10]) index[n++] = c; } gl.bindVertexArray(nothing); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, slipGrid); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); }

  const lamps = { key: null, back: null, way: null, coal: null };
  let fibres = null, next = 0;

  // ---- the directions the room's light comes from

  const ways = new Float32Array(WAYS * 3), sky = new Float32Array(WAYS * 3), wayView = new Float32Array(16);
  const cone = (to, angle, k, n) => { const x = norm(cross(to, [0, 1, 0])), y = cross(x, to), a = k / n * TAU, s = Math.sin(angle), c = Math.cos(angle); return [0, 1, 2].map(i => to[i] * c + (x[i] * Math.cos(a) + y[i] * Math.sin(a)) * s); };
  const RIM = norm([3.6, 3.2, -3.4]), FILL = norm([0.8, 4.6, 7.5]);
  for (let k = 0; k < OPEN; k++) { const y = 1 - (k + 0.5) / OPEN * 2, r = Math.sqrt(1 - y * y), a = k * 2.39996 + 0.7; ways.set([Math.cos(a) * r, y, Math.sin(a) * r], k * 3); }
  for (let k = 0; k < 4; k++) { ways.set(cone(RIM, 0.15, k, 4), (OPEN + k) * 3); ways.set(cone(FILL, 0.26, k, 4), (OPEN + 4 + k) * 3); }
  // Neighbours in time come from far apart.
  const order = Array.from({ length: WAYS }, (_, k) => k * 11 % WAYS);

  function weather(l) {
    const table = l.key * 0.00015, SKY = [0.10, 0.125, 0.115];
    for (let k = 0; k < OPEN; k++) {
      const x = ways[k * 3], y = ways[k * 3 + 1], z = ways[k * 3 + 2], share = 2 * TAU / OPEN;
      // Down there is the table, lit but for the sheet's own shadow, which falls away from the key; behind, the wall.
      const down = y < 0 ? Math.min(1, -y * 3) : 0, hx = l.at[0] + x / Math.max(0.15, -y) * l.at[1], hz = l.at[2] + z / Math.max(0.15, -y) * l.at[1];
      const pool = Math.exp(-(hx * hx + hz * hz) / 7), shadow = 1 - 0.9 * Math.exp(-(((hx - 0.9) / 1.1) ** 2 + ((hz + 1) / 1.1) ** 2)), warm = down * table * pool * shadow, back = z < 0 ? -z * l.wall * 0.00022 : 0;
      sky[k * 3] = share * (SKY[0] * 0.1 * l.air + warm * 0.30 * 1.00 + back * 0.6 + l.spill * down * pool * 0.30);
      sky[k * 3 + 1] = share * (SKY[1] * 0.1 * l.air + warm * 0.205 * 0.80 + back * 0.9 + l.spill * down * pool * 0.10);
      sky[k * 3 + 2] = share * (SKY[2] * 0.1 * l.air + warm * 0.125 * 0.58 + back * 0.8 + l.spill * down * pool * 0.02);
    }
    for (let k = 0; k < 4; k++) for (let h = 0; h < 3; h++) { sky[(OPEN + k) * 3 + h] = l.rim * l.rim * 0.00008 * [0.62, 0.80, 0.86][h] / 4; sky[(OPEN + 4 + k) * 3 + h] = l.fill * l.fill * 0.00016 * [0.90, 0.88, 0.86][h] / 4; }
  }

  // ---- the page

  let width = 0, height = 0, unit = 1, room = null, mirror = null, roomFrame = null, mirrorFrame = null, picture = null, pictureFrame = null, many = null, manyFrame = null;
  const cam = new Float32Array(16), camPart = new Float32Array(16), part = [0, 0, 1, 1], rays = { x: [0, 0, 0], y: [0, 0, 0], z: [0, 0, 0] };
  let ground = 0.7, samples = 4;
  function resize(w, h, middle = 0.5) {
    // Words take the bottom quarter of a portrait screen and the bottom fifth of a landscape one; the foot stands
    // just above them and the figure fills what is left.
    const room_ = w * Math.min(middle, 1 - middle) * 2, tall = h > w; ground = tall ? 0.69 : 0.76; unit = Math.min(room_ / 2.7, h * (tall ? 0.6 : 0.7) / 2.95);
    const far = Math.hypot(EYE[1] - AIM, EYE[2]), s = (EYE[1] - AIM) / far, c = EYE[2] / far;
    const scaleX = unit * far * 2 / w, scaleY = unit * far * 2 / h, zn = 4, zf = 16;
    // Depth in front of the eye and height in the view, both as (x, y, z, 1) rows; the lens is shifted, not tilted,
    // to put the table at `ground`.
    const depth = [0, -s, -c, far + AIM * s], rise = [0, c, -s, -AIM * c];
    const shift = 1 - 2 * ground - rise[3] / depth[3] * scaleY, over = middle * 2 - 1;
    for (let k = 0; k < 4; k++) {
      cam[k * 4] = (k === 0 ? scaleX : 0) + depth[k] * over;
      cam[k * 4 + 1] = rise[k] * scaleY + depth[k] * shift;
      cam[k * 4 + 2] = depth[k] * (zf + zn) / (zf - zn) - (k === 3 ? 2 * zf * zn / (zf - zn) : 0);
      cam[k * 4 + 3] = depth[k];
    }
    for (let k = 0; k < 3; k++) { rays.x[k] = k === 0 ? 1 / scaleX : 0; rays.y[k] = rise[k] / scaleY; rays.z[k] = depth[k] - rise[k] * shift / scaleY - (k === 0 ? over / scaleX : 0); }
    if (w === width && h === height) return;
    width = w; height = h; allotted = 0;
    furnished = false;
  }
  // The room, a few hundred points across, however large the screen.
  let furnished = false;
  function furnish() {
    furnished = true; drop(room, mirror); dropFrame(roomFrame); dropFrame(mirrorFrame);
    const size = most => { const share = Math.min(0.5, most / Math.max(width, height)); return [Math.max(16, Math.round(width * share)), Math.max(16, Math.round(height * share))]; };
    // The mirror is as fine in both lights, for it's blurred by its points.
    const [rw, rh] = size(lean ? 320 : 512), [mw, mh] = size(512);
    room = texture(rw, rh, gl.RGBA16F, { linear: true }); roomFrame = target([room]);
    const deep = depthBuffer(mw, mh); mirror = texture(mw, mh, gl.RGBA16F, { mips: 5 }); mirrorFrame = target([mirror]); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, deep);
  }
  let coarseDepth = null;
  const depthBuffer = (w, h) => { if (coarseDepth) gl.deleteRenderbuffer(coarseDepth); coarseDepth = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, coarseDepth); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); return coarseDepth; };

  // The part of the page the sheet and its words can be in, and room for the picture of it, each point four times.
  let allotted = 0;
  function allot(scale, most) {
    const x0 = Math.max(0, Math.floor((cam[12] / cam[15] * 0.5 + 0.5) * width - unit * 1.62)), x1 = Math.min(width, Math.ceil((cam[12] / cam[15] * 0.5 + 0.5) * width + unit * 2.1));
    const y0 = Math.max(0, Math.floor(height * (1 - ground) - unit * 0.42));
    part[0] = x0; part[1] = y0; part[2] = x1 - x0; part[3] = height - y0;
    const w = Math.max(8, Math.round(part[2] * scale)), h = Math.max(8, Math.round(part[3] * scale));
    // Room for the finest it may come to is taken once, so that a step up or down costs nothing.
    if (allotted !== most) {
      allotted = most; const W = Math.ceil(part[2] * most) + 1, H = Math.ceil(part[3] * most) + 1;
      drop(picture); dropFrame(pictureFrame); dropFrame(manyFrame); if (many) many.forEach(b => gl.deleteRenderbuffer(b));
      picture = texture(W, H, gl.RGBA8, { linear: true }); pictureFrame = target([picture]);
      manyFrame = { gl: gl.createFramebuffer(), w: W, h: H }; frames.push(manyFrame); gl.bindFramebuffer(gl.FRAMEBUFFER, manyFrame.gl);
      many = [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT]].map(([format, place]) => {
        const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, place, gl.RENDERBUFFER, b); return b;
      });
    }
    // The page's camera, looking at that part alone.
    const sx = width / part[2], sy = height / part[3], ox = (width - 2 * x0) / part[2] - 1, oy = (height - 2 * y0) / part[3] - 1;
    for (let k = 0; k < 4; k++) { camPart[k * 4] = cam[k * 4] * sx + cam[k * 4 + 3] * ox; camPart[k * 4 + 1] = cam[k * 4 + 1] * sy + cam[k * 4 + 3] * oy; camPart[k * 4 + 2] = cam[k * 4 + 2]; camPart[k * 4 + 3] = cam[k * 4 + 3]; }
    return [w, h];
  }

  // ---- one picture

  const use = p => { gl.useProgram(p.gl); gl.uniform1f(p.at.bent ?? null, sheet?.bent ?? 0); return p.at; };
  const bind = (unit_, t, sampler = null) => { gl.activeTexture(gl.TEXTURE0 + unit_); gl.bindTexture(gl.TEXTURE_2D, t.gl); gl.bindSampler(unit_, sampler); };
  const onto = (f, w = f.w, h = f.h, x = 0, y = 0) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f.gl); gl.viewport(x, y, w, h); };
  const cover = () => { gl.bindVertexArray(nothing); gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const corners = at => { bind(at.rings, rings); bind(at.at, sheet.at); if (at.facing !== undefined) bind(at.facing, sheet.facing); gl.uniform1i(at.points, points); };
  const mesh = (x, y) => { const g = grid(x, y); gl.bindVertexArray(nothing); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.buffer); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_INT, 0); };
  const lampTo = (at, name, l) => { gl.uniformMatrix4fv(at[`${name}.view`] ?? null, false, l.view); gl.uniform3fv(at[`${name}.from`], l.from); gl.uniform4fv(at[`${name}.aim`] ?? null, l.aim); gl.uniform3fv(at[`${name}.color`], l.color); gl.uniform4fv(at[`${name}.lens`] ?? null, l.lens); };
  const drawSlips = n => { gl.bindVertexArray(nothing); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, slipGrid); gl.drawElementsInstanced(gl.TRIANGLES, SLIPN, gl.UNSIGNED_SHORT, 0, n); };

  function deep(map, view, x, y, scene) {
    onto(map.frame); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    let at = use(run.deep); corners(at); gl.uniformMatrix4fv(at.view, false, view); mesh(x, y);
    if (scene?.slipCount) { at = use(run.deepSlip); gl.uniform4fv(at.slips, scene.slips); gl.uniformMatrix4fv(at.view, false, view); drawSlips(scene.slipCount); }
  }
  // Points a lamp at the middle of the sheet, close enough around it to waste none of its map.
  const lamp = (map, l, at, wide) => {
    const to = [at[0] - l.from[0], at[1] - l.from[1], at[2] - l.from[2]], far = Math.hypot(...to), look_ = to.map(x => x / far), zoom = Math.sqrt(far * far - wide * wide) / wide;
    look(map.view, l.from, look_, zoom, far - 2.3, far + 2.3, false);
    return { view: map.view, from: l.from, aim: [...norm(l.to.map((x, i) => x - l.from[i])), l.edge], color: l.color, lens: [zoom, far - 2.3, far + 2.3, l.radius] };
  };

  // How long the chip took, in ms. The answer comes a few frames later.
  let asked = null, chip = null;
  const ask = () => {
    if (!clock) return false;
    if (asked) {
      if (!gl.getQueryParameter(asked, gl.QUERY_RESULT_AVAILABLE)) return false;
      const ms = gl.getQueryParameter(asked, gl.QUERY_RESULT) / 1e6; gl.deleteQuery(asked); asked = null;
      // Whether the reading was disturbed isn't asked, for the page would have to wait for that. An odd one is only left out.
      if (ms > 0 && ms < 1000) chip = chip === null ? ms : chip + (ms - chip) * 0.2;
    }
    asked = gl.createQuery(); gl.beginQuery(clock.TIME_ELAPSED_EXT, asked); return true;
  };
  function draw(scene) {
    if (!ready) {
      if (side && !programs.every(p => gl.getProgramParameter(p.gl, side.COMPLETION_STATUS_KHR))) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0.030, 0.050, 0.044, 1); gl.clear(gl.COLOR_BUFFER_BIT); return false; }
      programs.forEach(finish); ready = true;
      const size = Math.min(2048, gl.getParameter(gl.MAX_TEXTURE_SIZE)), n = unit > 260 ? size : size / 2;
      fibres = texture(n, n, gl.RGBA8, { mips: Math.log2(n) + 1, repeat: true });
      const f = target([fibres]); onto(f); const at = use(run.fibres); gl.uniform1f(at.size, n); cover(); bind(0, fibres); gl.generateMipmap(gl.TEXTURE_2D); dropFrame(f);
    }
    if (lean !== Boolean(scene.lean)) {
      lean = Boolean(scene.lean); furnished = false; if (asked) gl.deleteQuery(asked); asked = chip = null; bind(0, fibres); if (sharp) gl.texParameterf(gl.TEXTURE_2D, sharp.TEXTURE_MAX_ANISOTROPY_EXT, lean ? 1 : sharpest); for (const name in lamps) if (lamps[name]) { dropFrame(lamps[name].frame); drop(lamps[name]); }
      const n = lean ? 1 : 2; lamps.key = depthMap(1024 * n); lamps.back = depthMap(512 * n); lamps.way = depthMap(lean ? 256 : 768); lamps.coal = depthMap(192 * n);
    }
    if (!furnished) furnish();
    const timing = ask();
    // The lean light has every other point of the full one, so what throws shadows and is mirrored is the same in both.
    if (lean) weave(5, 2); else weave(10, 1);
    const { light } = scene, x = lean ? 1 : 2;      // how many points across the depth maps skip
    keep = Math.max(0, scene.fresh ? 0 : keep - scene.dt / FADE); if (was && !keep) { drop(was.inner, was.outer); was = null; }
    const left = keep * keep * (3 - 2 * keep);
    gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.clearColor(0, 0, 0, 0);
    bind(0, rings); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RINGS, ROWS, gl.RGBA, gl.FLOAT, scene.rings);
    bind(0, field); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PLEATS + 1, FIELD, gl.RGBA, gl.FLOAT, scene.field);

    onto(sheet.fold); let at = use(run.fold); bind(at.rings, rings); bind(at.field, field); gl.uniform1f(at.across, points - 1); gl.uniform4fv(at.stalk, scene.stalk); cover();

    const key = lamp(lamps.key, light.keyLamp, light.at, light.wide), back = lamp(lamps.back, light.backLamp, light.at, light.wide);
    // The ember, as the table sees it: from inside the sheet, looking down and out. Where it hardly glows, nobody would see.
    const coal = { view: look(lamps.coal.view, light.coal, norm(light.coalTo), 0.40, 0.04, 5, false), from: light.coal, aim: [0, -1, 0, -9], color: light.coalColor, lens: [0.40, 0.04, 5, 0.34] };
    if (light.coalColor[0] > 0.01) deep(lamps.coal, coal.view, x * 2, 4);
    deep(lamps.key, key.view, x, 2, scene); deep(lamps.back, back.view, x, 2, scene);
    weather(light);
    // A few directions each frame, all of them when it hasn't been looked at for a while.
    const fresh = scene.fresh ? WAYS : lean ? 1 : scene.busy ? 4 : 2;
    for (let i = 0; i < fresh; i++) {
      const k = order[next = (next + 1) % WAYS], way = [ways[k * 3], ways[k * 3 + 1], ways[k * 3 + 2]], eye = light.at.map((x, h) => x + way[h] * 2.3);
      look(wayView, eye, way.map(x => -x), 1 / light.wide, 0.1, 4.5, true); deep(lamps.way, wayView, x * 2, 4);
      const first = (k >> 2) * SEEN_H; onto(see, SEEN_W, SEEN_H, 0, first); at = use(run.seen); corners(at); bind(at.cut, lamps.way, cut);
      gl.uniform2f(at.every, points / SEEN_W, RINGS / SEEN_H); gl.uniform1i(at.first, first); gl.uniformMatrix4fv(at.view, false, wayView); gl.uniform3fv(at.way, way);
      gl.colorMask((k & 3) === 0, (k & 3) === 1, (k & 3) === 2, (k & 3) === 3);
      if (fresh < WAYS) { gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, 0.7); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); }
      cover(); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
    }
    for (let turns = scene.fresh ? lean ? 4 : 12 : 1; turns > 0; turns--) {
      if (anew) anew = false; else {
        onto(again); at = use(run.again); corners(at); bind(at.inner, sheet.inner); bind(at.outer, sheet.outer); lampTo(at, 'key', key); lampTo(at, 'back', back); gl.uniform1f(at.thin, light.thin); gl.uniform2f(at.size, again.w, again.h); cover();
        bind(0, innerAgain); gl.generateMipmap(gl.TEXTURE_2D); bind(0, outerAgain); gl.generateMipmap(gl.TEXTURE_2D);
      }
      onto(sheet.raw); at = use(run.light); corners(at); bind(at.seen, seen); bind(at.innerAgain, innerAgain); bind(at.outerAgain, outerAgain);
      bind(at.keyDeep, lamps.key); bind(at.keyCut, lamps.key, cut); bind(at.backDeep, lamps.back); bind(at.backCut, lamps.back, cut); lampTo(at, 'key', key); lampTo(at, 'back', back);
      gl.uniform2f(at.size, sheet.w, sheet.h); gl.uniform2f(at.coarse, SEEN_W, SEEN_H); gl.uniform3fv(at.ways, ways); gl.uniform3fv(at.sky, sky); gl.uniform3fv(at.bulbs, light.bulbs); gl.uniform3fv(at.ember, light.ember); gl.uniform3fv(at.coal, light.coal); gl.uniform3fv(at.coalColor, light.coalColor); gl.uniform2i(at.taps, lean ? 5 : 12, lean ? 6 : 16); cover();
      onto(sheet.light); at = use(run.along); bind(at.inner, sheet.rawInner); bind(at.outer, sheet.rawOuter); bind(at.rings, rings);
      bind(at.wasInner, was ? was.inner : sheet.rawInner); bind(at.wasOuter, was ? was.outer : sheet.rawOuter); gl.uniform1f(at.keep, left); if (was) { gl.uniform1f(at.wasBent, was.bent); gl.uniform2f(at.was, was.w, was.h); } cover();
    }


    // The room, with the sheet upside down in it.
    onto(mirrorFrame); gl.enable(gl.DEPTH_TEST); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); at = use(run.mirror); corners(at); looks(at, scene, key, back); gl.uniformMatrix4fv(at.cam, false, cam); mesh(x * 2, 4); bind(0, mirror); gl.generateMipmap(gl.TEXTURE_2D);
    onto(roomFrame); at = use(run.room); lampTo(at, 'key', key); lampTo(at, 'back', back); bind(at.keyDeep, lamps.key); bind(at.keyCut, lamps.key, cut); bind(at.mirror, mirror);
    gl.uniform2f(at.size, room.w, room.h); gl.uniform3fv(at.rayX, rays.x); gl.uniform3fv(at.rayY, rays.y); gl.uniform3fv(at.rayZ, rays.z); gl.uniform3fv(at.foot, light.foot); gl.uniform3fv(at.air, light.airColor);
    lampTo(at, 'coal', coal); bind(at.coalDeep, lamps.coal); bind(at.coalCut, lamps.coal, cut); gl.uniform1f(at.ev, light.ev); gl.uniform1f(at.wall, light.wall * 0.105); gl.uniform1f(at.rim, light.rim * 0.318); bind(at.backDeep, lamps.back); bind(at.backCut, lamps.back, cut); gl.uniform1f(at.satin, light.satin); gl.uniform1f(at.narrow, width / height); gl.uniform1f(at.dim, light.wall / 190);
    gl.uniform4f(at.frame, 0, 0, 1 - ground, 0); gl.uniform2i(at.taps, lean ? 6 : 10, lean ? 10 : 20); cover();

    // The sheet itself.
    const [w, h] = allot(scene.scale, scene.most); onto(manyFrame, w, h); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    at = use(run.sheet); corners(at); looks(at, scene, key, back); gl.uniformMatrix4fv(at.cam, false, camPart); gl.uniform1f(at.keep, lean ? 0 : left); mesh(1, 2);
    at = use(run.edge); corners(at); looks(at, scene, key, back); gl.uniformMatrix4fv(at.cam, false, camPart); gl.uniform1f(at.view, pixels(h)); gl.bindVertexArray(nothing);
    for (let line = 0; line < 3; line++) { gl.uniform1i(at.line, line); gl.drawArrays(gl.TRIANGLE_STRIP, 0, (line ? RINGS : points) * 2); }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    at = use(run.ridge); corners(at); looks(at, scene, key, back); gl.uniformMatrix4fv(at.cam, false, camPart); gl.uniform1f(at.view, pixels(h)); gl.bindVertexArray(nothing); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, RINGS * 2, PLEATS * 2 - 1);
    gl.disable(gl.BLEND); gl.depthMask(true);
    if (scene.slipCount) { at = use(run.slip); looks(at, scene, key, back); gl.uniformMatrix4fv(at.cam, false, camPart); gl.uniform4fv(at.slips, scene.slips); gl.uniform3fv(at.air, light.airSlip); drawSlips(scene.slipCount); }
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, manyFrame.gl); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, pictureFrame.gl); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, manyFrame.gl); gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); at = use(run.print); bind(at.room, room); bind(at.sheet, picture);
    gl.uniform4fv(at.part, part); gl.uniform2f(at.size, width, height); gl.uniform2f(at.used, w, h); gl.uniform2f(at.texels, picture.w, picture.h); cover();
    if (timing) gl.endQuery(clock.TIME_ELAPSED_EXT);
    proven = true;
    return true;
  }
  const pixels = h => h / part[3] * unit * Math.hypot(EYE[1] - AIM, EYE[2]);   // points to a unit at distance one
  const looks = (at, { light }, key, back) => {
    lampTo(at, 'key', key); lampTo(at, 'back', back);
    if (at.inner !== undefined) bind(at.inner, sheet.inner); if (at.outer !== undefined) bind(at.outer, sheet.outer); if (at.fibres !== undefined) bind(at.fibres, fibres);
    gl.uniform2f(at.grid ?? null, sheet.w, sheet.h); gl.uniform1f(at.thin ?? null, light.thin); gl.uniform1f(at.ev ?? null, light.ev);
  };

  return {
    gl, cam, resize, draw,
    soft, get unit() { return unit; }, get chip() { return chip; }, get size() { return [width, height]; }, get points() { return points; }, get sheet() { return sheet; },
    // How many points of the screen it draws, of those the paper is in.
    drawn: scale => part[2] * part[3] * scale * scale,
    destroy() {
      for (const t of textures) gl.deleteTexture(t.gl); for (const f of frames) gl.deleteFramebuffer(f.gl); for (const p of programs) gl.deleteProgram(p.gl); for (const { buffer } of grids.values()) gl.deleteBuffer(buffer);
      if (coarseDepth) gl.deleteRenderbuffer(coarseDepth); many?.forEach(b => gl.deleteRenderbuffer(b)); others.forEach(each => each());
    },
  };
}
