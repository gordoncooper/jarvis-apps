// Bench: a page and a small API on one port, and one worker that asks the questions.
import { basename, join } from 'node:path';
import { Bench, Wrong } from './server/bench';
import { Runner } from './server/runner';
import { Store } from './server/store';

/** An env that provides a need from nowhere leaves the name that can't be reached. */
const server = (v: string | undefined) => (v && !/\.invalid(?::\d+)?$/.test(v) ? v.replace(/^https?:\/\//, '').replace(/\/+$/, '') : undefined);

const store = new Store(process.env.BENCH_DATA ?? '/data');
const runner = new Runner(store, Number(process.env.BENCH_PAUSE_MS ?? 3000));
const bench = new Bench(store, runner, { baseline: server(process.env.BENCH_BASELINE), candidate: server(process.env.BENCH_CANDIDATE) });

const here = (path: string) => join(import.meta.dir, path);
// The page is TypeScript too. It's put together once, in memory, from the files beside this one.
const built = await Bun.build({ entrypoints: [here('page/main.ts')], target: 'browser', minify: true, splitting: true });
if (!built.success) throw new AggregateError(built.logs, 'the page did not build');
const scripts = new Map(await Promise.all(built.outputs.map(async (o) => [basename(o.path), await o.text()] as const)));

const HEADERS = {
  'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
  // What a model wrote is only ever text here, and the page talks to this server alone.
  'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; " +
    "base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
};
const reply = (body: BodyInit | null, type: string) => new Response(body, { headers: { ...HEADERS, 'content-type': type } });
const file = (path: string, type: string) => () => reply(Bun.file(here(path)), type);
/** One file of a folder, by its plain name. */
const folder = (path: string, ending: RegExp, type: string) => (req: Request & { params: { name: string } }) =>
  (/^[\w.-]+$/.test(req.params.name) && ending.test(req.params.name) ? file(`${path}/${req.params.name}`, type)() : new Response(null, { status: 404 }));
const json = (v: unknown, status = 200) => Response.json(v, { status, headers: HEADERS });

/** An answer, or what went wrong in words. */
const answer = (fn: (req: Request, url: URL) => unknown) => async (req: Request) => {
  try {
    return json(await fn(req, new URL(req.url)));
  } catch (e) {
    if (e instanceof Wrong || e instanceof SyntaxError) return json({ error: e.message }, 400);
    console.error(e);
    return json({ error: 'Something went wrong here. The app’s log has the details.' }, 500);
  }
};
/** Changes come as JSON, which another site's page can't send without asking first, and this server never says yes. */
const change = (fn: (body: any) => unknown) => answer(async (req) => {
  if (!req.headers.get('content-type')?.startsWith('application/json')) throw new Wrong('Send JSON.');
  return fn(await req.json());
});
const pair = (url: URL): [number, number] => [Number(url.searchParams.get('a')), Number(url.searchParams.get('b'))];

const web = Bun.serve({
  port: Number(process.env.PORT ?? 8080),
  idleTimeout: 60,
  maxRequestBodySize: 1024 * 1024,
  routes: {
    '/': file('page/index.html', 'text/html;charset=utf-8'),
    '/style.css': file('page/style.css', 'text/css;charset=utf-8'),
    '/icon.svg': file('icon.svg', 'image/svg+xml'),
    '/fonts/:name': folder('page/fonts', /\.woff2$/, 'font/woff2'),
    '/textures/:name': folder('page/textures', /\.webp$/, 'image/webp'),
    '/images/:name': folder('images', /\.png$/, 'image/png'),
    '/healthz': () => new Response('ok\n'),
    '/api/state': { GET: answer(() => bench.state()) },
    '/api/compare': { GET: answer((_, url) => bench.compare(...pair(url))) },
    '/api/lines': { GET: answer((_, url) => bench.lines(...pair(url))) },
    '/api/detail': { GET: answer((_, url) => bench.detail(...pair(url), url.searchParams.get('hash') ?? '')) },
    '/api/start': { POST: change((b) => bench.start(b)) },
    '/api/stop': { POST: change(() => bench.stop()) },
    '/api/resume': { POST: change(() => bench.resume()) },
    '/api/blind': { GET: answer((_, url) => bench.blind(...pair(url))) },
    '/api/pick': { POST: change((b) => bench.pick(Number(b.a), Number(b.b), String(b.hash), b.pick)) },
    '/api/own': { POST: change((b) => bench.addOwn(b)) },
    '/api/own/drop': { POST: change((b) => bench.dropOwn(Number(b.id))) },
  },
  fetch(req) {
    const script = scripts.get(basename(new URL(req.url).pathname));
    return script === undefined ? new Response('Not found\n', { status: 404 }) : reply(script, 'text/javascript;charset=utf-8');
  },
});
console.log(`bench: listening on ${web.port}`);
runner.wake();

const HOUR = 60 * 60_000;
const copy = () => { try { store.copy(); } catch (e) { console.error('no copy of the database this hour:', e); } };
copy();
setInterval(copy, HOUR);

// A stopped pod leaves the job as it is, so the next one picks it up.
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, async () => {
    await web.stop(true);
    await runner.halt(true);
    store.close();
    process.exit(0);
  });
}
