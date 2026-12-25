// Folded paper: one pleated sheet, cream outside and persimmon inside, that folds itself into what it is doing. When it
// speaks, its words sail out of it on slips of the same paper, over to you: only talking looks like that.
//
// The sheet is a tube of pleats standing on a table, cut open down one side. A pose is a few numbers per cross
// crease (a "ring"): how wide it stands, how far it bends forwards and sideways, how far it is wrung, and how far
// round the sheet is rolled, which can be more than once. Paper doesn't stretch, so the rest follows: a narrow ring
// has deep pleats, a wide one is nearly flat, and a sheet that flares gets shorter. Every number sits on its own
// spring, slower towards the rim, so each change starts at the foot and runs up the sheet.

const PLEATS = 22, SIDES = PLEATS * 2, POINTS = SIDES + 1;
// Paper from one ring to the next, foot to rim: short where the sheet has to bend, long where it opens.
const STEPS = [.11, .11, .12, .14, .14, .14, .14, .14, .16, .18, .20, .22, .24, .26, .28];
const ROWS = STEPS.length, RINGS = ROWS + 1;
const LENGTH = STEPS.reduce((a, b) => a + b);
const UP = new Float32Array(RINGS);                // how far up the sheet a ring is, 0 at the foot, 1 at the rim
for (let j = 0; j < ROWS; j++) UP[j + 1] = UP[j] + STEPS[j] / LENGTH;
const EDGE = 0.168;                                // width of one facet, crease to crease
const SHUT = EDGE * 0.53;                          // the narrowest the pleats can be gathered
const SLIPS = 24;                                  // words in the air, at most
const TAU = Math.PI * 2;

const BACKGROUND = [0.080, 0.112, 0.100], TABLE = [0.44, 0.31, 0.19];
const OUTER = [0.94, 0.85, 0.72], INNER = [0.87, 0.185, 0.125], INK = [0.36, 0.20, 0.16];
const SUN = [1.04, 0.90, 0.72], SKY = [0.22, 0.19, 0.19], LAMP = [1.45, 0.80, 0.50];
const SUNWARD = [-0.762, 0.524, 0.381];            // low, from the left and a little in front: raking light
const EYE = [0, 2.1, 9], AIM = 0.6;                // the camera looks at a point this high above the table
const POOL = { x: 0.15, z: 0.15, rx: 2.15, rz: 2.3 };

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const bump = x => Math.exp(-x * x);
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// Smooth seeded wandering between -1 and 1: breath and attention that never quite repeat.
const wander = (x, seed) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return (hash(i + seed * 57) * (1 - u) + hash(i + 1 + seed * 57) * u) * 2 - 1;
};

// Profiles along the sheet: the foot it stands on, the part that opens, and its bellows, ring by ring.
const foot = (s, r) => r * Math.pow(1 - ease(0, 0.17, s), 1.5);
const flare = (s, from, power) => Math.pow(clamp((s - from) / (1 - from), 0, 1), power);
const BELLOWS = [0, 0, -1, 0, 1, 0, -1, 0, 1, 0, 0, 0, 0, 0, 0, 0];

