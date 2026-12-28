// ?source=sample : the arcade with nobody's data and no model. The house games are real and can be
// played; the family's games are made up and borrow a house game's frame. A pretend build goes through
// every stage in about a minute, crash and mend included.
//   &build=quiet | away | failed    start with a build frozen in that state
//   &games=60                       fill the room, to see that a full one is no slower
import { palettes } from '/sprites.js';
import { me } from './api.js';
import { byImportance, readCode } from './draw/cast.js';

const query = new URLSearchParams(location.search),
  DAY = 24 * 3_600_000,
  began = Date.now();
const wait = (ms) => new Promise((r) => setTimeout(r, ms)),
  copy = (v) => structuredClone(v);

const FAMILY = [
  {
    title: 'Goat on Lava Moons',
    how: 'The moons melt while you stand on them.',
    maker: 'Mia',
    colors: 'lava',
    controls: 'tap',
    view: 'tall',
    backdrop: 'cave',
    cast: ['goat', 'lava', 'star'],
    ago: 0.1,
  },
  {
    title: "Night Bus to Grandma's",
    how: 'Steer the bus. Pick everyone up before bedtime.',
    maker: 'Ana',
    colors: 'city',
    controls: 'steer',
    view: 'wide',
    backdrop: 'city',
    cast: ['bus', 'house', 'person', 'moon'],
    ago: 1,
    board: [
      ['Grandpa Joe', 640],
      ['Ana', 520],
      ['Leo', 410],
    ],
  },
  {
    title: 'Otter Post',
    parent: 'night-post',
    how: 'Carry the letters up before the tide comes in.',
    maker: 'Leo',
    colors: 'ocean',
    controls: 'stick',
    view: 'tall',
    backdrop: 'sea',
    cast: ['otter', 'letter', 'wave', 'crate'],
    ago: 3,
    board: [
      ['Leo', 210],
      ['Mia', 187],
      ['Ana', 90],
    ],
  },
  {
    title: 'Soup Tennis',
    how: 'Pull back and let go. Mind the bowl.',
    maker: 'Grandpa Joe',
    colors: 'kitchen',
    controls: 'drag',
    view: 'square',
    backdrop: 'kitchen',
    cast: ['pan', 'pizza', 'frog'],
    ago: 8,
    board: [
      ['Mia', 31],
      ['Grandpa Joe', 30],
    ],
  },
  {
    title: 'Hedgehog Express',
    how: 'Swipe to change lanes. Keep the pizza dry.',
    maker: 'Mia',
    colors: 'night',
    controls: 'swipe',
    view: 'tall',
    backdrop: 'city',
    cast: ['hedgehog', 'pizza', 'umbrella', 'puddle', 'car'],
    ago: 15,
    board: [
      ['Leo', 1420],
      ['Mia', 1310],
      ['Ana', 800],
      ['Grandpa Joe', 95],
    ],
  },
];
const PLATES = {
  Mia: [
    { c: 0, p: [120, 800, 40, 480, 80, 240, 120, 400, 170, 240, 200, 480, 120, 800] },
    { c: 4, p: [320, 800, 340, 280, 400, 600, 460, 280, 480, 800] },
    { c: 4, p: [550, 480, 550, 800] },
    { c: 4, p: [700, 520, 640, 500, 620, 680, 680, 800, 710, 700, 712, 480, 716, 810] },
    { c: 2, p: [840, 840, 840, 480, 800, 300, 840, 220, 890, 300, 840, 480] },
  ],
  Leo: [
    { c: 1, p: [60, 720, 70, 420, 130, 300, 190, 420, 200, 720] },
    { c: 0, p: [340, 240, 370, 480, 430, 500, 380, 640, 400, 880, 340, 740, 280, 880, 300, 640, 250, 500, 310, 480, 340, 240] },
    { c: 4, p: [560, 240, 560, 800, 640, 800] },
    { c: 4, p: [690, 620, 750, 610, 740, 480, 690, 520, 690, 740, 760, 800] },
    { c: 4, p: [820, 500, 800, 700, 850, 820, 890, 680, 860, 500, 820, 500] },
  ],
};
const STANDBY = [
  {
    id: 'goat',
    title: 'Goat on the Moons',
    how: 'Tap to jump to the next moon.',
    view: 'tall',
    controls: 'tap',
    colors: palettes.dusk,
    reel: null,
  },
];
const SCORES = {
  'frog-choir': [
    ['Ana', 21400],
    ['Mia', 18950],
    ['Leo', 9720],
    ['Grandpa Joe', 1310],
  ],
  'moth-season': [
    ['Grandpa Joe', 6310],
    ['Mia', 4290],
  ],
  'mouse-overboard': [
    ['Leo', 1204],
    ['Ana', 1120],
    ['Mia', 868],
  ],
  'night-post': [
    ['Mia', 1840],
    ['Leo', 1622],
    ['Ana', 990],
  ],
  rattlepan: [['Mia', 31250]],
};

