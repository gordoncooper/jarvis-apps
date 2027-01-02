// Folded paper: one pleated sheet, cream outside and vermilion inside, that folds itself into what it is doing. When it
// speaks, its words sail out of it on slips of the same paper, over to you: only talking looks like that.
//
// The sheet is a tube of pleats standing on a table, cut open down one side. A pose is a few numbers at every height (a
// "ring"): how wide it stands, how far it bends forwards and sideways, how far it is wrung, and how far round the sheet
// is rolled, which can be more than once. Paper doesn't stretch, so the rest follows: a narrow ring has deep pleats, a
// wide one is nearly flat, and a sheet that flares gets shorter. paper.js draws it.
//
// It moves in two layers. A change of pose starts at the foot and runs up, and every ring follows it on a spring of its
// own. Over the rings lies a net with a knot at every pleat, in which pushes travel as they do in paper: a syllable, a
// finger, or the pleats' own weight when the sheet opens under them.
import { AIM, createPainter, EYE, FIELD, PLEATS, RINGS, ROWS, SLIPS, STALK } from './paper.js';

const TAU = Math.PI * 2, SIDES = PLEATS * 2, KNOTS = PLEATS + 1;
const LENGTH = 2.58, STEP = LENGTH / (RINGS - 1);  // paper from foot to rim, and from one ring to the next
const EDGE = 11 / SIDES;                           // the paper is 11 across: the width of one side of a pleat
const SHUT = 0.089;                                // the narrowest the pleats can be gathered
const HZ = 120;                                    // steps a second of everything that moves

const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
const ease = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const bump = x => Math.exp(-x * x);
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
// Smooth seeded wandering between -1 and 1: breath and attention that never quite repeat.
const wander = (x, seed) => {
  const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f);
  return (hash(i + seed * 57) * (1 - u) + hash(i + 1 + seed * 57) * u) * 2 - 1;
};

// ---------------------------------------------------------------- shapes along the sheet, worked out once

const UP = Float32Array.from({ length: RINGS }, (_, j) => j / (RINGS - 1));   // how far up a ring is: 0 the foot, 1 the rim
const along = shape => UP.map(shape);
const foot = r => along(s => r * Math.pow(1 - ease(0, 0.17, s), 1.5));
const rise = (a, b) => along(s => ease(a, b, s));
const flare = (from, power) => along(s => Math.pow(clamp((s - from) / (1 - from), 0, 1), power));
// A bend spread smoothly between two heights, adding up to 1.
const bow = (a, b) => { const w = along(s => ease(a - 0.05, a + 0.07, s) * (1 - ease(b - 0.07, b + 0.05, s))), all = w.reduce((x, y) => x + y); return w.map(x => x / all); };

const FOOT = foot(0.24), LOW = foot(0.18), BASE = foot(0.2);
const BELLOWS = along(s => Math.sin((s * 15 - 3) * Math.PI / 2) * ease(0.04, 0.12, s) * (1 - ease(0.5, 0.62, s)));
const PLINTH = along(s => (0.13 - 0.05 * ease(0.5, 0.66, s)) * ease(0, 0.085, s)), NECK = along(s => bump((s - 0.6) / 0.1));
const CUP = flare(0.36, 1.7), BELL = flare(0.35, 1), MOUTH = flare(0.42, 1.6), OPENING = rise(0.45, 0.8);
const COLUMN = along(s => ease(0.05, 0.2, s) * (1 - ease(0.9, 1, s))), LIP = rise(0.8, 1);
const R = { a: rise(0.1, 0.75), b: rise(0.04, 0.5), c: rise(0.1, 0.3), d: rise(0.3, 1), e: rise(0.2, 0.7), f: rise(0.1, 0.4), g: rise(0.4, 0.6), h: rise(0.35, 0.7), i: rise(0.45, 0.95), j: rise(0.4, 0.8) };
const B = {
  under: bow(0.1, 0.42), over: bow(0.5, 1), heel: bow(0.05, 0.25), hood: bow(0.4, 0.95), hip: bow(0.1, 0.3), side: bow(0.35, 0.8), twist: bow(0.1, 0.6),
  heel2: bow(0.05, 0.2), throat: bow(0.35, 0.7), turn: bow(0.3, 0.7), back: bow(0.2, 0.9), waist: bow(0.1, 0.5), neck: bow(0.5, 0.88), base: bow(0.02, 0.2), body: bow(0.12, 0.8), stem: bow(0.05, 0.35), broken: bow(0.38, 0.62), head: bow(0.4, 0.8), reach: bow(0.08, 0.6),
};

const STATES = ['asleep', 'ready', 'hearing', 'thinking', 'speaking', 'trouble'];
// Numbers for the whole sheet and the light on it, each on a spring like the rest.
const NAMES = ['turn', 'x', 'z', 'crest', 'wrap', 'petal', 'slack', 'spot', 'glow', 'key', 'back', 'rim', 'fill', 'wall', 'side', 'ev', 'thin', 'satin'];
const W = Object.fromEntries(NAMES.map((name, k) => [name, k]));

