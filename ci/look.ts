// What ci/look runs, with Bun. It drives Chromium over its own protocol, so there's nothing to install.
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [app, selector = '', address = '/?source=sample'] = process.argv.slice(2) as [string, string?, string?];
const SIZES = { desk: [1280, 900], phone: [360, 780] } as const;
const ROOT = resolve(import.meta.dir, '..'), tmp = mkdtempSync(join(tmpdir(), 'look-'));
const cache = process.env.XDG_CACHE_HOME || join(homedir(), '.cache'), out = join(cache, 'jarvis-apps/look', app);

const cleanup: (() => void)[] = [() => rmSync(tmp, { recursive: true, force: true })];
function end(code: number, say = ''): never {
  if (say) console.log(say);
  for (const f of cleanup.reverse()) try { f(); } catch { /* it's gone already */ }
  process.exit(code);
}
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => end(1));

function run(...command: string[]): string {
  const r = Bun.spawnSync(command, { cwd: ROOT });
  return r.success ? String(r.stdout).trim() : end(1, `${command.join(' ')}: ${r.stderr}`);
}

// ---------------------------------------------------------------- the app

/** Serves an app's page from its folder, and gives the address. */
async function serve(folder: string): Promise<string> {
  const src = join(folder, 'src/src'), data = mkdtempSync(join(tmp, 'data-')), bundle = join(folder, 'deploy/bundle');
  let files = src;
  if (existsSync(join(bundle, 'app.part.0'))) {
    // Built before it's packed, so its page is in what's packed, unpacked as its pod does.
    files = join(data, 'www');
    run('sh', '-c', `mkdir -p '${files}/drop-ins' && cat '${bundle}'/app.part.* | tar -xz -C '${files}' && cat '${bundle}'/models.part.* | tar -xz -C '${files}/drop-ins'`);
  } else if (existsSync(join(src, 'build.ts'))) run(process.execPath, join(src, 'build.ts'), (files = join(data, 'www')));
  else if (existsSync(join(src, 'public/index.html'))) files = join(src, 'public');
  else if (existsSync(join(src, 'server.ts'))) return start(join(src, 'server.ts'), data);
  const server = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(asked) {
    const path = decodeURIComponent(new URL(asked.url).pathname), file = Bun.file(join(files, path === '/' ? 'index.html' : path));
    return (await file.exists()) ? new Response(file) : new Response(null, { status: 404 });
  } });
  cleanup.push(() => server.stop(true));
  return `http://127.0.0.1:${server.port}`;
}

/** Starts an app's own server on a free port. */
async function start(file: string, data: string): Promise<string> {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() }), port = `${probe.port}`, at = `http://127.0.0.1:${port}`;
  await probe.stop(true);
  const env = { PATH: process.env.PATH, HOME: data, PORT: port, DATA_DIR: data, BENCH_DATA: data };
  const server = Bun.spawn([process.execPath, file], { cwd: data, env, stdout: 'ignore', stderr: 'pipe' });
  cleanup.push(() => server.kill());
  for (let i = 0; i < 100 && server.exitCode === null; i++) {
    if (await fetch(at + address).then((r) => r.ok, () => false)) return at;
    await Bun.sleep(100);
  }
  server.kill();
  return end(1, `${app} has nothing at ${address}. ${(await new Response(server.stderr).text()).slice(-800)}`);
}

// ---------------------------------------------------------------- Chromium

function chromium(): string {
  const folders = [process.env.PLAYWRIGHT_BROWSERS_PATH, join(homedir(), '.cache/ms-playwright'), '/opt/pw-browsers'].filter((f): f is string => !!f && existsSync(f));
  return process.env.CHROMIUM
    || folders.flatMap((cwd) => [...new Bun.Glob('chromium-*/chrome-linux*/chrome').scanSync({ cwd, absolute: true })]).sort().at(-1)
    || ['chromium', 'chromium-browser', 'google-chrome', 'chrome'].map((name) => Bun.which(name)).find(Boolean)
    || end(1, 'no Chromium found: put its path in CHROMIUM');
}

const browser = Bun.spawn([chromium(), '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--hide-scrollbars', '--force-prefers-reduced-motion',
  '--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--remote-debugging-port=0', `--user-data-dir=${join(tmp, 'chromium')}`, 'about:blank'], { stdout: 'ignore', stderr: 'pipe' });
cleanup.push(() => browser.kill());
let said = '', endpoint = '';
for await (const chunk of browser.stderr) {
  said += new TextDecoder().decode(chunk);
  if ((endpoint = /ws:\/\/\S+/.exec(said)?.[0] ?? '')) break;
}
if (!endpoint) end(1, `Chromium didn't start: ${said.slice(-800)}`);