const games = [],
  boards = new Map(),
  jobs = new Map(),
  texts = new Map(),
  took = [312, 244, 188, 356, 201];
let ears = [],
  ready = null;
const tell = (type, data) => ears.forEach((fn) => fn(type, copy(data)));
const top = (g) => {
  const b = boards.get(g.id)?.[0];
  return { ...copy(g), top: b ? { name: b.name, score: b.score } : null };
};

/** The house games from the server, so their frames are real, and the made-up family round them. */
const open = () =>
  (ready ??= (async () => {
    let house = STANDBY;
    try {
      const r = await (await fetch('/api/shelf')).json();
      const all = r.games.filter((g) => g.house);
      if (all.length) house = all;
    } catch {}
    const lend = (view) => (house.find((g) => g.view === view) ?? house[0]).id,
      many = Number(query.get('games')) || 0,
      names = Object.keys(palettes);
    const family = [...FAMILY];
    for (let i = family.length; i + house.length < many; i++) {
      const f = FAMILY[i % FAMILY.length];
      family.push({ ...f, title: `${f.title} ${i}`, colors: names[i % names.length], ago: 15 + i, board: i % 3 ? f.board : undefined });
    }
    family.forEach((f, i) => {
      const { ago, board, colors, parent, ...g } = f,
        id = `s${i}`;
      games.push({
        ...g,
        id,
        run: lend(f.view),
        colors: palettes[colors],
        parent: house.some((h) => h.id === parent) ? parent : null,
        request: g.how,
        made: began - ago * DAY,
        plays: 3,
        house: false,
        reel: null,
        plate: PLATES[f.maker] ?? null,
        device: f.maker === 'Mia' ? me.shown : '', // here you're Mia
        secs: [312, 244, 188, 356, 201][i % 5],
      });
      if (board)
        boards.set(
          id,
          board.map(([name, score]) => ({ name, score, at: began - DAY })),
        );
    });
    house.forEach((g) => {
      games.push({ ...g, top: undefined });
      if (SCORES[g.id])
        boards.set(
          g.id,
          SCORES[g.id].map(([name, score]) => ({ name, score, at: began - DAY })),
        );
    });
    const freeze = query.get('build');
    if (freeze) frozen(freeze);
  })());

