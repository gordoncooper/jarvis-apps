// The arcade as two people meet it, in a real browser against the real server: Mia on a phone, Leo at a big screen.
//   node test/browser.mjs [folder for pictures]        needs Playwright, and Bun on the path (or BUN=<bun>)
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
const playwright = createRequire(import.meta.url)('playwright'); // found through NODE_PATH too, which import isn't

const shots = process.argv[2],
  dir = mkdtempSync(path.join(tmpdir(), 'arcade-')),
  port = 20000 + Math.floor(Math.random() * 20000),
  base = `http://localhost:${port}`,
  bun = process.env.BUN ?? 'bun',
  here = import.meta.dirname,
  wait = (ms) => new Promise((r) => setTimeout(r, ms));
if (shots) mkdirSync(shots, { recursive: true });
const mind = (more = {}) =>
  spawn(bun, [path.join(here, 'standin.ts'), String(port + 1)], { env: { ...process.env, PACE: '6', ...more }, stdio: 'ignore' });
let model = mind();
const server = spawn(bun, ['--smol', path.join(here, '../src/server.ts')], {
  env: { ...process.env, PORT: port, DATA_DIR: dir, MODEL_URL: `http://localhost:${port + 1}` },
  stdio: ['ignore', 'ignore', 'inherit'],
});
for (let i = 0; i < 100; i++) {
  try {
    if ((await fetch(`${base}/healthz`)).ok) break;
  } catch {}
  await wait(50);
}