export function createFigure(canvas, { reducedMotion = false } = {}) {
  const painter = createPainter(canvas);

  let state = 'asleep', started = false, clock = 0, breath = 0, idle = 0;
  let level = 0, rush = 0, held = 0, hears = 0, talks = 0, hearsV = 0, talksV = 0, heardNow = 0, drowsy = 1;   // the voice now, how fast it rises, the voice with a slow fall, and whose turn it is

  // ---------------------------------------------------------------- poses: where every number wants to be

  const channel = () => ({ to: new Float32Array(RINGS), at: new Float32Array(RINGS), v: new Float32Array(RINGS) });
  const wide = channel(), nod = channel(), lean = channel(), wring = channel(), roll = channel();
  const channels = [wide, nod, lean, wring, roll];
  const whole = { to: new Float32Array(NAMES.length), at: new Float32Array(NAMES.length), v: new Float32Array(NAMES.length) };
  const now = name => whole.at[W[name]];

  // One pose is written here before it is weighed into where the rings want to be.
  const p = { wide: new Float32Array(RINGS), nod: new Float32Array(RINGS), lean: new Float32Array(RINGS), wring: new Float32Array(RINGS), roll: new Float32Array(RINGS), whole: new Float32Array(NAMES.length) };
  const add = (c, shape, by) => { for (let j = 0; j < RINGS; j++) c[j] += shape[j] * by; };
  const set = values => { for (const name in values) p.whole[W[name]] = values[name]; };
  const DAY = { key: 3400, back: 420, rim: 85, fill: 26, wall: 190, side: 0, ev: 1, thin: 0.34, satin: 1, petal: 0.34, crest: 0.36, glow: 1.5, spot: 0.6 };

  const poses = {
    // Bowed down over its own foot, like something asleep under a wing, with an ember breathing inside.
    asleep() {
      p.wide.fill(SHUT); add(p.wide, LOW, 1); add(p.wide, R.a, 0.62 + 0.02 * breath); p.roll.fill(TAU); add(p.roll, R.b, -2.7);
      add(p.nod, B.under, 1.75); add(p.nod, B.over, 0.40 - 0.06 * breath);
      set({ turn: 0.55, x: -0.52, z: -0.75, glow: 8.0 + 2.6 * breath, spot: 0.7, key: 60, back: 60, rim: 26, fill: 6, wall: 115, ev: 1.68, thin: 0.5, satin: 0.7 });
    },
    // Up on its foot, wrapped into a slim hood that shows you only a little of its lining, and leaves the opening for
    // when you speak: your turn. Every few seconds its attention shifts, and now and then a riffle runs through it.
    ready() {
      const look = wander(clock * 0.31, 11) * 0.5, tip = wander(clock * 0.23, 12) * 0.2;
      p.wide.fill(SHUT); add(p.wide, FOOT, 1); add(p.wide, R.c, 0.04); add(p.wide, R.d, 0.38 + 0.03 * breath); p.roll.fill(TAU); add(p.roll, R.e, 0.9);
      add(p.nod, B.heel, -0.30); add(p.nod, B.hood, 1.12 + 0.08 * breath); add(p.lean, B.hip, 0.16 - tip * 0.6); add(p.lean, B.side, tip - 0.24); add(p.wring, B.twist, -0.9 + look * 0.5);
      set({ turn: 0.12, x: 0, z: -0.1, glow: 1.56, crest: 0.5, wrap: 0.65, petal: 0.12, side: 1, key: 3000 });
    },
    // An ear trumpet: wrapped more than once round, so that one edge folds over the other, its mouth to you and its
    // throat dark. It leans in, and never opens to a flat fan: from across a room that reads as a badge, not as an ear.
    hearing() {
      p.wide.fill(SHUT); add(p.wide, FOOT, 1); add(p.wide, R.f, 0.03); add(p.wide, R.g, 0.07); add(p.wide, CUP, 0.89); p.roll.fill(TAU); add(p.roll, R.h, 2.4 - 0.08 * breath - 0.6 * held);
      add(p.nod, B.heel2, -0.35); add(p.nod, B.throat, 1.80 + 0.12 * held); add(p.lean, B.heel2, -0.1); add(p.lean, B.throat, 0.6 + 0.12 * wander(clock * 0.6, 3)); add(p.wring, B.turn, -1.2 + 0.16 * wander(clock * 0.45, 4));
      set({ turn: 0, x: -0.35, z: -0.7, glow: 1.0, spot: 0.95, crest: 0.3, wrap: 0.55, side: 1, key: 3000, back: 1300 });
    },
    // Shut, and wringing itself out for the answer: one way, then the other, never evenly. Its seam gapes a little,
    // so the lining winds up the column as a stripe.
    thinking() {
      // No faster than this, or the pleats run past by half their own distance in a frame, and seem to stand still or turn back.
      const turn = Math.sin(clock * (reducedMotion ? 0.3 : 0.62) + 0.6 * wander(clock * 0.35, 8)), knot = 0.55 + 0.2 * wander(clock * 0.55, 9);
      p.wide.fill(SHUT); add(p.wide, FOOT, 1); p.roll.fill(TAU - 0.05); add(p.roll, COLUMN, -1.15); add(p.wide, LIP, 0.03);
      for (let j = 0; j < RINGS; j++) { const tight = bump((UP[j] - knot) / 0.16); p.wide[j] += COLUMN[j] * (0.20 - 0.12 * tight); p.wring[j] += 5.6 / RINGS * turn * COLUMN[j] * (0.7 + 0.8 * tight); }
      add(p.nod, B.back, 0.35); add(p.lean, B.waist, 0.22 * turn); add(p.lean, B.neck, -0.42 * turn);
      set({ glow: 5.4, spot: 0.5 + 0.2 * wander(clock * 0.8, 5), crest: 0.1, petal: 0, side: 1, key: 2700 });
    },
    // A bellows with a deep bell on it, turned to the room. The syllables themselves are in breathe().
    speaking() {
      p.wide.fill(SHUT); add(p.wide, BASE, 1); add(p.wide, PLINTH, 1); add(p.wide, BELL, 0.38); p.roll.fill(TAU);
      add(p.lean, B.base, -0.15); add(p.nod, B.base, -0.2); add(p.lean, B.body, 0.82 + 0.09 * wander(clock * 0.55, 6)); add(p.nod, B.body, 1.05 + 0.09 * wander(clock * 0.5, 7));
      set({ x: -0.42, z: -0.4, glow: 1.6, spot: 0.85, crest: 0.25, back: 1100, ev: 1.25 });
    },
    // Its neck has given way and the pleats of one side have come loose. It pulls itself straight, and slips back.
    trouble() {
      const u = clock * 0.19 % 1, pull = ease(0, 0.22, u) * (1 - ease(0.26, 0.31, u)) * (reducedMotion ? 0.4 : 1);
      p.wide.fill(SHUT); add(p.wide, FOOT, 1); add(p.wide, R.i, 0.28); p.roll.fill(TAU); add(p.roll, R.j, -1.8);
      add(p.lean, B.stem, 0.30 - 0.22 * pull); add(p.lean, B.broken, -1.9 + 0.45 * pull); add(p.nod, B.head, 0.5); add(p.wring, B.turn, -0.3);
      set({ x: 0.5, glow: 0.52, spot: 0.7, crest: 0.2, slack: 1 - 0.3 * pull, petal: 0.2, ev: 1.19, key: 2600 });
    },
  };

  // A new pose reaches the foot first, and each ring a little later. So the sheet keeps the last half second of what it
  // was about to do, and a ring looks up what the foot was at a moment ago. Nothing jumps, whatever comes in between.
  const PAST = 96, mood = new Float32Array(6), moodV = new Float32Array(6), moods = new Float32Array(PAST * 6), LATE = along(s => 0.26 * Math.pow(s, 1.2));
  let moodAt = 0, turnLate = 0, openLate = 0, due = 0;
  function change(steps) {
    const h = 1 / HZ, w = reducedMotion ? 8 : 14;
    for (let n = 0; n < steps; n++) {
      moodAt = (moodAt + 1) % PAST;
      for (let k = 0; k < 6; k++) { const to = STATES[k] === state ? 1 : 0; moodV[k] += ((to - mood[k]) * w * w - 2 * w * moodV[k]) * h; mood[k] += moodV[k] * h; moods[moodAt * 6 + k] = mood[k]; }
      // Into listening it turns before it opens, and out of it it closes before it turns: a wide sheet standing upright
      // is a flat fan, and it should never be seen as one.
      const listening = state === 'hearing' ? 1 : 0; turnLate += ((listening ? 0 : 0.13) - turnLate) * h * 9; openLate += ((listening ? 0.13 : 0) - openLate) * h * 9;
    }
  }
  function weigh() {
    for (const c of channels) c.to.fill(0); whole.to.fill(0);
    for (let k = 0; k < 6; k++) {
      let any = false; for (let i = 0; i < PAST && !any; i++) any = Math.abs(moods[i * 6 + k]) > 1e-4;
      if (!any) continue;
      for (const name in p) p[name].fill(0); set(DAY); poses[STATES[k]]();
      for (let j = 0; j < RINGS; j++) {
        const slow = reducedMotion ? 0.4 : 1, a = then(k, (LATE[j] * slow + turnLate) * HZ), b = then(k, (LATE[j] * slow + openLate) * HZ);
        nod.to[j] += a * p.nod[j]; lean.to[j] += a * p.lean[j]; wring.to[j] += a * p.wring[j]; wide.to[j] += b * p.wide[j]; roll.to[j] += b * p.roll[j];
      }
      for (let i = 0; i < NAMES.length; i++) whole.to[i] += mood[k] * p.whole[i];
    }
  }
  const then = (k, ago) => { const i = Math.floor(ago), f = ago - i; return moods[((moodAt - i + PAST) % PAST) * 6 + k] * (1 - f) + moods[((moodAt - i - 1 + PAST * 2) % PAST) * 6 + k] * f; };

  // Thick paper: the foot hardly swings, the rim is slower, goes a little too far and settles.
  const PACE = along(s => 16 - 8.2 * s), DAMP = along(s => 0.95 - 0.47 * ease(0.2, 1, s));
  function settle(steps) {
    const h = 1 / HZ; drowsy += ((state === 'asleep') - drowsy) * steps * h * (state === 'asleep' ? 6 : 1.6);
    const pace = (reducedMotion ? 0.6 : 1) * (1 - 0.3 * drowsy);                    // it wakes up slowly, and lies down slowly
    for (const c of channels) for (let j = 0; j < RINGS; j++) {
      const w = PACE[j] * pace, ww = w * w * h, d = 2 * (reducedMotion ? 1 : DAMP[j]) * w * h, to = c.to[j]; let at = c.at[j], v = c.v[j];
      for (let n = 0; n < steps; n++) { v += (to - at) * ww - v * d; at += v * h; }
      c.at[j] = at; c.v[j] = v;
    }
    for (let k = 0; k < NAMES.length; k++) for (let n = 0; n < steps; n++) { const w = (k < 7 ? 9 : 6) * pace; whole.v[k] += ((whole.to[k] - whole.at[k]) * w * w - 2 * 0.95 * w * whole.v[k]) * h; whole.at[k] += whole.v[k] * h; }
  }

  // ---------------------------------------------------------------- voices: straight onto the paper

  const past = new Float32Array(64), width = new Float32Array(RINGS);   // the voice over the last half second, for its way up; how wide each ring stands with the voices in it
  let head = 0, levelV = 0, around = 0;
  const shout = () => Math.min(1, 1.5 * Math.max(0, level));            // ordinary speech already uses the whole range

  function listen(steps, input) {
    const h = 1 / HZ, quick = reducedMotion ? 5 : 16, voice = state === 'speaking' ? input.voice || 0 : input.user || 0, mine = state === 'speaking' || state === 'hearing' ? voice : 0;
    for (let n = 0; n < steps; n++) {
      hearsV += (((state === 'hearing') - hears) * quick * quick - 2 * quick * hearsV) * h; hears += hearsV * h; talksV += (((state === 'speaking') - talks) * quick * quick - 2 * quick * talksV) * h; talks += talksV * h;
      // The voice has a little weight too, or it would rattle.
      const w = reducedMotion ? 5 : 30; levelV += ((mine - level) * w * w - 1.5 * w * levelV) * h; level += levelV * h;
      rush += (Math.max(0, voice - heardNow) - rush) * h * 40; heardNow += (voice - heardNow) * h * 9;
      held += (Math.max(0, level) - held) * h * (level > held ? 16 - 7 * talks : 5 - 1.5 * talks);
      around += (level - around) * h * 5;
      // What travels is the syllables: for its own voice how loud they are, for yours how far they stand out.
      past[head = (head + 1) & 63] = talks * Math.max(shout(), 0.10 + 0.10 * Math.sin((clock + n * h) * 3.1)) + hears * clamp((level - around) * 3.2, -1, 1);
    }
  }
  const before = ago => { const i = Math.floor(ago), f = ago - i; return past[(head - i) & 63] * (1 - f) + past[(head - i - 1) & 63] * f; };

  function breathe() {
    for (let j = 0; j < RINGS; j++) {
      const s = UP[j];
      let out = 0, into = 0;
      // Talking: the mouth opens as loud as it speaks, and each syllable folds the bellows up, from the foot to the neck,
      // and goes out through the mouth.
      if (talks > 0.001) { const push = before(s * 20); out = BELLOWS[j] * (0.05 + 0.045 * push) + (0.36 * held + 0.09 * before(10 * s)) * MOUTH[j] + 0.05 * push * NECK[j]; }
      // Listening: it opens further the louder you are, and each syllable runs in from the rim to the throat.
      if (hears > 0.001) into = OPENING[j] * (0.10 * held + (reducedMotion ? 0 : 0.055) * before((1 - s) * 44) * (0.35 + 0.65 * s));
      width[j] = Math.max(SHUT * 0.9, wide.at[j] + talks * out + hears * into);
    }
  }

  // ---------------------------------------------------------------- the net: what the pleats do to each other

  const knots = KNOTS * FIELD, apart = new Float32Array(knots), apartV = new Float32Array(knots), lift = new Float32Array(knots), liftV = new Float32Array(knots);
  const pushA = new Float32Array(knots), pushL = new Float32Array(knots), rollV = new Float32Array(FIELD), wideV = new Float32Array(FIELD);
  const RING = Uint8Array.from({ length: FIELD }, (_, f) => Math.round(f / (FIELD - 1) * (RINGS - 1))), LOOSE = Float32Array.from({ length: FIELD }, (_, f) => ease(0.15, 0.75, f / (FIELD - 1)));
  // Some pleats are stiffer than others, so they don't all open at once.
  const HEAVY = Float32Array.from({ length: KNOTS }, (_, i) => 1 + 0.9 * (hash(i + 40) - 0.5) + 0.5 * Math.sin(i * 0.7 + 1));
  // And in trouble some have come loose: a good many on one side, a few on the other.
  const LIMP = Float32Array.from({ length: KNOTS }, (_, i) => { const q = i / PLEATS; return (bump((q - 0.24) / 0.10) + 0.6 * bump((q - 0.80) / 0.05)) * (0.6 + 0.8 * hash(i + 300)); });

  function push(steps) {
    const h = 1 / HZ, calm = reducedMotion ? 0.25 : 1, slack = now('slack');
    pushA.fill(0); pushL.fill(0);
    for (let f = 0; f < FIELD; f++) {
      const j = RING[f], s = UP[j], loose = LOOSE[f];
      // The sheet opens or turns under pleats that would rather stay where they are.
      const spin = clamp((roll.v[j] - rollV[f]) * HZ / steps, -60, 60), swell = clamp((wide.v[j] - wideV[f]) * HZ / steps, -30, 30); rollV[f] = roll.v[j]; wideV[f] = wide.v[j];
      const syllable = hears * rush * ease(0.7, 1, s) * 40 + talks * Math.max(0, levelV) * bump((s - 0.55) / 0.15) * 4.5 + (state === 'ready' ? rush * ease(0.75, 1, s) * 13 : 0);
      for (let i = 0, k = f * KNOTS; i < KNOTS; i++, k++) {
        const q = i / PLEATS - 0.5;
        pushA[k] = (-spin * q * 3.2 * HEAVY[i] - swell * Math.sin(q * TAU) * 2.0 * HEAVY[i] + syllable * Math.sin(q * TAU * 2 + 0.6) * 5.5) * calm * loose;
        pushL[k] = (-swell * 0.16 * HEAVY[i] + syllable * (0.45 + 0.55 * Math.cos(q * TAU * 3 + 0.8))) * calm * loose + slack * LIMP[i] * ease(0.55, 1, s) * 7;
      }
    }
    if (!reducedMotion && idle > 0.01) riffle();
    touch();
    // Along a ring a push runs through half of the pleats in about half a second, and from the rim to the throat in a third.
    const round = 50 * 50 * h, up = 34 * 34 * h, back = 60 * h, backL = 95 * h, drag = 6.5 * h;
    for (let n = 0; n < steps; n++) {
      for (let f = 2, k = 2 * KNOTS; f < FIELD; f++) {
        const lower = f > 2 ? KNOTS : 0, upper = f < FIELD - 1 ? KNOTS : 0;
        for (let i = 0; i < KNOTS; i++, k++) {
          const l = i ? k - 1 : k, r = i < PLEATS ? k + 1 : k, a = apart[k], b = lift[k];
          apartV[k] += (apart[l] + apart[r] - 2 * a) * round + (apart[k - lower] + apart[k + upper] - 2 * a) * up * 0.5 - a * back - apartV[k] * drag + pushA[k] * h;
          liftV[k] += (lift[l] + lift[r] - 2 * b) * round * 0.35 + (lift[k - lower] + lift[k + upper] - 2 * b) * up - b * backL - liftV[k] * drag + pushL[k] * h;
        }
      }
      for (let k = 2 * KNOTS; k < knots; k++) { apart[k] += apartV[k] * h; lift[k] += liftV[k] * h; }
    }
  }
  // Now and then a riffle runs along the rim while it waits.
  function riffle() {
    const u = clock * 0.145, at = (u % 1) * 7 - 5.6 + hash(Math.floor(u)) * 0.8;
    if (at > -0.2 && at < 1.2) for (let f = FIELD - 5; f < FIELD; f++) for (let i = 0; i < KNOTS; i++) pushL[f * KNOTS + i] += 9 * idle * LOOSE[f] * ease(0.6, 1, f / (FIELD - 1)) * bump((i / PLEATS - at) * 8);
  }

  // A finger or a pointer: the sheet leans to it a little, and the pleats under it part.
  const toward = { on: 0, x: 0, y: 0, dx: 0, dy: 0 }, spot = new Float32Array(knots * 3), base = new Float32Array(3);
  function notice(steps, pointer) {
    const h = steps / HZ, there = pointer ? pointer.on ?? 1 : 0;
    if (there && toward.on < 0.02) { toward.x = pointer.x; toward.y = pointer.y; }
    toward.on += (there - toward.on) * (1 - Math.exp(-h * (there > toward.on ? 7 : 3)));
    if (there) { const k = 1 - Math.exp(-h * 16); toward.x += (pointer.x - toward.x) * k; toward.y += (pointer.y - toward.y) * k; }
    // Where it is, seen from the middle of the sheet, in the sheet's own measure
    const [w, high] = painter.size, unit = painter.unit || 1, m = (RINGS >> 1) + 20, c = painter.cam, x = spine[m * 3], y = spine[m * 3 + 1], z = spine[m * 3 + 2], d = c[3] * x + c[7] * y + c[11] * z + c[15] || 1;
    const dx = (toward.x * w - ((c[0] * x + c[4] * y + c[8] * z + c[12]) / d * 0.5 + 0.5) * w) / unit, dy = (toward.y * high - (0.5 - (c[1] * x + c[5] * y + c[9] * z + c[13]) / d * 0.5) * high) / unit;
    const near = toward.on * Math.exp(-(dx * dx + dy * dy) / 9);
    toward.dx = near * Math.tanh(dx * 1.2); toward.dy = near * Math.tanh(dy * 1.2);
  }
  function touch() {
    if (toward.on < 0.01 || !started) return;
    const c = painter.cam, [w, high] = painter.size, unit = painter.unit, px = toward.x * w, py = toward.y * high;
    let nearest = 1e9;
    for (let f = 2; f < FIELD; f++) for (let i = 0; i < KNOTS; i++) {
      const j = RING[f], o = j * 4, angle = roll.at[j] * (i / PLEATS - 0.5) + frame[2 * RINGS * 4 + o + 3], cs = -Math.cos(angle), sn = Math.sin(angle), r = width[j] * (1 + frame[3 * RINGS * 4 + o + 3] * (i / PLEATS - 0.5)), k = (f * KNOTS + i) * 3;
      for (let h = 0; h < 3; h++) base[h] = frame[o + h] + (frame[RINGS * 4 + o + h] * sn + frame[2 * RINGS * 4 + o + h] * cs) * r;
      const d = c[3] * base[0] + c[7] * base[1] + c[11] * base[2] + c[15];
      spot[k] = ((c[0] * base[0] + c[4] * base[1] + c[8] * base[2] + c[12]) / d * 0.5 + 0.5) * w; spot[k + 1] = (0.5 - (c[1] * base[0] + c[5] * base[1] + c[9] * base[2] + c[13]) / d * 0.5) * high; spot[k + 2] = d;
      if (Math.hypot(spot[k] - px, spot[k + 1] - py) < unit * 0.3 && d < nearest) nearest = d;
    }
    if (nearest > 1e8) return;
    const force = toward.on * (reducedMotion ? 0.4 : 1);
    for (let f = 2; f < FIELD; f++) for (let i = 0; i < KNOTS; i++) {
      const k = f * KNOTS + i, x = (spot[k * 3] - px) / unit, y = (spot[k * 3 + 1] - py) / unit, g = Math.exp(-(x * x + y * y) / 0.1 - Math.max(0, spot[k * 3 + 2] - nearest) * 5) * force;
      if (g < 0.004) continue;
      const l = Math.max(f * KNOTS, k - 1) * 3, r = Math.min(f * KNOTS + PLEATS, k + 1) * 3, tx = spot[r] - spot[l], ty = spot[r + 1] - spot[l + 1], len = Math.hypot(tx, ty) + 1e-3;
      pushA[k] += (x * tx + y * ty) / len * g * 9000;
      // In under the finger: away from the eye, whichever side of the paper that is.
      const j = RING[f], o = j * 4, angle = roll.at[j] * (i / PLEATS - 0.5) + frame[2 * RINGS * 4 + o + 3], out = (frame[RINGS * 4 + o + 2] * Math.sin(angle) - frame[2 * RINGS * 4 + o + 2] * Math.cos(angle));
      pushL[k] -= clamp(out * 2, -1, 1) * g * 38;
    }
  }

  // ---------------------------------------------------------------- folding: from numbers to rings in space

  const frame = new Float32Array(RINGS * 4 * ROWS), net = new Float32Array(knots * 4), spine = new Float32Array(RINGS * 3), axis = new Float32Array(RINGS * 3), stalk = new Float32Array(STALK * 4);
  const t = new Float32Array(3), u = new Float32Array(3), v = new Float32Array(3);   // along the sheet, to its right, to its front
  const tilt = (a, angle) => { const c = Math.cos(angle), s = Math.sin(angle); for (let h = 0; h < 3; h++) { const q = t[h]; t[h] = q * c + a[h] * s; a[h] = a[h] * c - q * s; } };
  const radius = new Float32Array(RINGS), rises = new Float32Array(RINGS), bendF = new Float32Array(RINGS), bendS = new Float32Array(RINGS), CREST = along(s => Math.max(0, s * 2 - 1)), WRAP = rise(0.35, 0.8), RUFFLE = along(s => 0.085 * Math.pow(ease(0.45, 1, s), 1.6)), PETAL = along(s => Math.pow(ease(0.45, 1, s), 1.5)), SOFT = along(s => 0.75 * ease(0.35, 1, s));
  let fastest = 0;

  function fold(steps) {
    const turn = now('turn'), crest = now('crest'), wrap = now('wrap'), petal = now('petal');
    t[0] = 0; t[1] = 1; t[2] = 0; u[0] = Math.cos(turn); u[1] = 0; u[2] = -Math.sin(turn); v[0] = Math.sin(turn); v[1] = 0; v[2] = Math.cos(turn);
    // It hops to a new place rather than sliding there.
    let x = now('x'), z = now('z'), y = 0.09 * (1 - Math.exp(-(whole.v[W.x] ** 2 + whole.v[W.z] ** 2) * 0.12)), wrung = 0; fastest = 0;
    // Never so wide that its pleats are pulled flat.
    for (let j = 0; j < RINGS; j++) { const lim = 7 / roll.at[j], a = width[j] / lim, b = a * a, c = b * b; radius[j] = width[j] * Math.pow(1 + c * c, -0.125); }
    // It can only bend as sharply as it's narrow, or its rings would run through each other. What a ring can't take, the
    // ones below it do, where there's a waist to bend in.
    let overF = 0, overS = 0;
    for (let j = RINGS - 1; j >= 0; j--) {
      const r = radius[j], next = Math.min(j + 1, RINGS - 1), dr = radius[next] - r, da = (radius[next] + r) / 2 * wring.at[next]; rises[j] = Math.sqrt(Math.max(STEP * STEP * 0.02, STEP * STEP - dr * dr - da * da));
      const f = nod.at[j] + toward.dy * 0.10 * B.reach[j] + overF, s = lean.at[j] + toward.dx * 0.17 * B.reach[j] + overS, most = 0.9 * rises[j] / (r + 0.03), x = Math.hypot(f, s) / most, k = Math.pow(1 + x * x * x * x, -0.25);
      bendF[j] = f * k; bendS[j] = s * k; overF = f - bendF[j]; overS = s - bendS[j];
    }
    for (let j = 0; j < RINGS; j++) {
      const s = UP[j], front = bendF[j], side = bendS[j], o = j * 4;
      tilt(v, front / 2); tilt(u, side / 2); wrung += wring.at[j];
      const r = radius[j], a = Math.max(0, j - 1), b = Math.min(RINGS - 1, j + 1), full = roll.at[j], half = full / SIDES / 2, chord = 2 * r * Math.sin(half);
      const depth = Math.min(0.93 * r, Math.sqrt(Math.max(1e-6, EDGE * EDGE - chord * chord)) * 0.49), flow = clamp((radius[b] - radius[a]) / ((b - a) * STEP), -0.97, 0.97);
      // How far two layers of it have to stay apart, pleats and all, where the sheet goes round more than once
      const clear = (2.3 * depth + 0.012 + 1.6 * RUFFLE[j]) * full / TAU * ease(0, 0.35, full - TAU);
      let k = o; frame[k] = x; frame[k + 1] = y; frame[k + 2] = z; frame[k + 3] = r;
      k += RINGS * 4; frame[k] = u[0]; frame[k + 1] = u[1]; frame[k + 2] = u[2]; frame[k + 3] = full;
      k += RINGS * 4; frame[k] = v[0]; frame[k + 1] = v[1]; frame[k + 2] = v[2]; frame[k + 3] = wrung;
      k += RINGS * 4; frame[k] = depth; frame[k + 1] = flow; frame[k + 2] = crest * CREST[j]; frame[k + 3] = wrap * WRAP[j];
      k += RINGS * 4; frame[k] = RUFFLE[j]; frame[k + 1] = petal * PETAL[j] * (1 - ease(0, 0.4, -flow)); frame[k + 2] = SOFT[j]; frame[k + 3] = clear;
      k += RINGS * 4; for (let h = 0; h < 3; h++) frame[k + h] = (v[h] * front + u[h] * side) / rises[j];
      k += RINGS * 4; frame[k] = (roll.at[b] - roll.at[a]) / ((b - a) * STEP); frame[k + 1] = wring.at[j] / STEP;
      const q = j * 3; fastest = Math.max(fastest, Math.hypot(x - spine[q], y - spine[q + 1], z - spine[q + 2]) + Math.abs(wide.v[j]) * steps / HZ);
      spine[q] = x; spine[q + 1] = y; spine[q + 2] = z; axis[q] = t[0]; axis[q + 1] = t[1]; axis[q + 2] = t[2];
      tilt(v, front / 2); tilt(u, side / 2);
      // Whatever paper goes outwards or around doesn't go up.
      x += t[0] * rises[j]; y = Math.max(0, y + t[1] * rises[j]); z += t[2] * rises[j];
    }
    // The stalk it stands on, for the rim to go around: its middle and its width at a few heights
    for (let n = 0, j = 0; n < STALK; n++) {
      const h = n / (STALK - 1) * 0.9; while (j < RINGS * 0.42 && spine[j * 3 + 1] < h) j++;
      const over = spine[j * 3 + 1] < h - 0.02; stalk[n * 4] = spine[j * 3]; stalk[n * 4 + 1] = spine[j * 3 + 2]; stalk[n * 4 + 2] = over ? 0 : radius[j] + frame[3 * RINGS * 4 + j * 4];
    }
    for (let f = 0; f < FIELD; f++) {
      const j = RING[f], pitch = roll.at[j] / PLEATS, chord = 2 * radius[j] * Math.sin(pitch / 4), free = Math.max(EDGE * EDGE * 0.06, EDGE * EDGE - chord * chord);
      for (let i = 0; i < KNOTS; i++) {
        const k = f * KNOTS + i, l = i ? k - 1 : k, r = i < PLEATS ? k + 1 : k, open = 1 + clamp((apart[r] - apart[l]) / (r - l || 1), -0.8, 2.5), rest = Math.max(EDGE * EDGE * 0.03, EDGE * EDGE - chord * chord * open * open);
        net[k * 4] = apart[k] * pitch; net[k * 4 + 1] = lift[k]; net[k * 4 + 2] = 1 - Math.sqrt(rest / free);
        if (f > 1) fastest = Math.max(fastest, Math.abs(liftV[k]) * steps / HZ);
      }
    }
  }

  // ---------------------------------------------------------------- words, as slips of paper

  // They leave in file, one with each syllable, and rise. Scattered or falling ones look like something breaking, and
  // ones that fly in while you speak look, for a moment, like it is the one talking. The air carries them: they slow
  // down, drift, rock, and bend with it.
  const slips = Array.from({ length: SLIPS }, () => ({ age: 9, life: 1, seed: 0, at: new Float32Array(3), v: new Float32Array(3), l: new Float32Array(3), rock: 0, rockV: 0 }));
  const sent = new Float32Array(SLIPS * 16);
  let made = 0, brewing = 0, wasLoud = 0, slipCount = 0;

  function speakUp(steps) {
    const h = 1 / HZ, m = (RINGS - 1) * 3, slow = reducedMotion ? 0.55 : 1;
    const loud = state === 'speaking' ? shout() : 0, rising = loud > wasLoud + 0.002; wasLoud = loud;
    brewing += steps * h * slow;
    if (loud > 0.12 && radius[RINGS - 1] > 0.42 && (brewing > 0.30 || (brewing > 0.15 && rising && loud > 0.35))) {
      brewing = 0;
      const slip = slips[made % SLIPS], n = slip.seed = ++made; slip.age = 0; slip.life = (2.1 + 0.5 * hash(n)) / slow; slip.rock = 0.7 * (hash(n + 0.3) - 0.5); slip.rockV = 0;
      for (let k = 0; k < 3; k++) { slip.at[k] = spine[m + k] - axis[m + k] * 0.42 + (hash(n + k * 0.17) - 0.5) * 0.10; slip.v[k] = axis[m + k] * (2.3 + 0.4 * loud) * slow; slip.l[k] = axis[m + k]; }
    }
    slipCount = 0;
    for (const slip of slips) {
      if (slip.age >= slip.life) continue;
      const { at, v: go, l, seed } = slip;
      for (let n = 0; n < steps; n++) {
        slip.age += h;
        // Out of the mouth at first, then up and over to you, on air that isn't quite still.
        const u_ = slip.age / slip.life, jet = Math.exp(-slip.age * 3.2) * 2.4 * slow, a = slip.age * 2.1 + seed * 2.4, gust = 0.22 * slow, carry = (2.6 + 1.1 * Math.sin(a * 1.9)) * h;
        go[0] += (axis[m] * (jet + 0.30 * slow) + 0.10 * slow + gust * Math.sin(a) - go[0]) * carry; go[1] += (axis[m + 1] * (jet + 0.30 * slow) + (0.62 + 0.25 * u_) * slow + gust * 0.5 * Math.sin(a * 1.7 + 1) - go[1]) * carry; go[2] += (axis[m + 2] * (jet + 0.30 * slow) + 0.55 * slow + gust * 0.6 * Math.cos(a * 0.8) - go[2]) * carry;
        slip.rockV += (-(slip.rock - 0.42 * Math.sin(a * 1.3)) * 30 - slip.rockV * 3.2) * h; slip.rock += slip.rockV * h;
        for (let k = 0; k < 3; k++) { at[k] += go[k] * h; l[k] += (go[k] - l[k]) * h * 5; }
      }
      const q = slip.age / slip.life, size = 0.135 * (0.85 + 0.3 * hash(seed + 0.9)) * ease(0, 0.22, slip.age) * (1 - ease(0.80, 1, q)); if (size < 0.004) continue;
      // It flies along its crease with its flat side to you, and rocks.
      let nx = l[0], ny = l[1], nz = l[2]; const s = 1 / (Math.hypot(nx, ny, nz) + 1e-6); nx *= s; ny *= s; nz *= s;
      let ex = EYE[0] - at[0], ey = EYE[1] - at[1], ez = EYE[2] - at[2], wx = ny * ez - nz * ey, wy = nz * ex - nx * ez, wz = nx * ey - ny * ex; const ws = 1 / (Math.hypot(wx, wy, wz) + 1e-6); wx *= ws; wy *= ws; wz *= ws;
      const kx = wy * nz - wz * ny, ky = wz * nx - wx * nz, kz = wx * ny - wy * nx, cs = Math.cos(slip.rock), sn = Math.sin(slip.rock), o = slipCount++ * 16;
      const speed = Math.hypot(go[0], go[1], go[2]), flutter = Math.sin(slip.age * 7 + seed);
      sent.set([at[0], at[1], at[2], size, nx, ny, nz, 0.15 + 0.55 * hash(seed + 0.3), wx * cs + kx * sn, wy * cs + ky * sn, wz * cs + kz * sn, 0.15 + 0.55 * hash(seed - 0.3), 0.42 + 0.05 * flutter, 0.14 * speed - 0.28 + 0.16 * flutter, seed, 0.17 * Math.sin(slip.age * 3.7 + seed * 1.7)], o);
    }
  }

  // ---------------------------------------------------------------- light

  const light = {
    at: [0, 1, 0], wide: 1.6, keyLamp: { from: [0, 0, 0], to: [0, 0, 0], color: [0, 0, 0], radius: 0.55, edge: 0.9095 }, backLamp: { from: [3.1, 3.6, -3.3], to: [0, 0, 0], color: [0, 0, 0], radius: 0.35, edge: 0.9285 },
    bulbs: new Float32Array(21), ember: new Float32Array(21), foot: [0, 0, 0.3], airColor: [0, 0, 0], airSlip: [0, 0, 0], coal: [0, 0, 0], coalTo: [0, -1, 0], coalColor: [0, 0, 0],
    key: 0, rim: 0, fill: 0, wall: 0, air: 1, spill: 0, ev: 1, thin: 0.3, satin: 1,
  };
  function shine() {
    let x = 0, y = 0, z = 0, n = 0; for (let j = 0; j < RINGS; j += 8) { x += spine[j * 3]; y += spine[j * 3 + 1]; z += spine[j * 3 + 2]; n++; } x /= n; y /= n; z /= n;
    const m = (RINGS - 1) * 3, side = now('side'), key = now('key'), back = now('back');
    // The box around the sheet: what the lights have to look at
    let across = 0;
    for (let h = 0; h < 3; h++) {
      let lo = 9, hi = -9; for (let j = 3; j < RINGS; j += 4) { const out = (radius[j] * (1 + 0.5 * frame[(3 * RINGS + j) * 4 + 3]) + 0.06) * Math.sqrt(Math.max(0, 1 - axis[j * 3 + h] ** 2)) + 0.14 * UP[j], at = spine[j * 3 + h]; lo = Math.min(lo, at - out); hi = Math.max(hi, at + out); }
      light.at[h] = (lo + hi) / 2; across += (hi - lo) ** 2;
    }
    light.wide = clamp(Math.sqrt(across) / 2, 0.9, 2.1);
    const { keyLamp, backLamp } = light; keyLamp.from[0] = -5.2 + 0.6 * side; keyLamp.from[1] = 4.5 + 0.4 * side; keyLamp.from[2] = 4.7 + 0.9 * side; keyLamp.to[0] = x * 0.6; keyLamp.to[1] = 0.95; keyLamp.to[2] = z * 0.5;
    backLamp.to[0] = x + 0.25; backLamp.to[1] = 1.35; backLamp.to[2] = z;
    for (let h = 0; h < 3; h++) { keyLamp.color[h] = key * [0.98, 0.784, 0.568][h] / (2 * TAU); backLamp.color[h] = back * [1, 0.74, 0.50][h] / (2 * TAU); }
    const glow = Math.max(0, now('glow') + 1.8 * talks * Math.max(0, level) + 0.8 * hears * held), spot = now('spot');
    for (let k = 0; k < 7; k++) {
      const j = Math.round(clamp(spot + (k - 3) * 0.075, 0.12, 0.97) * (RINGS - 1)), w = glow * Math.exp(-(((k - 3) / 2.2) ** 2)) / 3.2 / (2 * TAU);
      for (let h = 0; h < 3; h++) { light.bulbs[k * 3 + h] = spine[j * 3 + h]; light.ember[k * 3 + h] = w * [1, 0.40, 0.15][h]; }
    }
    // How much of each of those small lamps gets to a ring, past the narrowest place on the way
    for (let k = 0; k < 7; k++) {
      const from = Math.round(clamp(spot + (k - 3) * 0.075, 0.12, 0.97) * (RINGS - 1)), o = (7 + (k >> 2)) * RINGS * 4 + (k & 3);
      for (const way of [-1, 1]) for (let j = from, least = 9; j >= 0 && j < RINGS; j += way) {
        least = Math.min(least, radius[j] - 0.6 * frame[(3 * RINGS + j) * 4]); const x = least / (0.05 + 0.42 * Math.abs(j - from) * STEP); frame[o + j * 4] = x > 1 ? 1 : x * x;
      }
    }
    light.key = key; light.rim = now('rim'); light.fill = now('fill'); light.wall = now('wall'); light.ev = now('ev'); light.thin = now('thin'); light.satin = now('satin');
    light.foot[0] = spine[0]; light.foot[1] = spine[2]; light.foot[2] = radius[0] + 0.06;
    const j = Math.round(clamp(spot, 0.12, 0.9) * (RINGS - 1)) * 3, open = clamp((TAU - roll.at[RINGS - 1]) / 2.5, 0, 1), spill = Math.max(0, glow - 1.6) * (2.4 + 0.6 * drowsy) / (2 * TAU);
    for (let h = 0; h < 3; h++) { light.coal[h] = spine[j + h] + axis[m + h] * 0.20; light.coalTo[h] = axis[m + h] * 0.5 - (h === 1 ? 1 : 0); light.coalColor[h] = spill * [1, 0.37, 0.05][h]; }
    light.spill = glow * (0.02 + 0.035 * drowsy) * open;
    const air = [0.031, 0.039, 0.036], fill = light.fill * 0.0041; for (let h = 0; h < 3; h++) { light.airColor[h] = air[h] + fill * 0.55; light.airSlip[h] = air[h] * 2 + fill + light.rim * 0.0014 * [0.9, 0.95, 0.92][h] + key * [0.00005, 0.00004, 0.00003][h]; }
  }

  const scene = { rings: frame, field: net, stalk, slips: sent, slipCount: 0, light, scale: 1, fresh: true, busy: true };
  let skipped = true;

  return {
    resize: painter.resize,
    // `time` and `dt` in seconds. `input` says what it's doing and how loud the voices are, and may say where a pointer
    // is (0 to 1 across and down), how fine to draw (`scale`, 1: every point of the screen, and `most`, what that may come to)
    // and to be `lean` with light.
    // Answers how far anything moved, in points of the screen.
    frame(time, dt, input) {
      dt = Math.min(dt, 0.1); clock += dt; due += dt * HZ; const steps = Math.floor(due); due -= steps;
      state = STATES.includes(input.state) ? input.state : 'ready';
      breath = 0.6 * Math.sin(clock * (state === 'asleep' ? 0.9 : 1.5)) + 0.4 * wander(clock * 0.4, 1);
      if (!started) { const k = STATES.indexOf(state); mood[k] = 1; for (let i = 0; i < PAST; i++) moods[i * 6 + k] = 1; turnLate = openLate = 0.06; }
      if (steps) {
        idle += ((state === 'ready') - idle) * Math.min(1, dt * 2);
        listen(steps, input); change(steps); weigh();
        if (!started) { for (const c of [...channels, whole]) c.at.set(c.to); }
        settle(steps); breathe(); notice(steps, input.pointer); push(steps); fold(steps); speakUp(steps); started = true;
      }
      if (input.draw === false) { skipped = true; return 0; }
      shine(); scene.slipCount = slipCount; scene.scale = input.scale ?? 1; scene.most = Math.max(scene.scale, input.most ?? 1); scene.lean = input.lean; scene.dt = dt; scene.busy = state === 'hearing' || state === 'speaking' || state === 'thinking' || fastest > 0.004; scene.fresh = skipped;
      if (painter.draw(scene)) skipped = false;
      return fastest * painter.unit;
    },
    soft: painter.soft, get unit() { return painter.unit; }, get chip() { return painter.chip; }, drawn: painter.drawn,
    destroy: painter.destroy,
    painter, rings: frame, net,
  };
}