/* ---------- a build that isn't one ---------- */
const PLAN = {
  title: 'Slice of the Night',
  how: 'Swipe to change lanes. Keep the pizza dry.',
  view: 'tall',
  controls: 'swipe',
  button: '',
  colors: 'night',
  backdrop: 'city',
  music: 'sneaky',
  look: 'flat',
  cast: [
    ['hedgehog', 'hero'],
    ['pizza', 'thing'],
    ['umbrella', 'prize'],
    ['puddle', 'foe'],
    ['car', 'foe'],
  ].map(([n, job]) => ({ what: n, sprite: n, job })),
  twist: 'the pizza gets wet',
};
const newJob = (o) => ({
  id: `b${Date.now().toString(36)}${jobs.size}`,
  kind: o.parent ? 'change' : 'new',
  request: o.request || 'Mend it',
  parent: o.parent ?? null,
  maker: o.maker,
  device: o.device ?? me.shown,
  state: 'queued',
  mends: 0,
  made: Date.now(),
  began: null,
  ended: null,
  stage: Date.now(),
  plan: null,
  trouble: [],
  game: null,
  plate: null,
  note: null,
  place: 2,
  line: 3,
  heard: null,
  reading: null,
  tried: false,
});
const go = (j, state, more = {}) => {
  if (jobs.get(j.id)?.state === 'stopped') throw new Error('stopped');
  Object.assign(j, { state, stage: Date.now() }, more);
  jobs.set(j.id, j);
  tell('job', j);
};