export function createFigure(canvas, { reducedMotion = false } = {}) {
  // No multisampling: it triples what a frame costs without a fast GPU. The creases bring their own soft edge.
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });

  // ---------------------------------------------------------------- programs and buffers

  const program = (vertex, fragment) => {
    const p = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'pos'); gl.bindAttribLocation(p, 1, 'tint');
    gl.linkProgram(p);
    return p;
  };
  const plain = `attribute vec3 pos; attribute vec4 tint; uniform mat4 cam; varying lowp vec4 c;
    void main() { gl_Position = cam * vec4(pos, 1.); c = tint; }`;
  // Light is worked out per facet corner. c.a is 1 on a ridge and falls towards the bottom of a deep pleat; going
  // over the already darkened colour once more makes that shadow curve instead of running straight.
  const paper = program(plain, `precision mediump float; varying lowp vec4 c;
    void main() { gl_FragColor = vec4(c.rgb * c.a, 1.); }`);
  // A thin strip along every ridge and the rim, c.a running 0 to 1 across it: worn crease and antialiasing in one.
  const crease = program(plain, `precision mediump float; varying lowp vec4 c;
    void main() { gl_FragColor = vec4(c.rgb, min(1., 1.5 - abs(c.a * 3. - 1.5))); }`);
  // The lit table, and the sheet flattened onto it along the sunbeams as its shadow. Both get their colour from the
  // place on the table alone, so shadow facets can overlap without darkening twice.
  const table = program(`attribute vec3 pos; uniform mat4 cam; uniform vec3 sun; uniform vec4 pool; uniform float shade; varying vec3 d;
    void main() {
      vec3 p = pos - sun * (pos.y / sun.y);
      d = vec3((p.xz - pool.xy) * pool.zw, shade * exp(-.3 * dot(p, p)));
      gl_Position = cam * vec4(p, 1.);
    }`, `precision mediump float; varying vec3 d; uniform vec3 back; uniform vec3 lit;
    void main() {
      float k = max(0., 1. - dot(d.xy, d.xy)); k *= k;
      gl_FragColor = vec4(back + (lit - (lit + back * .5) * d.z) * k, 1.);
    }`);
  const uniform = (p, name) => gl.getUniformLocation(p, name);
  const paperCam = uniform(paper, 'cam'), creaseCam = uniform(crease, 'cam'), tableCam = uniform(table, 'cam');
  const tableLit = uniform(table, 'lit'), tableShade = uniform(table, 'shade');
  gl.useProgram(table);
  gl.uniform3fv(uniform(table, 'sun'), SUNWARD); gl.uniform3fv(uniform(table, 'back'), BACKGROUND);
  gl.uniform4f(uniform(table, 'pool'), POOL.x, POOL.z, 1 / POOL.rx, 1 / POOL.rz);

  // Quads with four corners of their own, 16 bytes a corner: position, then colour. `parts` are ready-made views by
  // quad count, so that uploading only what is visible makes no garbage.
  const buffers = [];
  const store = (target, data, use) => {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b); gl.bufferData(target, data, use); buffers.push(b);
    return b;
  };
  const quads = most => {
    const bytes = new ArrayBuffer(most * 64), parts = [];
    for (let n = 0; n <= most; n++) parts.push(new Uint8Array(bytes, 0, n * 64));
    return { pos: new Float32Array(bytes), tint: new Uint8Array(bytes), parts, count: 0, buffer: store(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW) };
  };
  const quadIndex = (n, corner) => {
    const index = new Uint16Array(n * 6);
    for (let k = 0; k < n; k++) for (let q = 0; q < 6; q++) index[k * 6 + q] = corner(k, [0, 1, 2, 2, 1, 3][q]);
    return store(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
  };
  const facets = quads(SIDES * ROWS + SLIPS * 4), strips = quads(POINTS * ROWS + SIDES);
  const ownCorners = quadIndex(SIDES * ROWS + SLIPS * 4, (k, q) => k * 4 + q);

  // The shadow makes do with a few of the rings.
  const CAST = [0, 2, 5, 8, 11, 15], CASTS = (CAST.length - 1) * SIDES;
  const cast = new Float32Array(CAST.length * POINTS * 3), castBuffer = store(gl.ARRAY_BUFFER, cast, gl.DYNAMIC_DRAW);
  const castCorners = quadIndex(CASTS, (k, q) => (Math.floor(k / SIDES) + (q >> 1)) * POINTS + k % SIDES + (q & 1));

  const ROUND = 40, disc = [POOL.x, 0, POOL.z];
  for (let k = 0; k <= ROUND; k++) disc.push(POOL.x + Math.cos(k / ROUND * TAU) * POOL.rx, 0, POOL.z + Math.sin(k / ROUND * TAU) * POOL.rz);
  const discBuffer = store(gl.ARRAY_BUFFER, new Float32Array(disc), gl.STATIC_DRAW);

  // ---------------------------------------------------------------- poses: where every number wants to be

  const channel = () => ({ to: new Float32Array(RINGS), at: new Float32Array(RINGS), v: new Float32Array(RINGS) });
  const wide = channel(), nod = channel(), lean = channel(), wring = channel(), roll = channel();
  const whole = channel();                         // numbers for the whole sheet, by the names below
  const TURN = 0, X = 1, Z = 2, DAY = 3, GLOW = 4, SPOT = 5;
  const CREST = 6, WRAP = 7, SLACK = 8;            // slant of the rim, one edge folding over the other, loose pleats
  const channels = [wide, nod, lean, wring, roll, whole];

  let state = 'asleep', started = false, clock = 0, breath = 0;
  let riffle = -1;                                 // where along the rim the riffle is, 0 to 1; outside that, nowhere

  // Spread a bend over the rings between two heights.
  const arc = (c, from, to, angle) => {
    let a = 0; while (UP[a + 1] < from) a++;
    let b = a + 1; while (b < ROWS && UP[b + 1] < to) b++;
    for (let j = a; j < b; j++) c.to[j] += angle / (b - a);
  };
  // turn, place on the table, daylight, lamp inside the sheet and how far up it hangs
  const place = (turn, x, z, day, glow, spot) => {
    const w = whole.to;
    w[TURN] = turn; w[X] = x; w[Z] = z; w[DAY] = day; w[GLOW] = glow; w[SPOT] = spot; w[CREST] = 0.36;
  };

  const poses = {
    // Bowed down over its own foot, like something asleep under a wing, with an ember breathing inside.
    asleep() {
      for (let j = 0; j < RINGS; j++) {
        wide.to[j] = SHUT + foot(UP[j], 0.18) + (0.62 + 0.02 * breath) * ease(0.1, 0.75, UP[j]);
        roll.to[j] = TAU - 2.7 * ease(0.04, 0.5, UP[j]);
      }
      arc(nod, 0.1, 0.42, 1.75); arc(nod, 0.5, 1, 0.40 - 0.06 * breath);
      place(0.55, -0.52, -0.75, 0.09, 0.36 + 0.18 * breath, 0.7);
    },
    // Up on its foot, wrapped into a slim hood that shows you only a little of its lining, and leaves the opening for
    // when you speak: your turn. Every few seconds its attention shifts, and now and then a riffle runs through it.
    ready() {
      const k = Math.floor(clock / 2.7 + 0.3 * Math.sin(clock * 0.31)), look = hash(k) - 0.5, tip = (hash(k + 70) - 0.5) * 0.4;
      for (let j = 0; j < RINGS; j++) {
        wide.to[j] = SHUT + foot(UP[j], 0.24) + 0.04 * ease(0.1, 0.3, UP[j]) + (0.36 + 0.04 * breath) * ease(0.3, 1, UP[j]);
        roll.to[j] = TAU + 0.9 * ease(0.2, 0.7, UP[j]);
      }
      arc(nod, 0.05, 0.25, -0.30); arc(nod, 0.4, 0.95, 1.1 + 0.10 * breath);
      arc(lean, 0.1, 0.3, 0.16 - tip * 0.6); arc(lean, 0.35, 0.8, tip - 0.24);
      arc(wring, 0.1, 0.6, -0.9 + look * 0.6);
      place(0.12, 0, -0.1, 1, 0.6, 0.6);
      whole.to[CREST] = 0.5; whole.to[WRAP] = 0.65;
    },
    // An ear trumpet: wrapped more than once round, so that one edge folds over the other, its mouth to you and its
    // throat dark. It leans in, and never opens to a flat fan: from across a room that reads as a badge, not as an ear.
    hearing() {
      for (let j = 0; j < RINGS; j++) {
        wide.to[j] = SHUT + foot(UP[j], 0.24) + 0.06 * ease(0.1, 0.4, UP[j]) + 0.10 * ease(0.4, 0.6, UP[j]) + 0.86 * flare(UP[j], 0.36, 1.7);
        roll.to[j] = TAU + (2.5 - 0.1 * breath - 1.0 * held) * ease(0.35, 0.7, UP[j]);
      }
      arc(nod, 0.05, 0.2, -0.35); arc(nod, 0.35, 0.7, 1.8 + 0.12 * held);
      arc(lean, 0.05, 0.2, -0.1); arc(lean, 0.35, 0.7, 0.6 + 0.14 * wander(clock * 0.8, 3));
      arc(wring, 0.3, 0.7, -1.2 + 0.2 * wander(clock * 0.6, 4));
      place(0, -0.35, -0.7, 1, 0.38, 0.95);
      whole.to[CREST] = 0.3; whole.to[WRAP] = 0.55;
    },
    // Shut, and wringing itself out for the answer: one way, then the other, never evenly. Its seam gapes a little,
    // so the lining winds up the column as a stripe.
    thinking() {
      const turn = Math.sin(clock * (reducedMotion ? 0.6 : 1.7) + 0.9 * wander(clock * 0.5, 8)), knot = 0.55 + 0.25 * wander(clock * 0.7, 9);
      for (let j = 0; j < RINGS; j++) {
        const s = UP[j], here = ease(0.05, 0.2, s) * (1 - ease(0.9, 1, s)), tight = bump((s - knot) / 0.16);
        wide.to[j] = SHUT + foot(s, 0.24) + here * (0.20 - 0.12 * tight) + 0.05 * ease(0.8, 1, s);
        roll.to[j] = TAU - 1.15 * here;
        wring.to[j] = 0.42 * turn * here * (0.7 + 0.8 * tight);
      }
      arc(nod, 0.2, 0.9, 0.35); arc(lean, 0.1, 0.5, 0.22 * turn); arc(lean, 0.5, 0.95, -0.5 * turn);
      place(0, 0, 0, 0.75, 1.6, 0.5 + 0.25 * wander(clock * 0.9, 5));
      whole.to[CREST] = 0.1;
    },
    // A bellows with a deep bell on it, turned to the room. The syllables themselves are in breathe().
    speaking() {
      for (let j = 0; j < RINGS; j++) {
        wide.to[j] = SHUT + foot(UP[j], 0.2) + (j < 9 ? 0.13 : 0.08) * ease(0, 0.085, UP[j]) + 0.38 * flare(UP[j], 0.35, 1);
        roll.to[j] = TAU;
      }
      arc(lean, 0.02, 0.2, -0.15); arc(nod, 0.02, 0.2, -0.2);
      arc(lean, 0.12, 0.8, 0.82 + 0.10 * wander(clock * 0.7, 6)); arc(nod, 0.12, 0.8, 1.05 + 0.10 * wander(clock * 0.6, 7));
      place(0, -0.42, -0.4, 1, 0.45, 0.85);
      whole.to[CREST] = 0.25;
    },
    // Its neck has given way and the pleats of one side have come loose. It pulls itself straight, and slips back.
    trouble() {
      const u = clock * 0.21 % 1, pull = ease(0, 0.2, u) * (1 - ease(0.24, 0.27, u)) * (reducedMotion ? 0.4 : 1);
      for (let j = 0; j < RINGS; j++) {
        wide.to[j] = SHUT + foot(UP[j], 0.24) + 0.28 * ease(0.45, 0.95, UP[j]);
        roll.to[j] = TAU - 1.8 * ease(0.4, 0.8, UP[j]);
      }
      arc(lean, 0.05, 0.35, 0.30 - 0.25 * pull); lean.to[7] = lean.to[8] = -0.95 + 0.24 * pull;
      arc(nod, 0.4, 0.8, 0.5); arc(wring, 0.3, 0.7, -0.3);
      place(0, 0.5, 0, 0.95, 0.2, 0.7);
      whole.to[CREST] = 0.2; whole.to[SLACK] = 1 - 0.2 * pull;
    },
  };

  function settle(dt) {
    const steps = Math.max(1, Math.ceil(dt * 120)), h = dt / steps;
    const pace = reducedMotion ? 0.6 : 1, damping = reducedMotion ? 1 : state === 'trouble' ? 0.55 : 0.72;
    // Into listening it turns before it opens, and out of it it closes before it turns: a wide sheet standing
    // upright is a flat fan, and it should never be seen as one.
    const turning = pace * (state === 'hearing' ? 1.35 : 0.85), opening = pace * (state === 'hearing' ? 0.95 : 1.15);
    for (const c of channels) {
      const rate = c === nod || c === lean ? turning : c === wide || c === whole ? opening : pace, z = c === whole ? 0.9 : damping;
      for (let j = 0; j < RINGS; j++) {
        const w = rate * (c === whole ? 15 : 19 - 6 * UP[j]);
        for (let k = 0; k < steps; k++) {
          c.v[j] += ((c.to[j] - c.at[j]) * w * w - 2 * z * w * c.v[j]) * h;
          c.at[j] += c.v[j] * h;
        }
      }
    }
  }

  // ---------------------------------------------------------------- voices: straight onto the paper, not through springs

  let level = 0, held = 0, hears = 0, talks = 0;   // the voice now, the voice with a slow fall, and whose turn it is
  const past = new Float32Array(64);               // the voice over the last half second, 120 a second, for its way up
  let head = 0, due = 0;
  const width = new Float32Array(RINGS);           // how wide each ring stands with the voices in it

  const shout = () => Math.min(1, 1.5 * level);    // ordinary speech already uses the whole range

  function listen(dt, input) {
    const toward = rate => 1 - Math.exp(-dt * rate), quick = reducedMotion ? 3 : 18;
    hears += ((state === 'hearing') - hears) * toward(quick);
    talks += ((state === 'speaking') - talks) * toward(quick);
    const voice = state === 'speaking' ? input.voice : state === 'hearing' ? input.user : 0;
    level += ((voice || 0) - level) * toward(reducedMotion ? 2 : 40);
    held += (level - held) * toward(level > held ? 20 : 6);
    for (due += dt; due > 1 / 120; due -= 1 / 120) past[head = (head + 1) & 63] = Math.max(shout(), 0.12 + 0.12 * Math.sin(clock * 3.1));
  }

  function breathe() {
    for (let j = 0; j < RINGS; j++) {
      const s = UP[j];
      // Talking: each syllable folds the bellows up, from the foot to the neck, and throws the mouth open.
      const push = past[(head - Math.round(s * 24)) & 63];
      const out = BELLOWS[j] * (0.045 + 0.065 * push) + 0.40 * shout() * flare(s, 0.42, 1.6) + 0.07 * push * bump((s - 0.6) / 0.1);
      // Listening: it opens further the louder you are, and rings run inwards from rim to throat.
      const into = held * ease(0.25, 0.6, s) * (0.10 + (reducedMotion ? 0 : 0.04) * Math.sin(s * 16 + clock * 16));
      // ... and never wider than its pleats reach when they are pulled flat.
      const flat = 0.95 * EDGE / (2 * Math.sin(roll.at[j] / SIDES / 2));
      width[j] = clamp(wide.at[j] + talks * out + hears * into, SHUT, flat);
    }
  }

  // ---------------------------------------------------------------- folding: from numbers to points in space

  const point = new Float32Array(RINGS * POINTS * 3), spine = new Float32Array(RINGS * 3), axis = new Float32Array(RINGS * 3);
  const deep = new Float32Array(RINGS);            // how deep the pleats of a ring are: 0 flat, 1 shut
  const crest = new Float32Array(POINTS), uneven = new Float32Array(POINTS), tone = new Float32Array(SIDES);
  for (let i = 0; i < POINTS; i++) {
    crest[i] = Math.cos((i / SIDES - 0.5) * TAU);  // the rim is cut at a slant, longest opposite the seam
    uneven[i] = 1 + (hash(i % SIDES + 90) - 0.5) * 0.10;   // folded by hand
    if (i < SIDES) tone[i] = 1 + (hash(i + 200) - 0.5) * 0.05;
  }
  // The pleats that can come loose, a wide lot on one side and a few on the other, and the ring each hangs from.
  const limp = new Float32Array(POINTS), hinge = new Uint8Array(POINTS);
  for (let i = 0; i < POINTS; i++) {
    const q = 1 - i / SIDES;
    limp[i] = (0.6 * bump((q - 0.76) / 0.12) + 0.42 * bump((q - 0.25) / 0.05)) * (0.7 + 0.6 * hash(i + 300));
    hinge[i] = q > 0.5 ? 10 : 11;
  }
  // The frame that travels up the sheet: t along it, u to its right, v to its front.
  const t = new Float32Array(3), u = new Float32Array(3), v = new Float32Array(3);
  const tilt = (a, angle) => {
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let h = 0; h < 3; h++) { const q = t[h]; t[h] = q * c + a[h] * s; a[h] = a[h] * c - q * s; }
  };

  // Swing a point outwards and down about the ring its pleat hangs from: paper keeps its length, and creases.
  function hang(o, from, front, right, angle, crumple) {
    const c = Math.cos(angle * 2), s = Math.sin(angle * 2);
    let out = 0, up = 0;
    for (let h = 0; h < 3; h++) {
      const d = point[o + h] - point[from + h];
      out += d * (v[h] * front + u[h] * right); up += d * t[h];
    }
    const dOut = out * c + up * s - out + (crumple - 0.5) * 0.14 * angle, dUp = up * c - out * s - up;
    for (let h = 0; h < 3; h++) point[o + h] += (v[h] * front + u[h] * right) * dOut + t[h] * dUp;
    point[o + 1] = Math.max(0.004, point[o + 1]);
  }

  function fold() {
    const turn = whole.at[TURN], shake = reducedMotion ? 0 : hears * held * 0.028, slack = whole.at[SLACK];
    t[0] = 0; t[1] = 1; t[2] = 0;
    u[0] = Math.cos(turn); u[1] = 0; u[2] = -Math.sin(turn);
    v[0] = Math.sin(turn); v[1] = 0; v[2] = Math.cos(turn);
    // It hops to a new place rather than sliding there.
    let x = whole.at[X], z = whole.at[Z], y = Math.min(0.14, Math.hypot(whole.v[X], whole.v[Z]) * 0.035), wrung = 0;
    for (let j = 0; j < RINGS; j++) {
      // Half of a ring's bend comes before it and half after, so a sharp fold is mitred.
      tilt(v, nod.at[j] / 2); tilt(u, lean.at[j] / 2);
      wrung += wring.at[j];
      const r = width[j], half = roll.at[j] / SIDES / 2, chord = 2 * r * Math.sin(half);
      const depth = Math.sqrt(Math.max(0.0001, EDGE * EDGE - chord * chord)) / (2 * Math.cos(half));
      deep[j] = depth * 2 / EDGE;
      // Which way the paper runs here, outwards and along, for everything that moves within the sheet.
      const a = Math.max(0, j - 1), b = Math.min(ROWS, j + 1);
      const out = clamp((width[b] - width[a]) / ((UP[b] - UP[a]) * LENGTH), -0.98, 0.98), along = Math.sqrt(1 - out * out);
      const loose = ease(0.5, 1, UP[j]), slant = whole.at[CREST] * Math.max(0, UP[j] * 2 - 1), wrap = whole.at[WRAP] * ease(0.35, 0.8, UP[j]);
      for (let i = 0, o = j * POINTS * 3; i < POINTS; i++, o += 3) {
        const angle = roll.at[j] * (i / SIDES - 0.5) + wrung, front = -Math.cos(angle), right = Math.sin(angle);
        const extra = slant * crest[i] + shake * loose * Math.sin(i * 2.4 + clock * 31), tt = extra * along;
        const base = r * (1 + wrap * (i / SIDES - 0.5)) + 0.12 * loose * bump((i / SIDES - riffle) * 9);
        const rr = base + (i & 1 ? -depth : depth) * uneven[i] + extra * out;
        point[o] = x + (v[0] * front + u[0] * right) * rr + t[0] * tt;
        point[o + 1] = Math.max(0.004, y + (v[1] * front + u[1] * right) * rr + t[1] * tt);   // the table is solid
        point[o + 2] = z + (v[2] * front + u[2] * right) * rr + t[2] * tt;
        if (slack * limp[i] > 0.01 && j > hinge[i]) hang(o, (hinge[i] * POINTS + i) * 3, front, right, slack * limp[i], hash(i * 7 + j));
      }
      spine[j * 3] = x; spine[j * 3 + 1] = y; spine[j * 3 + 2] = z; axis.set(t, j * 3);
      tilt(v, nod.at[j] / 2); tilt(u, lean.at[j] / 2);
      if (j < ROWS) {
        // Whatever paper goes outwards or around doesn't go up.
        const l = STEPS[j] * STEPS[j], dr = width[j + 1] - r, da = (width[j + 1] + r) / 2 * wring.at[j + 1];
        const step = Math.sqrt(Math.max(l * 0.02, l - dr * dr - da * da));
        x += t[0] * step; y = Math.max(0, y + t[1] * step); z += t[2] * step;
      }
    }
  }

  // ---------------------------------------------------------------- light, per corner of every facet that can be seen

  const sunny = new Float32Array(RINGS * POINTS);  // 1 where the sun reaches the lining
  const best = new Int32Array(RINGS * POINTS);     // the colour a crease strip takes over: an offset into facets.tint

  // The rim throws a shadow into the mouth: follow each sunbeam back out and see whether it clears the opening.
  function shadeMouth() {
    const m = ROWS * 3, ax = axis[m], ay = axis[m + 1], az = axis[m + 2], radius = width[ROWS] + 0.05;
    const into = SUNWARD[0] * ax + SUNWARD[1] * ay + SUNWARD[2] * az;
    if (into < 0.05) { sunny.fill(0); return; }
    for (let k = 0, o = 0; k < sunny.length; k++, o += 3) {
      const x = spine[m] - point[o], y = spine[m + 1] - point[o + 1], z = spine[m + 2] - point[o + 2];
      const far = (x * ax + y * ay + z * az) / into;
      const p = x - SUNWARD[0] * far, q = y - SUNWARD[1] * far, r = z - SUNWARD[2] * far;
      sunny[k] = far < 0.02 ? 1 : 1 - ease(0.86, 1.12, Math.sqrt(p * p + q * q + r * r) / radius);
    }
  }

  // How much of the room a ring of the lining sees through the mouth. This is what makes a deep horn dark inside.
  const roomy = new Float32Array(RINGS);
  function lookOut() {
    const m = ROWS * 3, R = width[ROWS] * width[ROWS];
    for (let j = 0; j < RINGS; j++) {
      const o = j * 3, x = spine[m] - spine[o], y = spine[m + 1] - spine[o + 1], z = spine[m + 2] - spine[o + 2];
      const gap = clamp((TAU - roll.at[j]) / 3, 0, 1), seen = R / (R + 0.9 * (x * x + y * y + z * z));
      roomy[j] = 0.04 + 0.96 * Math.max(seen, gap * (0.3 + 0.7 * ease(0.2, 0.9, UP[j])));
    }
  }

  // A small warm light lives inside the sheet, and heavy paper lets a little of it through.
  const lamp = j => { const d = (UP[j] - whole.at[SPOT]) / 0.26, q = d * d; return 1 / (1 + q + 2 * q * q); };

  function light() {
    const P = point, S = spine, { pos, tint } = facets, day = whole.at[DAY];
    const glow = Math.max(0, whole.at[GLOW] + 0.9 * talks * level + 0.5 * hears * held);
    // Well below the last narrow ring nobody can look in, so the far side of the tube needn't be drawn.
    let neck = 0;
    for (let j = 4; j < ROWS; j++) if (width[j] < SHUT * 1.5 && roll.at[j] > TAU - 0.5) neck = j - 3;
    best.fill(-1);
    let n = 0;
    for (let j = ROWS - 1; j >= 0; j--) {           // from the rim down: it is usually nearest, and hides the rest early
      const lamp0 = lamp(j) * glow, lamp1 = lamp(j + 1) * glow, deep0 = deep[j], deep1 = deep[j + 1];
      const round = 0.8 * deep0 * deep0 * deep0, unroll = roll.at[j + 1] - roll.at[j];
      const gathered = Math.max(width[j], width[j + 1]) < SHUT * 1.7, out = clamp((width[j + 1] - width[j]) / STEPS[j], -0.98, 0.98);
      for (let i = 0; i < SIDES; i++) {
        const a = (j * POINTS + i) * 3, b = a + 3, c = a + POINTS * 3, d = c + 3;
        // the facet's normal from its diagonals, the way to the eye, and the normal the tube would have without pleats
        const px = P[d] - P[a], py = P[d + 1] - P[a + 1], pz = P[d + 2] - P[a + 2];
        const qx = P[c] - P[b], qy = P[c + 1] - P[b + 1], qz = P[c + 2] - P[b + 2];
        let nx = pz * qy - py * qz, ny = px * qz - pz * qx, nz = py * qx - px * qy;
        const mx = (P[a] + P[b] + P[c] + P[d]) / 4, my = (P[a + 1] + P[b + 1] + P[c + 1] + P[d + 1]) / 4;
        const mz = (P[a + 2] + P[b + 2] + P[c + 2] + P[d + 2]) / 4;
        const ex = EYE[0] - mx, ey = EYE[1] - my, ez = EYE[2] - mz;
        let tx = mx - (S[j * 3] + S[j * 3 + 3]) / 2, ty = my - (S[j * 3 + 1] + S[j * 3 + 4]) / 2;
        let tz = mz - (S[j * 3 + 2] + S[j * 3 + 5]) / 2;
        const upright = Math.sqrt(1 - out * out) / (Math.sqrt(tx * tx + ty * ty + tz * tz) + 1e-6);
        tx = tx * upright - (axis[j * 3] + axis[j * 3 + 3]) * out / 2;
        ty = ty * upright - (axis[j * 3 + 1] + axis[j * 3 + 4]) * out / 2;
        tz = tz * upright - (axis[j * 3 + 2] + axis[j * 3 + 5]) * out / 2;
        const towards = (tx * ex + ty * ey + tz * ez) / EYE[2];
        if (j < neck && towards < -0.7) continue;
        const size = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9), facing = (nx * ex + ny * ey + nz * ez) * size;
        // Which side of the paper this is. Deep in the mouth, and on a tightly gathered neck, a facet seen almost edge
        // on says little, so the tube decides.
        const outside = facing > (towards < 0 ? 1.5 : 0) || (gathered && towards > 0.1);
        // Deep pleats catch light with their ridges, not their flanks: turn the normal towards that of the tube.
        const own = (facing < 0 ? -size : size) * (1 - round), tube = outside ? round : -round;
        nx = nx * own + tx * tube; ny = ny * own + ty * tube; nz = nz * own + tz * tube;
        const sun = (nx * SUNWARD[0] + ny * SUNWARD[1] + nz * SUNWARD[2]) * day * tone[i];
        const key = sun > 0 ? sun : 0, behind = sun < 0 ? -sun : 0, sky = (0.62 + 0.38 * ny) * (0.35 + 0.65 * day) * tone[i];
        const side = outside ? OUTER : INNER, other = outside ? INNER : OUTER;
        // Cut each facet along the diagonal that suits its twist, or pleats poke through each other.
        const flip = wring.at[j + 1] + unroll * (i / SIDES - 0.5) < 0 ? 1 : 0, at = n * 64 + 12;
        for (let q = 0; q < 4; q++) {
          const p = i + ((q & 1) ^ flip), top = q > 1, from = (top ? c : a) + (p - i) * 3, w = n * 16 + q * 4, o = at + q * 16;
          pos[w] = P[from]; pos[w + 1] = P[from + 1]; pos[w + 2] = P[from + 2];
          // Which crease is the bottom of the pleat depends on the side we're looking at.
          const bottom = (p & 1) === (outside ? 1 : 0), dd = bottom ? (top ? deep1 * deep1 : deep0 * deep0) : 0;
          const ao = 1 - (outside ? 0.72 : 0.5) * dd, warm = top ? lamp1 : lamp0;
          let ambient, direct, inner, through;
          if (outside) {
            ambient = sky * ao; direct = key * (0.45 + 0.55 * ao); inner = warm * 0.35; through = behind * 0.2 * ao;
          } else {
            const open = roomy[top ? j + 1 : j];
            ambient = sky * ao * open; direct = key * sunny[(top ? j + 1 : j) * POINTS + p] * (0.5 + 0.5 * ao);
            inner = warm * (0.5 + 0.5 * ao); through = behind * 0.5 * ao * open;
          }
          for (let h = 0; h < 3; h++) {
            const sum = side[h] * (ambient * SKY[h] + (direct + other[h] * through) * SUN[h] + inner * LAMP[h]);
            tint[o + h] = Math.min(255, Math.sqrt(sum / (0.94 + 0.16 * sum)) * 255);
          }
          tint[o + 3] = 255 * (1 - (outside ? 0.9 : 0.78) * dd);
        }
        // Creases to draw: the ridge between two pleats in the brighter of its two colours, and the sheet's own edges.
        const left = at + flip * 16, right = at + 16 - flip * 16, ridge = (i & 1) === (outside ? 1 : 0) ? 1 : 0;
        const colour = ridge ? right : left, r = j * POINTS + i;
        const known = best[r + ridge];
        if (Math.abs(facing) > 0.5 && (known < 0 || tint[colour + 1] > tint[known + 1])) best[r + ridge] = colour;
        if (i === 0 && best[r] < 0) best[r] = left;
        if (i === SIDES - 1 && best[r + 1] < 0) best[r + 1] = right;
        if (j === ROWS - 1) best[ROWS * POINTS + i] = left + 32;
        n++;
      }
    }
    facets.count = n;
  }

  // ---------------------------------------------------------------- words, as slips of paper

  // They leave in file, evenly, and rise. Scattered or falling ones look like something breaking, and ones that fly in
  // while you speak look, for a moment, like it is the one talking.
  const slips = Array.from({ length: SLIPS }, () => ({ age: 1, life: 1, seed: 0, at: new Float32Array(3), from: new Float32Array(3), over: new Float32Array(3), to: new Float32Array(3), v: new Float32Array(3) }));
  const RISE = [0.1, 1.15, 0.9];                   // where they turn to, from the way the mouth points
  let made = 0, brewing = 0;

  function speakUp(dt) {
    const loud = state === 'speaking' ? shout() : 0, m = ROWS * 3, slow = reducedMotion ? 2 : 1;
    brewing = loud > 0.12 ? brewing + dt * 8 / slow : Math.min(brewing, 0.9);
    for (; brewing >= 1; brewing--) {
      const slip = slips[made % SLIPS], n = slip.seed = ++made;
      slip.age = 0; slip.life = 1.3 * slow;
      for (let h = 0; h < 3; h++) {
        slip.at[h] = slip.from[h] = spine[m + h] - axis[m + h] * 0.25;
        slip.over[h] = spine[m + h] + axis[m + h] * 1.1;
        slip.to[h] = slip.over[h] + axis[m + h] * 0.5 + RISE[h];
      }
    }
    for (const slip of slips) {
      if (slip.age >= slip.life) continue;
      slip.age += dt;
      const q = Math.min(1, slip.age / slip.life), r = 1 - q;
      for (let h = 0; h < 3; h++) {
        const x = r * r * slip.from[h] + 2 * r * q * slip.over[h] + q * q * slip.to[h];
        slip.v[h] = (x - slip.at[h]) / Math.max(dt, 1e-3); slip.at[h] = x;
      }
    }
  }

  // Each is creased down the middle, flies along its crease with its flat side to you, and rocks a little.
  const l = new Float32Array(3), w = new Float32Array(3), k = new Float32Array(3);
  const cross = (out, a, b, size) => { out[0] = (a[1] * b[2] - a[2] * b[1]) * size; out[1] = (a[2] * b[0] - a[0] * b[2]) * size; out[2] = (a[0] * b[1] - a[1] * b[0]) * size; };
  const toEye = new Float32Array(3), bend = 0.45;
  function drawSlips() {
    const { pos, tint } = facets, day = 0.35 + 0.65 * whole.at[DAY];
    for (const { age, life, at, v: fly, seed } of slips) {
      if (age >= life) continue;
      const size = 0.15 * ease(0, 0.15, age) * (1 - ease(0.85, 1, age / life)) * (0.8 + 0.4 * hash(seed + 0.9));
      const speed = 1 / (Math.hypot(fly[0], fly[1], fly[2]) + 1e-6), rock = 0.5 * Math.sin(seed * 2.4 + age * 6.3), c = Math.cos(rock), sn = Math.sin(rock);
      for (let h = 0; h < 3; h++) { l[h] = fly[h] * speed; toEye[h] = EYE[h] - at[h]; }
      cross(w, l, toEye, 1); cross(k, l, w, 1 / (Math.hypot(w[0], w[1], w[2]) + 1e-6));
      cross(w, k, l, 1);
      for (let h = 0; h < 3; h++) w[h] = w[h] * c + k[h] * sn;
      cross(k, l, w, 1);
      for (const s of [-1, 1]) {
        const first = facets.count++ * 16;
        let facing = 0, sun = 0;
        for (let h = 0; h < 3; h++) { const n = k[h] - w[h] * s * bend; facing += n * toEye[h]; sun += n * SUNWARD[h]; }
        const lit = Math.max(0, facing < 0 ? -sun : sun) / 1.1;
        // A wing of paper, and a line of ink on it, as long as a word.
        facets.count++;
        for (let q = 0; q < 8; q++) {
          const ink = q > 3, end = ink ? 0.45 + 0.35 * hash(seed + s * 0.3) : 1, along = q & 1 ? size * end : -size * (ink ? 0.8 : 1);
          const across = size * (ink ? (q & 2 ? 0.42 : 0.22) : q & 2 ? 0.62 : 0), corner = first + q * 4, o = corner * 4 + 12;
          for (let h = 0; h < 3; h++) {
            pos[corner + h] = at[h] + l[h] * along + (w[h] * s + k[h] * bend) * across + (ink ? toEye[h] * 0.0012 : 0);
            tint[o + h] = ink ? INK[h] * 255 * day : Math.min(255, Math.sqrt(OUTER[h] * day * (0.42 + 0.72 * lit * SUN[h])) * 255);
          }
          tint[o + 3] = 255;
        }
      }
    }
  }

  // ---------------------------------------------------------------- creases

  let hairline = 0.005;                            // half the width of a strip, set by resize()

  function strip(a, b, colourA, colourB, gain) {
    const { pos, tint } = strips, x = point[b] - point[a], y = point[b + 1] - point[a + 1], z = point[b + 2] - point[a + 2];
    const ex = EYE[0] - point[a], ey = EYE[1] - point[a + 1], ez = EYE[2] - point[a + 2], closer = 0.0016;
    const nx = y * ez - z * ey, ny = z * ex - x * ez, nz = x * ey - y * ex;
    const l = hairline / (Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9);
    for (let q = 0; q < 4; q++) {
      const w = strips.count * 16 + q * 4, o = w * 4 + 12, s = q & 1 ? l : -l;
      const p = q > 1 ? b : a, from = q > 1 ? colourB : colourA;
      pos[w] = point[p] + nx * s + ex * closer;
      pos[w + 1] = point[p + 1] + ny * s + ey * closer;
      pos[w + 2] = point[p + 2] + nz * s + ez * closer;
      for (let h = 0; h < 3; h++) tint[o + h] = Math.min(255, facets.tint[from + h] * gain);
      tint[o + 3] = q & 1 ? 255 : 0;
    }
    strips.count++;
  }

  function drawCreases() {
    strips.count = 0;
    let k = 0;
    for (; k < ROWS * POINTS; k++) if (best[k] >= 0) strip(k * 3, (k + POINTS) * 3, best[k], best[k] + 32, 1.08);
    // The rim shows the cut edge of the paper, which is paler than either side.
    for (let i = 0; i < SIDES; i++, k++) if (best[k] >= 0) {
      const right = best[k] + (best[k] & 16 ? -16 : 16);     // the facet's other corner: left and right may be swapped
      strip(k * 3, k * 3 + 3, best[k], right, 1.3);
    }
  }

  // ---------------------------------------------------------------- camera and drawing

  const cam = new Float32Array(16);

  function resize(w, h) {
    // Words take the bottom quarter of a portrait screen and the bottom fifth of a landscape one; the foot stands
    // just above them and the figure fills what is left.
    const tall = h > w, ground = tall ? 0.69 : 0.76, unit = Math.min(w / 2.7, h * (tall ? 0.6 : 0.7) / 2.95);
    const far = Math.hypot(EYE[1] - AIM, EYE[2]), s = (EYE[1] - AIM) / far, c = EYE[2] / far;
    const scaleX = unit * far * 2 / w, scaleY = unit * far * 2 / h, zn = 4, zf = 16;
    // Depth in front of the eye and height in the view, both as (x, y, z, 1) rows; the lens is shifted, not tilted,
    // to put the table at `ground`.
    const depth = [0, -s, -c, far + AIM * s], rise = [0, c, -s, -AIM * c];
    const shift = 1 - 2 * ground - rise[3] / depth[3] * scaleY;
    for (let k = 0; k < 4; k++) {
      cam[k * 4] = k === 0 ? scaleX : 0;
      cam[k * 4 + 1] = rise[k] * scaleY + depth[k] * shift;
      cam[k * 4 + 2] = depth[k] * (zf + zn) / (zf - zn) - (k === 3 ? 2 * zf * zn / (zf - zn) : 0);
      cam[k * 4 + 3] = depth[k];
    }
    hairline = Math.max(1.5 / unit, 0.0055);
    gl.viewport(0, 0, w, h);
  }

  const upload = (buffer, data) => { gl.bindBuffer(gl.ARRAY_BUFFER, buffer); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data); };
  const drawQuads = q => {
    gl.bindBuffer(gl.ARRAY_BUFFER, q.buffer);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 16, 0); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 16, 12);
    gl.drawElements(gl.TRIANGLES, q.count * 6, gl.UNSIGNED_SHORT, 0);
  };

  function draw() {
    shadeMouth(); lookOut(); light(); drawCreases(); drawSlips();
    for (let q = 0, o = 0; q < CAST.length; q++) for (let k = 0, p = CAST[q] * POINTS * 3; k < POINTS * 3; k++) cast[o++] = point[p++];
    // Everything is uploaded before the first draw: an upload in between can split the pass on a tile-based GPU.
    upload(facets.buffer, facets.parts[facets.count]); upload(strips.buffer, strips.parts[strips.count]); upload(castBuffer, cast);

    gl.clearColor(BACKGROUND[0], BACKGROUND[1], BACKGROUND[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enableVertexAttribArray(0);

    const day = whole.at[DAY];
    gl.useProgram(table); gl.uniformMatrix4fv(tableCam, false, cam);
    gl.uniform3f(tableLit, TABLE[0] * day, TABLE[1] * day, TABLE[2] * day);
    gl.disable(gl.DEPTH_TEST); gl.disableVertexAttribArray(1);
    gl.uniform1f(tableShade, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, discBuffer); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, ROUND + 2);
    gl.uniform1f(tableShade, 0.8);
    gl.bindBuffer(gl.ARRAY_BUFFER, castBuffer); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, castCorners); gl.drawElements(gl.TRIANGLES, CASTS * 6, gl.UNSIGNED_SHORT, 0);

    gl.enable(gl.DEPTH_TEST); gl.enableVertexAttribArray(1); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ownCorners);
    gl.useProgram(paper); gl.uniformMatrix4fv(paperCam, false, cam);
    drawQuads(facets);
    gl.useProgram(crease); gl.uniformMatrix4fv(creaseCam, false, cam);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    drawQuads(strips);
    gl.disable(gl.BLEND); gl.depthMask(true);
  }

  return {
    resize,
    frame(time, dt, input) {
      dt = Math.min(dt, 0.1);
      clock += dt;
      state = Object.prototype.hasOwnProperty.call(poses, input.state) ? input.state : 'ready';
      breath = 0.6 * Math.sin(clock * (state === 'asleep' ? 0.9 : 1.5)) + 0.4 * wander(clock * 0.4, 1);
      riffle = state === 'ready' && !reducedMotion ? (clock * 0.145 % 1) * 8 - 6.6 + hash(Math.floor(clock * 0.145)) : -1;
      listen(dt, input);
      for (const c of channels) c.to.fill(0);
      poses[state]();
      if (!started) { for (const c of channels) c.at.set(c.to); started = true; }
      settle(dt); breathe(); fold(); speakUp(dt);
      if (input.draw !== false) draw();
    },
    destroy() {
      for (const b of buffers) gl.deleteBuffer(b);
      for (const p of [paper, crease, table]) gl.deleteProgram(p);
    },
  };
}