type Message = { id?: number; sessionId?: string; method?: string; params?: any; result?: any; error?: { message: string } };
const socket = new WebSocket(endpoint), asked = new Map<number, (m: Message) => void>(), listeners: ((m: Message) => void)[] = [];
let last = 0;
socket.onmessage = (e) => { const m: Message = JSON.parse(String(e.data)); if (m.id) asked.get(m.id)?.(m); else for (const hear of listeners) hear(m); };
await new Promise((ok) => { socket.onopen = ok; });
function send(method: string, params: object = {}, sessionId?: string): Promise<any> {
  const id = ++last;
  socket.send(JSON.stringify({ id, method, params, sessionId }));
  return new Promise((ok) => asked.set(id, (m) => { asked.delete(id); ok(m.error ? end(1, `${method}: ${m.error.message}`) : m.result); }));
}

/** Both pages get the same luck, and the same clock below, so one that moves by itself is caught at the same moment. */
const LUCK = 'let s = 1; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };';

async function open(url: string, [width, height]: readonly [number, number]) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const ask = (method: string, params?: object) => send(method, params, sessionId), errors = new Set<string>();
  // A tab behind another draws nothing, and a picture of it never comes.
  const front = () => send('Target.activateTarget', { targetId });
  let still = () => {};
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Emulation.virtualTimeBudgetExpired') still();
    if (m.method === 'Runtime.exceptionThrown') errors.add((m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).split('\n')[0]);
  });
  await ask('Page.enable');
  await ask('Runtime.enable');
  await ask('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await front();
  if (url) {
    await ask('Page.addScriptToEvaluateOnNewDocument', { source: LUCK });
    await ask('Emulation.setVirtualTimePolicy', { policy: 'pause', initialVirtualTime: 1_800_000_000 });
    await ask('Page.navigate', { url });
    // Twice, since what a page works out on the side, such as a picture it unpacks, takes real time.
    for (const budget of [3000, 1000]) {
      const drawn = new Promise<void>((ok) => { still = ok; });
      await ask('Emulation.setVirtualTimePolicy', { policy: 'pauseIfNetworkFetchesPending', budget });
      await Promise.race([drawn, Bun.sleep(20_000)]);
      await Bun.sleep(400);
    }
  }
  return {
    errors,
    async run(expression: string) {
      const r = await ask('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      return r.exceptionDetails ? end(1, `in the page: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`) : r.result.value;
    },
    async picture(clip: object): Promise<string> {
      await front();
      return (await ask('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1 } })).data;
    },
    close: () => send('Target.closeTarget', { targetId }),
  };
}

// ---------------------------------------------------------------- in the page

type Box = { key: string; name: string; words: string; part: string; w: number; h: number };
const NAME = `const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + [...e.classList].map((c) => '.' + c).join('');`;
/** Every element's place in the tree, its words with no numbers in them, and its size; and what makes the page scroll sideways.
    A phone's innerWidth grows with a page that's too wide for it, so what counts is the screen's own width. */
const measure = (width: number) => `(() => {
  ${NAME}
  const key = (e) => { const path = []; for (; e && e !== document.body; e = e.parentElement) path.unshift(name(e) + ':' + [...e.parentElement.children].filter((x) => name(x) === name(e)).indexOf(e)); return path.join('>'); };
  const clipped = (e) => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) if (getComputedStyle(p).overflowX !== 'visible') return true; return false; };
  const roots = [...document.querySelectorAll(${JSON.stringify(selector || 'body')})];
  const all = roots.flatMap((r) => [r, ...r.querySelectorAll('*')]).filter((e) => e.innerText !== undefined && e.getClientRects().length);
  return {
    boxes: all.map((e) => { const r = e.getBoundingClientRect(); return { key: key(e), name: name(e), words: e.innerText.replace(/\\d+/g, '0').replace(/\\s+/g, ' ').trim(),
      part: key(e.closest('section,dialog,article,header,footer,nav,aside,main') ?? document.body), w: Math.round(r.width), h: Math.round(r.height) }; }),
    sideways: document.documentElement.scrollWidth > ${width} + 1 ? all.filter((e) => e.getBoundingClientRect().right > ${width} + 1 && !clipped(e)).map(name).slice(0, 5) : [],
  };
})()`;
/** The part's place on the page, by its key or the selector asked for. */
const place = (part: string, width: number) => `(() => {
  ${NAME}
  const find = (path) => path.split('>').filter(Boolean).reduce((e, step) => e && [...e.children].filter((x) => name(x) === step.slice(0, step.lastIndexOf(':')))[+step.slice(step.lastIndexOf(':') + 1)], document.body);
  const e = ${selector ? `document.querySelector(${JSON.stringify(selector)})` : `find(${JSON.stringify(part)})`};
  if (!e) return null;
  e.scrollIntoView();
  const r = e.getBoundingClientRect();
  return { x: Math.max(0, r.x + scrollX), y: Math.max(0, r.y + scrollY), width: Math.min(r.width, ${width}), height: Math.min(r.height, 2400) };
})()`;

// ---------------------------------------------------------------- before and now

if (!existsSync(join(ROOT, app, 'src/src'))) end(1, `${app} has no page of its own`);
const base = run('git', 'merge-base', 'origin/main', 'HEAD'), before = join(tmp, 'before');
const isNew = !Bun.spawnSync(['git', 'cat-file', '-e', `${base}:${app}/src/src`], { cwd: ROOT }).success;
mkdirSync(before);
if (!isNew) run('sh', '-c', `git archive ${base} -- '${app}' | tar -x -C '${before}'`);
const sites = { before: isNew ? '' : await serve(join(before, app)), now: await serve(join(ROOT, app)) };
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

for (const [size, viewport] of Object.entries(SIZES)) {
  console.log(`\n${size}, ${viewport.join('×')}`);
  const now = await open(sites.now + address, viewport), old = sites.before ? await open(sites.before + address, viewport) : null;
  const seen: { boxes: Box[]; sideways: string[] } = await now.run(measure(viewport[0])), was: typeof seen = old ? await old.run(measure(viewport[0])) : { boxes: [], sideways: [] };
  if (!seen.boxes.length) end(1, `nothing on the page matches ${selector}`);
  const boxBefore = new Map(was.boxes.map((b) => [b.key, b]));

  // Whatever holds a changed element changed too, so the innermost ones say which parts to show.
  const changed = seen.boxes.filter((b) => b.words && boxBefore.get(b.key)?.words !== b.words);
  const inner = changed.filter((b) => !changed.some((x) => x !== b && x.key.startsWith(b.key && `${b.key}>`)));
  const parts = selector ? [''] : [...new Set(inner.map((b) => b.part))].slice(0, 4);
  if (!parts.length) {
    console.log('  no words changed. For the look of one part, name it: ci/look <app> <css selector>');
    parts.push('');
  }
  const moved = seen.boxes.map((b) => ({ ...b, was: boxBefore.get(b.key) })).filter((b) => b.was && b.was.words === b.words && (Math.abs(b.was.h - b.h) > 8 || Math.abs(b.was.w - b.w) > 8));
  // What a part grew by, everything stretched along with it grew by too: say it once.
  const grew = (b: (typeof moved)[number]) => `${b.w - b.was!.w} ${b.h - b.was!.h}`, along = (b: (typeof moved)[number]) => moved.some((x) => x !== b && b.key.startsWith(`${x.key}>`) && grew(x) === grew(b));
  for (const b of moved.filter((b) => !along(b)).slice(0, 10)) console.log(`  same words, another size: ${b.name}, ${b.was!.w}×${b.was!.h} before and ${b.w}×${b.h} now`);
  if (seen.sideways.length) console.log(`  the page scrolls sideways${was.sideways.length ? ', as before' : ''}: ${seen.sideways.join(', ')}`);
  for (const e of now.errors) console.log(`  an error on the page${old?.errors.has(e) ? ', as before' : ''}: ${e}`);

  for (const [i, part] of parts.entries()) {
    const shots: [string, string][] = [];
    for (const [name, page] of [['before', old], ['now', now]] as const) {
      const at = await page?.run(place(part, viewport[0]));
      if (at?.width && at.height) shots.push([name, await page!.picture(at)]);
    }
    const sheet = await open('', [100, 100]), file = join(out, `${size}${parts.length > 1 ? `-${i + 1}` : ''}.png`);
    const whole = await sheet.run(`(async () => {
      document.body.style.cssText = 'margin: 0; display: flex; gap: 12px; padding: 12px; width: max-content; background: #fff; font: 16px sans-serif; flex-direction: ${size === 'desk' ? 'column' : 'row'}';
      for (const [name, png] of ${JSON.stringify(shots)}) {
        const box = document.body.appendChild(document.createElement('div')), image = new Image();
        box.append(name, image);
        image.style.cssText = 'display: block; outline: 1px solid #999';
        image.src = 'data:image/png;base64,' + png;
        await image.decode();
      }
      const r = document.body.getBoundingClientRect();
      return { x: 0, y: 0, width: r.width, height: r.height };
    })()`);
    await Bun.write(file, Buffer.from(await sheet.picture(whole), 'base64'));
    await sheet.close();
    console.log(`  ${file}`);
  }
  await now.close();
  await old?.close();
}
end(0);