async function pretend(j) {
  try {
    const like = games.find((g) => g.house && g.view === 'tall') ?? games.at(-1);
    let code = '';
    try {
      code = (await (await fetch(`/api/games/${like.id}/code`)).json()).code;
    } catch {
      code = "game({ title: 'Slice of the Night' })\nsprite('hedgehog', 0, 0, 40)\n".repeat(30);
    }
    // The code is a real game's, under a name and in colours of its own; the plan is read back out of it.
    const title = j.parent ? 'Something Else Again' : 'After Dark',
      told = readCode(code),
      lead = byImportance(told.cast, told.title)[0];
    code = code.replace(/title: *(['"]).*?\1/, `title: '${title}'`).replace(/colors: *(['"]).*?\1/, "colors: 'night'");
    const plan = {
      ...PLAN,
      title,
      how: like.how,
      view: like.view,
      controls: like.controls,
      backdrop: told.backdrop ?? 'stars',
      cast: told.cast.map((n) => ({ what: n, sprite: n, job: n === lead ? 'hero' : 'thing' })),
    };
    await wait(4500);
    go(j, 'queued', { place: 1 });
    await wait(2500);
    go(j, 'thinking', { began: Date.now(), reading: 0 });
    for (let i = 1; i < 6; i++) {
      await wait(350);
      go(j, 'thinking', { stage: j.stage, reading: i / 6 });
    }
    await wait(1600);
    j.reading = null;
    j.heard = Date.now();
    j.plan = plan;
    tell('job', j);
    await wait(3500);
    go(j, 'writing');
    let text = '';
    const words = `Here it is.

\`\`\`js
${code}
\`\`\`
`;
    for (let i = 0, step = Math.ceil(words.length / 170); i < words.length; i += step) {
      await wait(120);
      if (jobs.get(j.id).state === 'stopped') return;
      const add = words.slice(i, i + step);
      text += add;
      texts.set(j.id, text);
      j.heard = Date.now();
      tell('text', { id: j.id, add });
    }
    go(j, 'trying', { tried: true });
    await wait(5000);
    j.trouble = [
      {
        round: 0,
        problems: [{ kind: 'crash', message: "TypeError: Cannot read properties of undefined (reading 'y')", line: 47, at: 6.2 }],
      },
    ];
    go(j, 'mending', { mends: 1, tried: false, heard: Date.now() });
    await wait(1800);
    const fix =
      'The pizza was used before it was baked.\n<<<<<<< OLD\n  pizza.y += speed * dt\n=======\n  if (pizza) pizza.y += speed * dt\n>>>>>>> NEW\n';
    for (let i = 0; i < fix.length; i += 5) {
      await wait(90);
      j.heard = Date.now();
      tell('text', { id: j.id, add: fix.slice(i, i + 5) });
    }
    go(j, 'trying', { tried: true });
    await wait(4500);
    const g = {
      id: `n${games.length}`,
      run: like.id,
      title: plan.title,
      how: plan.how,
      view: plan.view,
      controls: plan.controls,
      colors: palettes.night,
      maker: j.maker,
      device: j.device,
      parent: j.parent,
      request: j.request,
      made: Date.now(),
      plays: 0,
      house: false,
      reel: null,
      plate: j.plate,
      secs: Math.round((Date.now() - j.began) / 1000),
      cast: byImportance(told.cast, plan.title).slice(0, 6),
      backdrop: plan.backdrop,
    };
    games.unshift(g);
    go(j, 'ready', { game: g.id, ended: Date.now() });
    tell('shelf', { game: g.id });
  } catch {}
}
function frozen(kind) {
  const at = Date.now(),
    j = newJob({ request: 'a hedgehog that delivers pizza on roller skates, at night, in the rain', maker: 'Mia' });
  j.id = 'frozen';
  j.made = at - 170_000;
  j.began = at - 161_000;
  j.stage = at - 60_000;
  j.place = j.line = 1;
  if (kind === 'quiet') Object.assign(j, { state: 'writing', plan: PLAN, heard: at - 40_000 });
  if (kind === 'away') Object.assign(j, { note: 'away', began: null });
  if (kind === 'failed')
    Object.assign(j, {
      state: 'failed',
      mends: 3,
      ended: at,
      plan: PLAN,
      trouble: [
        {
          round: 3,
          problems: [{ kind: 'crash', message: "TypeError: Cannot read properties of undefined (reading 'y')", line: 47, at: 6.2 }],
        },
      ],
    });
  jobs.set(j.id, j);
}

const at = (id) => {
  const g = games.find((x) => x.id === id);
  if (!g) throw Object.assign(new Error('No such game.'), { status: 404 });
  return g;
};
const job = (id) => {
  const j = jobs.get(id);
  if (!j) throw Object.assign(new Error('No such build.'), { status: 404 });
  return j;
};
export const sample = {
  shelf: async () => {
    await open();
    return {
      games: games.map(top),
      jobs: [...jobs.values()].map(copy),
      names: ['Mia', 'Leo', 'Grandpa Joe', 'Ana'],
      took,
      model: { here: query.get('build') !== 'away', name: 'sample' },
    };
  },
  game: async (id) => {
    await open();
    const g = at(id),
      from = games.find((x) => x.id === g.parent);
    return {
      ...top(g),
      board: copy(boards.get(id) ?? []),
      from: from ? top(from) : null,
      made_from_it: games.filter((x) => x.parent === id).map(top),
    };
  },
  played: async () => ({}),
  takeDown: async (id) => {
    games.splice(games.indexOf(at(id)), 1);
    tell('shelf', { game: id });
  },
  score: async (id, name, score) => {
    const all = boards.get(id) ?? [],
      old = all.find((s) => s.name === name);
    if (!old) all.push({ name, score, at: Date.now() });
    else if (score > old.score) old.score = score;
    all.sort((a, b) => b.score - a.score);
    boards.set(id, all);
    tell('shelf', { game: id });
    return { board: copy(all.slice(0, 10)) };
  },
  build: async (id) => {
    await open();
    return { ...copy(job(id)), text: texts.get(id) ?? '' };
  },
  make: async (o) => {
    await open();
    const j = newJob(o);
    jobs.set(j.id, j);
    tell('job', j);
    pretend(j);
    return copy(j);
  },
  stop: async (id) => {
    const j = job(id);
    Object.assign(j, { state: 'stopped', ended: Date.now() });
    tell('job', j);
    return copy(j);
  },
  plate: async (id, plate) => {
    job(id).plate = plate;
    return {};
  },
  claim: async () => {
    throw new Error('Nothing to try.');
  },
  alive: async () => ({}),
  report: async () => ({}),
  listen(on) {
    ears.push(on);
    open().then(() => on('hello', { jobs: [...jobs.values()].map(copy) }));
    return () => {
      ears = ears.filter((f) => f !== on);
    };
  },
};