let bad = 0;
const check = (what, ok, more = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ` ${more}`}`);
  if (!ok) bad++;
};
const errors = [],
  asked = new Set(),
  browser = await playwright.chromium.launch();
async function person(name, options, before) {
  const c = await browser.newContext(options);
  if (before) await c.addInitScript(before);
  const p = await c.newPage();
  p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  p.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  p.on('request', (r) => asked.add(new URL(r.url()).host || r.url().slice(0, 20)));
  const seen = (q, ms = 15_000) =>
    p
      .locator(q)
      .first()
      .waitFor({ state: 'visible', timeout: ms })
      .then(
        () => true,
        () => false,
      );
  const shot = (n) => (shots ? p.screenshot({ path: path.join(shots, `${n}.png`) }) : null);
  const go = async (hash) => {
    await p.goto(`${base}/${hash}`);
    await wait(400);
  };
  return {
    p,
    seen,
    shot,
    go,
    text: (q) =>
      p
        .locator(q)
        .first()
        .innerText()
        .catch(() => ''),
    api: (f, ...a) => p.evaluate(([s, a]) => import('/api.js').then(({ api }) => api[s](...a)), [f, a]),
  };
}
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 },
  BIG = { viewport: { width: 1920, height: 1080 } };

try {
  const mia = await person('Mia', PHONE),
    leo = await person('Leo', BIG);
  const say = async (who, words, name) => {
    await who.go('#/make');
    await who.p.locator('textarea').fill(words);
    if (name) {
      if (!(await who.p.locator('[name=newname]').isVisible())) await who.p.locator('[name=who][value=""]').click();
      await who.p.locator('[name=newname]').fill(name);
    }
    await who.p.getByRole('button', { name: 'Build it' }).click();
    await who.p.waitForURL(/#\/build\//);
    return who.p.url().split('/').pop();
  };

  /* the first visit */
  await mia.go('');
  check('the shelf has the house six on the first visit', await mia.seen('text=The Frog Choir'));
  await mia.shot('shelf-phone');
  await leo.go('');
  await wait(1500);
  await leo.shot('shelf-big');

  /* making one, with a slip in it */
  const id = await say(mia, 'a broken goat that jumps between moons', 'Mia');
  check('an order goes to the bench, and says who it is for', await mia.seen('text=for Mia'));
  check('it is written while you watch', await mia.seen('h1:has-text("Writing the game")'));
  await wait(900);
  await mia.shot('making-phone');
  await leo.go(`#/build/${id}`);
  await wait(700);
  await leo.shot('making-big');
  check('a crash is mended, and it works', await mia.seen('h1:has-text("It works")', 30_000));
  await mia.shot('ready-phone');
  const made = (await mia.api('build', id)).game,
    job = await mia.api('build', id);
  check(
    'one mend, for the crash the robot found',
    job.mends === 1 && /goat|undefined/.test(job.trouble[0].problems[0].message),
    JSON.stringify(job.trouble),
  );

  /* playing it */
  const score = async (g, n) => (await mia.api('game', g)).board.find((s) => s.name === n)?.score;
  await mia.p.getByRole('link', { name: 'Play it first' }).click();
  await mia.seen('iframe');
  await wait(900);
  await mia.shot('title-phone');
  await mia.p.touchscreen.tap(195, 600);
  for (let i = 0; i < 9; i++) {
    await wait(380);
    await mia.p.touchscreen.tap(195, 600);
  }
  await mia.shot('play-phone');
  check('a play ends by itself, and the board slides in', await mia.seen('.board', 40_000));
  await wait(700);
  await mia.shot('over-phone');
  check('she was named when she ordered, so nobody asks again', !(await mia.p.locator('.ask-name').isVisible()));
  const first = await score(made, 'Mia');
  check('her score is kept', first > 0, String(first));
  await mia.p.evaluate(() => (document.querySelector('iframe').mark = 1));
  await mia.p.getByRole('button', { name: 'Again' }).tap();
  await wait(500);
  check(
    'Again starts at once, in the same frame',
    await mia.p.evaluate(() => document.querySelector('iframe')?.mark === 1 && !document.querySelector('.board')),
  );

  /* somebody else, on another screen, with a keyboard */
  await leo.go(`#/game/${made}`);
  check('Leo sees whom to beat', (await leo.text('main')).includes('Mia'), await leo.text('main'));
  await leo.p.getByRole('link', { name: 'Play', exact: true }).click();
  await leo.seen('iframe');
  await wait(1000);
  check('and it stands over his game', (await leo.text('.beat')).includes('Mia'), await leo.text('.beat'));
  await leo.p.keyboard.press('Space');
  for (let i = 0; i < 12; i++) {
    await wait(420);
    await leo.p.keyboard.press('Space');
  }
  await leo.shot('play-big');
  await leo.seen('.board', 40_000);
  await wait(700);
  const worth = Number((await leo.text('.got')).replace(/\D/g, ''));
  if (worth) {
    check('a new face is asked for a name, once', await leo.seen('.ask-name'));
    await leo.shot('name-big');
    const box = leo.p.locator('.ask-name [name=who][value=""]');
    if (await box.count()) await box.click();
    await leo.p.locator('.ask-name [name=newname]').fill('Leo');
    await leo.p.locator('.ask-name button[type=submit]').click();
    await wait(600);
    check('and the score he made before that is his', (await score(made, 'Leo')) === worth, `${await score(made, 'Leo')} ${worth}`);
  } else console.log('--   Leo scored nothing, so nobody asked his name');
  await wait(400);
  await leo.shot('over-big');
  const best = (await leo.api('game', made)).board[0];
  check(
    "the cabinet's sign and the frame agree on who is ahead",
    (await leo.text('.board .through')).replace(/\s+/g, '').includes(`Top:${best.name}${await leo.p.evaluate((score) => score.toLocaleString(), best.score)}`),
    `${JSON.stringify(best)} ${(await leo.text('.board .through')).replace(/\s+/g, ' ')}`,
  );
  await leo.p.keyboard.press('Enter');
  await wait(500);
  check('Enter is Again', !(await leo.p.locator('.board').count()));

  /* changing it */
  await leo.go(`#/change/${made}`);
  await leo.p.locator('textarea').fill('make the moons sink when you land on them');
  if (await leo.p.locator('[name=newname]').isVisible()) {
    await leo.p.locator('[name=newname]').fill('Leo');
  }
  await leo.p.getByRole('button', { name: 'Build it' }).click();
  await leo.p.waitForURL(/#\/build\//);
  check('a change becomes a game of its own', await leo.seen('h1:has-text("It works")', 40_000));
  await leo.shot('ready-big');
  const next = (await leo.api('build', leo.p.url().split('/').pop())).game;
  await leo.go(`#/game/${next}`);
  await wait(500);
  const old = (await leo.api('game', made)).title;
  check('it says where it came from', (await leo.text('main')).includes(old));
  await leo.shot('game-big');
  await leo.go(`#/game/${made}`);
  await wait(500);
  check('and the first says what came of it', (await leo.text('main')).includes((await leo.api('game', next)).title));

  /* when the model holds its answer */
  await say(mia, 'a quiet goat');
  await wait(2600);
  const hush = await mia.text('main');
  check('a silent model shows time and place, and claims no progress', /\d:\d\d/.test(hush) && !/%/.test(hush), hush);
  await mia.shot('quiet-phone');
  check('and the game still comes', await mia.seen('h1:has-text("It works")', 40_000));

  /* what can't be mended */
  await say(mia, 'a hopeless goat');
  check('three mends, then it says so and offers another go', await mia.seen('button:has-text("Try again")', 40_000));
  check('with what went wrong', (await mia.text('main')).includes('reading'), await mia.text('main'));
  check('and that it was mended three times', (await mia.text('main')).includes('mended it three times'));
  await mia.shot('failed-phone');

  /* the maker goes away: somebody else's arcade tries it out */
  await leo.go('');
  const lonely = await say(mia, 'a lonely goat');
  await mia.p.goto('about:blank');
  let state = '';
  for (let i = 0; i < 120 && state !== 'ready'; i++) {
    await wait(250);
    state = (await leo.api('build', lonely)).state;
  }
  check('a build goes on when its maker closes the page, and another arcade tries it out', state === 'ready', state);

  /* no model */
  model.kill();
  await wait(300);
  await say(mia, 'a patient goat');
  check('with no model the place is kept, and it says so', await mia.seen('text=not answering', 20_000), await mia.text('main'));
  await mia.shot('away-phone');
  model = mind();
  check('and it goes on by itself when one turns up', await mia.seen('h1:has-text("It works")', 60_000));

  /* somebody tries it on */
  const nasty = '<img src=x onerror="document.title=1">';
  await leo.api('score', made, nasty.slice(0, 16), 99999);
  await leo.api('make', { request: nasty, maker: nasty.slice(0, 16) });
  for (const h of ['', '#/room', `#/game/${made}`, `#/play/${made}`]) {
    await leo.go(h);
    await wait(700);
    check(
      `a name made of markup stays words on ${h || 'the shelf'}`,
      !(await leo.p.locator('img').count()) && (await leo.p.title()) !== '1',
    );
  }
  const trojan = await say(mia, 'a hostile goat');
  check('a hostile game is a game like any other', await mia.seen('h1:has-text("It works")', 40_000));
  check('and came through as it was written', (await mia.api('build', trojan)).mends === 0);
  await mia.go(`#/play/${(await mia.api('build', trojan)).game}`);
  await wait(900);
  await mia.p.touchscreen.tap(195, 600);
  await mia.seen('.board', 20_000);
  check('that got nowhere', (await mia.text('.got')) === '0' && (await mia.p.title()).includes('Arcade'), await mia.text('.got'));

  /* the sample, with nothing behind it */
  await leo.go('?source=sample');
  check('the sample has a full shelf', await leo.seen('text=Otter Post'));
  await leo.shot('sample-big');
  const named = (who) => who.p.evaluate(() => import('/api.js').then(({ me }) => me.name));
  await leo.p.evaluate(() => import('/api.js').then(({ me }) => (me.name = 'Grandpa Joe')));
  await leo.go('');
  check('a name picked in the sample stays there', (await named(leo)) === 'Leo', await named(leo));

  /* a score made while the arcade can't take it */
  const down = (r) => r.fulfill({ status: 503, body: 'no healthy upstream' });
  await leo.p.route('**/scores', down);
  await leo.p.evaluate((g) => import('/scores.js').then(({ keep }) => keep(g, 777)), 'rattlepan');
  check('a score a gateway turned away is not lost', (await score('rattlepan', 'Leo')) === undefined);
  await leo.p.unroute('**/scores', down);
  await leo.p.reload();
  await wait(900);
  check('and goes up on the next visit', (await score('rattlepan', 'Leo')) === 777, String(await score('rattlepan', 'Leo')));

  /* a browser that keeps nothing */
  const ana = await person('Ana', PHONE, () => {
    for (const k of ['localStorage', 'sessionStorage'])
      Object.defineProperty(window, k, {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
  });
  await say(ana, 'a forgetful goat', 'Ana');
  check('with storage blocked a game can still be made', await ana.seen('h1:has-text("It works")', 40_000));
  check('and the name holds until the page closes', (await named(ana)) === 'Ana', await named(ana));

  /* a keyboard, and a press beside the game */
  const zoe = await person('Zoe', { viewport: { width: 1440, height: 900 } }),
    has = (who) => who.p.evaluate(() => document.activeElement?.tagName);
  await zoe.go(`#/play/${made}`);
  await zoe.p.keyboard.press('Space');
  await zoe.p.mouse.click(200, 700);
  await wait(100);
  check('a press on the painted side leaves the keyboard with the game', (await has(zoe)) === 'IFRAME', await has(zoe));
  await zoe.p.evaluate(() => document.activeElement.blur());
  await zoe.p.mouse.click(720, 500);
  await wait(100);
  check('and a press on the game brings it back', (await has(zoe)) === 'IFRAME', await has(zoe));
  const finish = async (who) => {
    // points enough to be worth a name, then the end
    for (let i = 0; i < 90 && !(await who.p.locator('.board').count()); i++) {
      await who.p.keyboard.press('Space');
      await wait(380);
    }
    await who.seen('.board');
    await wait(600);
    return Number((await who.text('.got')).replace(/\D/g, ''));
  };
  const names = async () => (await mia.api('game', made)).board.length;
  let got = 0;
  for (let i = 0; i < 6 && !(got = await finish(zoe)); i++) await zoe.p.keyboard.press('Enter');
  const before = await names();
  check('a new face is asked', await zoe.p.locator('.ask-name').isVisible(), String(got));
  await zoe.shot('names-desk');
  await zoe.p.locator('.ask-name button').first().focus();
  await zoe.p.keyboard.press('ArrowRight');
  await zoe.p.keyboard.press('ArrowRight');
  await wait(300);
  check('going past a name with the arrows signs for nobody', (await zoe.p.locator('.ask-name').isVisible()) && !(await named(zoe)));
  await zoe.p.locator('.ask-name .skip').click();
  check('nobody has to say who they are', await zoe.p.getByRole('button', { name: 'Leave', exact: true }).last().isVisible());
  check('and what they made is not kept for the next name', (await zoe.p.evaluate(() => localStorage.getItem('arcade.owed'))) === '[]');
  await zoe.p.getByRole('button', { name: 'Sign it' }).click();
  await zoe.p.locator('.ask-name [name=who][value=""]').click();
  await zoe.p.locator('.ask-name [name=newname]').fill('Zoe');
  await zoe.p.keyboard.press('Enter');
  await wait(600);
  check('until they do', (await score(made, 'Zoe')) === got && (await names()) === before + 1, `${await score(made, 'Zoe')} ${got}`);

  /* taking a game down: Mia made it on her phone, and everyone is looking at it */
  const button = (who, name) => who.p.getByRole('button', { name, exact: true }),
    hash = (who) => who.p.evaluate(() => location.hash),
    title = (await mia.api('game', made)).title;
  await leo.go(`#/game/${made}`);
  check('only its maker is offered to take a game down', !(await button(leo, 'Take it down').count()));
  await mia.go('#/game/night-post');
  check('and nobody a game that shipped', (await mia.seen('.then')) && !(await button(mia, 'Take it down').count()));
  await leo.go('');
  for (const x of [20, 40]) await leo.p.locator(`.bay[data-id="${made}"] .stand`).hover({ position: { x, y: 40 } });
  const bays = () => leo.p.locator('.bay').evaluateAll((all) => all.map((b) => b.dataset.id)),
    beside = (await bays()).at((await bays()).indexOf(made) + 1);
  const change = (await leo.api('make', { request: 'make it snow', maker: 'Leo', parent: made })).id;
  await ana.go(`#/game/${made}`);
  await zoe.go(`#/play/${made}`);
  await zoe.p.keyboard.press('Space');
  await mia.go(`#/game/${made}`);
  await button(mia, 'Take it down').tap();
  const asks = await mia.text('.sign');
  check(
    'it asks first, by name, and says what goes with it',
    asks.includes(`Take down ${title}?`) && asks.includes('scores go with it'),
    asks,
  );
  await mia.shot('down-phone');
  await mia.p.keyboard.press('Escape');
  check('Escape keeps it', !(await mia.p.locator('.sign').count()) && (await hash(mia)) === `#/game/${made}`);
  await button(mia, 'Take it down').tap();
  await button(mia, 'Keep it').tap();
  check('and so does Keep it', !(await mia.p.locator('.sign').count()) && !!(await mia.api('game', made)));
  await button(mia, 'Take it down').tap();
  await mia.p.route('**/down', (r) => r.fulfill({ status: 500, json: { error: 'Something went wrong in here.' } }));
  await mia.p.locator('.sign .yes').tap();
  check('when it fails, it says why', await mia.seen('.sign .why:has-text("Something went wrong in here.")'));
  await mia.p.unroute('**/down');
  await mia.p.locator('.sign .yes').tap();
  check('taken down, it says so on the shelf', await mia.seen(`#notice.up:has-text("${title} is gone.")`));
  await wait(600);
  await mia.shot('gone-phone');
  check('where it no longer stands', (await hash(mia)) === '#/' && !(await mia.p.locator(`[data-id="${made}"]`).count()));
  check("someone else's shelf lets it go too", !(await bays()).includes(made));
  const now = await leo.p.locator('.bay.here').getAttribute('data-id');
  check('and stands at the next one', now === beside, `${now} ${beside}`);
  check('whoever was at its page is told', await ana.seen("text=That game isn't here any more"));
  await finish(zoe);
  check(
    'a go goes on to its end, which says that nothing is kept',
    (await zoe.text('.chase')).includes('took this game down'),
    await zoe.text('.chase'),
  );
  check('and asks for no name', !(await zoe.p.locator('.ask-name').isVisible()));
  await zoe.shot('down-midgame-desk');
  const late = await leo.p.evaluate(
    async (g) => [await (await import('/scores.js')).keep(g, 5), localStorage.getItem('arcade.owed')],
    made,
  );
  check('a score that comes late is dropped for good', late[0] === null && late[1] === '[]', JSON.stringify(late));
  for (let i = 0; i < 160 && (await leo.api('build', change)).state !== 'ready'; i++) await wait(250);
  check('a change that was under way is made all the same', (await leo.api('build', change)).state === 'ready');
  await leo.go(`#/game/${next}`);
  check('and what was made from it stays', (await leo.seen('.then')) && !(await leo.text('main')).includes('Made from'));
  await button(leo, 'Take it down').click();
  await wait(1200);
  await leo.shot('down-big');
  await leo.p.locator('.sign .yes').click();
  check('its maker takes that one down at a desk', (await leo.seen('#notice.up:has-text("is gone.")')) && !(await bays()).includes(next));
  await wait(600);
  await leo.shot('gone-big');

  /* a game that's ready while its maker is in another tab */
  const look = (who, away) =>
      who.p.evaluate((h) => {
        Object.defineProperty(document, 'hidden', { configurable: true, value: h });
        document.dispatchEvent(new Event('visibilitychange'));
      }, away),
    tab = async (who, words) => {
      for (let i = 0; i < 160 && !(await who.p.title()).startsWith(words); i++) await wait(250);
      return who.p.title();
    };
  await say(mia, 'a goat worth waiting for');
  await look(mia, true);
  check(
    "the tab says that it's ready",
    (await tab(mia, 'Ready to play: Goat on the Moons')).startsWith('Ready to play: Goat'),
    await mia.p.title(),
  );
  await look(mia, false);
  check('until they look', (await mia.p.title()) === 'In the workshop · Arcade', await mia.p.title());

  /* the small sign, once a build has ended: his hand is beside the words, whatever he's holding */
  await say(leo, 'a hopeless goat');
  await leo.go('');
  await look(leo, true);
  check(
    "and when it isn't, it says that",
    (await tab(leo, "Didn't work out")).startsWith("Didn't work out: a hopeless goat"),
    await leo.p.title(),
  );
  await look(leo, false);
  for (const [w, h] of [
    [1920, 1080],
    [1440, 900],
    [844, 390],
    [390, 844],
    [360, 640],
  ]) {
    await leo.p.setViewportSize({ width: w, height: h });
    for (const room of ['', '#/make']) {
      await leo.go(room);
      const [hand, words] = await leo.p.evaluate(() =>
        ['#tag svg', '#tag .what'].map((q) => document.querySelector(q).getBoundingClientRect()).map((r) => [r.left, r.right]),
      );
      check(`the sign can be read at ${w}x${h}${room && ' on the order desk'}`, hand[1] <= words[0], `${hand[1]} ${words[0]}`);
    }
  }

  /* whose game it is, on a small phone */
  for (const [w, h] of [
    [360, 640],
    [375, 667],
  ]) {
    const ben = await person('Ben', { ...PHONE, viewport: { width: w, height: h } });
    await ben.go('#/make');
    const edge = (q, side) => ben.p.locator(q).evaluate((el, s) => el.getBoundingClientRect()[s], side);
    check(`at ${w}x${h} the names are in sight`, (await edge('.who', 'bottom')) <= (await edge('.send', 'top')));
    await ben.p.locator('textarea').fill('a goat');
    await button(ben, 'Build it').tap();
    check(
      'Build with no name points at the names, and opens no box',
      (await ben.p.locator('.who.asked').count()) &&
        !(await ben.p.locator('[name=newname]').isVisible()) &&
        (await ben.p.evaluate(() => document.activeElement.name)) === 'who',
    );
    await wait(1100);
    await ben.shot(`nameless-${w}`);
    await ben.p.locator('.plates label').last().tap();
    await button(ben, 'Build it').tap();
    check('and with Someone new chosen, at the box', (await ben.p.evaluate(() => document.activeElement.name)) === 'newname');
  }

  /* all of them at once, on a desk */
  for (const [w, h] of [
    [1440, 900],
    [1920, 1080],
  ]) {
    await leo.p.setViewportSize({ width: w, height: h });
    await leo.go('?source=sample#/room');
    await leo.p.reload();
    await wait(900);
    const [end, all] = await leo.p.evaluate(() => {
      const t = document.querySelector('.tiers');
      return [t.lastElementChild.getBoundingClientRect().bottom, t.scrollHeight];
    });
    check(`eleven games fill the room at ${w}x${h}, and need no scrolling`, end > h * 0.9 && all <= h, `${end} ${all}`);
    await leo.shot(`room-${w}`);
  }

  /* a model too small for any game: nothing was mended, and nobody says so */
  model.kill();
  await wait(300);
  model = mind({ ROOM: '2000' });
  await wait(300);
  await say(mia, 'a big goat');
  check('a model with no room for a game is said to be that', await mia.seen('text=No room for this one', 60_000), await mia.text('main'));
  check('and no mend is claimed', !(await mia.text('main')).includes('mended'));
  model.kill();
  await wait(300);
  model = mind();

  /* odd addresses */
  for (const h of ['#/game/%', '#/constructor', '#/play/nope', '#/build/nope']) {
    await leo.go(h);
    await wait(500);
    check(`${h} says something`, (await leo.text('.room:not(.leaving)')).length > 10);
  }

  /* the robot: what it lets through and what it sends back */
  const bench = spawn(bun, [path.join(here, '../tools/bench.ts'), String(port + 2)], { stdio: 'ignore' });
  await wait(1200);
  await leo.p.goto(`http://localhost:${port + 2}/`);
  for (const [g, kind] of Object.entries({
    good: '',
    broken: 'crash',
    blank: 'blank',
    frozen: 'frozen',
    instant: 'instant',
    'endless-loop': 'stuck',
  })) {
    const r = await leo.p.evaluate(([f]) => open_(f, 'trial', {}), [path.join(here, 'games', `${g}.js`)]);
    check(`the robot finds the ${g} game ${kind || 'fine'}`, (r.problems[0]?.kind ?? '') === kind, JSON.stringify(r.problems));
  }
  bench.kill();

  const own = errors.filter((e) => !/TrustedScript|frame with URL|Failed to load resource/.test(e)); // what the hostile game was refused, and the lost server
  check('no error on any page', !own.length, [...new Set(own)].join('\n'));
  check(
    'nothing was asked of any other address',
    [...asked].every((h) => h === `localhost:${port}` || h === `localhost:${port + 2}` || /^(blob|data|about)/.test(h)),
    [...asked].join(' '),
  );
} catch (e) {
  check('the run', false, e.stack);
} finally {
  await browser.close();
  server.kill();
  model.kill();
  await wait(200);
  rmSync(dir, { recursive: true, force: true });
}
console.log(bad ? `${bad} failed` : 'all well');
process.exit(bad ? 1 : 0);
