// Arcade's server: the page, the games in their frames, scores, and the builds. Bun runs it as it is.
import { existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { inspect, words, type Problem } from "./server/inspect.ts";
import { KIT, kit, lists } from "./server/kit.ts";
import { openJobs } from "./server/jobs.ts";
import { openModel } from "./server/model.ts";
import { house } from "./server/prompt.ts";
import { openStore, type Stroke } from "./server/store.ts";
import { arcadePolicy, page } from "./server/wall.ts";

const PORT = Number(process.env.PORT ?? 8080),
  DATA = process.env.DATA_DIR ?? "/data",
  WEB = join(import.meta.dir, "web"),
  PING = Number(process.env.PING_MS ?? 15_000); // the tests don't wait that long
const store = openStore(DATA);

for (const h of house) {
  const at = join(import.meta.dir, "games", `${h.id}.jpg`),
    info = join(import.meta.dir, "games", `${h.id}.json`);
  store.addGame({
    id: h.id,
    ...h.settings,
    maker: "House",
    device: "house",
    parent: null,
    request: "",
    code: h.code,
    made: 0,
    house: true,
    plate: null,
    secs: null,
    reel: existsSync(info) ? JSON.parse(readFileSync(info, "utf8")) : null,
    picture: existsSync(at) ? readFileSync(at) : null,
  });
}

/* ---------- telling every open page ---------- */
type Ear = ReadableStreamDefaultController<Uint8Array>;
const ears = new Set<Ear>(),
  utf = new TextEncoder();
const put = (c: Ear, words: string) => {
  try {
    // A phone that went to sleep takes nothing in. Past a few hundred messages it's let go, and asks again when it wakes.
    if ((c.desiredSize ?? 0) < -400) {
      ears.delete(c);
      return c.error(new Error("too far behind"));
    }
    c.enqueue(utf.encode(words));
  } catch {
    ears.delete(c);
  }
};
const said = (event: string, data: unknown) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
const tell = (event: string, data: unknown) => {
  const words = said(event, data);
  for (const c of ears) put(c, words);
};
setInterval(() => {
  for (const c of ears) put(c, ": still here\n\n");
}, PING);
const model = openModel((process.env.MODEL_URL ?? "http://model.invalid").replace(/\/$/, ""), () => tell("shelf", {})),
  jobs = openJobs(store, model, tell);

/* ---------- answers ---------- */
const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const no = (status: number, why: string) => json({ error: why }, status);
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  woff2: "font/woff2",
  png: "image/png",
  webmanifest: "application/manifest+json",
  txt: "text/plain; charset=utf-8",
  json: "application/json",
};
const sprites =
  `const K={};\n${readFileSync(join(import.meta.dir, "kit/sprites.js"), "utf8")}\n${readFileSync(join(import.meta.dir, "kit/look.js"), "utf8")}\nexport const sprites=K.sprites,palettes=K.palettes,backdrops=K.backdrops,alias=${JSON.stringify(kit.alias)},effects=${JSON.stringify(lists.effects)};\n` +
  `export const near=${kit.near.toString()};\n`;
const tag = (body: string | Uint8Array) => `"${new Bun.CryptoHasher("sha1").update(body).digest("hex").slice(0, 16)}"`;
const file = (req: Request, body: Uint8Array<ArrayBuffer> | string, type: string, extra: Record<string, string> = {}) => {
  const etag = tag(body),
    headers = {
      "content-type": type,
      etag,
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...extra,
    };
  return req.headers.get("if-none-match") === etag
    ? new Response(null, { status: 304, headers })
    : new Response(
        req.headers.get("accept-encoding")?.includes("gzip") && body.length > 1400 && /text|json|svg/.test(type)
          ? Bun.gzipSync(Buffer.from(body))
          : body,
        {
          headers:
            req.headers.get("accept-encoding")?.includes("gzip") && body.length > 1400 && /text|json|svg/.test(type)
              ? { ...headers, "content-encoding": "gzip", vary: "accept-encoding" }
              : headers,
        },
      );
};

/* ---------- what people send ---------- */
const line = (v: unknown, max: number) => (typeof v === "string" ? words(v, max) : "");
const num = (v: unknown, lo: number, hi: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const deviceOf = (b: any) => (typeof b?.device === "string" && /^[a-z0-9]{24,40}$/.test(b.device) ? b.device : null);
const strokes = (v: unknown): Stroke[] | null => {
  if (!Array.isArray(v) || v.length > 200) return null;
  const out: Stroke[] = [];
  let total = 0;
  for (const s of v) {
    const c = num(s?.c, 0, 4),
      p = Array.isArray(s?.p) ? s.p.map((n: unknown) => num(n, 0, 1000)) : null;
    if (c === null || !p || p.includes(null) || (total += p.length) > 4000) return null;
    out.push({ c: Math.round(c), p: p.map((n: number) => Math.round(n)) });
  }
  return out;
};
const problems = (v: unknown): Problem[] =>
  (Array.isArray(v) ? v : []).slice(0, 6).map((p: any) => ({
    kind: line(p?.kind, 12) || "crash",
    message: line(p?.message, 320) || "It broke.",
    line: num(p?.line, 1, 100_000),
    at: num(p?.at, 0, 100_000) ?? undefined,
  }));
const isJpeg = (b: Uint8Array) => b.length > 200 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

const shelf = () => {
  const tops = store.tops();
  return store.games().map((g) => ({ ...g, top: tops[g.id] ?? null }));
};
/** The shelf doesn't wait for a slow model: when one turns up or goes, `tell` has every page ask again. */
const answer = async () => {
  await Promise.race([model.look(), Bun.sleep(250)]);
  return {
    games: shelf(),
    jobs: jobs.all(),
    names: store.names(),
    took: store.took(),
    model: { here: !!model.name, name: model.name },
  };
};

const server = Bun.serve({
  port: PORT,
  idleTimeout: 60,
  maxRequestBodySize: 3 * 1024 * 1024,
  async fetch(req, srv) {
    const url = new URL(req.url),
      [, a, b, c, d] = url.pathname.split("/"),
      write = req.method !== "GET" && req.method !== "HEAD";
    if (url.pathname === "/healthz") return new Response("ok\n");
    let body: any = null;
    if (write) {
      // only this page, on this address, may change anything
      const from = req.headers.get("origin");
      if (
        (from && URL.parse(from)?.host !== req.headers.get("host")) ||
        /cross-site|same-site/.test(req.headers.get("sec-fetch-site") ?? "")
      )
        return no(403, "Only the arcade's own page can do that.");
      if (!req.headers.get("content-type")?.startsWith("application/json")) return no(415, "Send JSON.");
      try {
        body = await req.json();
      } catch {
        return no(400, "That isn't JSON.");
      }
    }

    if (a === "play" && !write) {
      // a game, or one still being tried
      if (req.headers.get("sec-fetch-dest") === "document")
        return Response.redirect(b === "try" ? "/" : `/#/game/${encodeURIComponent(b ?? "")}`, 302);
      if (b === "try") {
        const j = jobs.get(c ?? "");
        return j?.code && j.state === "trying"
          ? page({ title: j.plan?.title ?? "A new game", view: inspect(j.code).settings.view, code: inspect(j.code).guarded, kit: KIT })
          : no(404, "Nothing to try.");
      }
      const g = store.source(b ?? "");
      return g ? page({ ...g, code: inspect(g.code).guarded }) : no(404, "No such game.");
    }

    if (a === "api") {
      if (b === "shelf" && !write) return json(await answer());
      if (b === "events" && !write) {
        srv.timeout(req, 0);
        let mine: ReadableStreamDefaultController<Uint8Array>;
        return new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              mine = c;
              ears.add(c);
              put(c, said("hello", { jobs: jobs.all() }));
            },
            cancel() {
              ears.delete(mine);
            },
          }),
          { headers: { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" } },
        );
      }
      if (b === "games" && c) {
        const g = store.game(c);
        if (!d && !write) {
          if (!g) return no(404, "No such game.");
          const all = store.games();
          return json({
            ...g,
            board: store.board(g.id),
            from: all.find((x) => x.id === g.parent) ?? null,
            made_from_it: all.filter((x) => x.parent === g.id),
          });
        }
        if (d === "code" && !write && g) return json({ code: store.source(g.id)!.code });
        if (d === "played" && write && g) {
          store.played(g.id);
          return json({});
        }
        if (d === "scores" && write && g) {
          const name = line(body?.name, 16),
            score = num(body?.score, -1e12, 1e12),
            device = deviceOf(body);
          if (!name || score === null || !device) return no(400, "A score needs a name and a number.");
          store.addScore(g.id, name, Math.round(score), device);
          tell("shelf", { game: g.id });
          return json({ board: store.board(g.id) });
        }
        if (d === "take" && write && g) {
          const device = deviceOf(body);
          if (!device) return no(400, "Who are you?");
          const game = store.game(g.id);
          if (game!.house) return no(403, "Shelf games can't be taken down.");
          const owned = store.owned(g.id, device);
          if (!owned) return no(403, "Only the maker can take this game down.");
          store.deleteGame(g.id);
          tell("shelf", { game: g.id });
          return json({});
        }
        if (d === "board" && !write) {
          const g2 = store.game(c);
          return json(g2 ? store.board(g2.id) : []);
        }
        return no(404, "Nothing here.");
      }
      if (b === "jobs" && !c && write) {
        const device = deviceOf(body),
          maker = line(body?.maker, 16),
          request = line(body?.request, 600),
          parent = body?.parent ? store.game(String(body.parent)) : null,
          broke = parent && body?.broke ? problems([body.broke])[0] : undefined;
        if (!device || !maker) return no(400, "Who is it for?");
        if (!broke && request.length < 3) return no(400, "Say what the game is about.");
        if (body?.parent && !parent) return no(404, "That game isn't here any more.");
        const j = jobs.add({
          kind: broke ? "mend" : parent ? "change" : "new",
          request: broke ? `Mend ${parent!.title}` : request,
          parent: parent?.id ?? null,
          maker,
          device,
          broke,
        });
        if (j === "full") return no(429, "The line is full. Try again when a game is done.");
        if (j === "yours") return no(429, "Four of your games are on the way already. Try again when one is done.");
        return json(jobs.show(j), 201);
      }
      if (b === "jobs" && c) {
        const j = jobs.get(c),
          device = deviceOf(body);
        if (!j) return no(404, "No such build.");
        if (!d && !write) return json({ ...jobs.show(j), text: jobs.text(j.id) });
        if (!write) return no(404, "Nothing here.");
        if (d === "stop") {
          if (device !== j.device) return no(403, "Only its maker can stop it.");
          jobs.stop(j);
          return json(jobs.show(j));
        }
        if (d === "plate") {
          const s = strokes(body?.plate);
          if (!s || device !== j.device) return no(400, "That isn't a plate.");
          jobs.plate(j, s);
          return json({});
        }
        if (d === "claim") {
          const lease = device && jobs.claim(j, device);
          return lease ? json({ lease }) : no(409, "Someone else has it.");
        }
        if (d === "alive") return jobs.alive(j, String(body?.lease)) ? json({}) : no(409, "Too late.");
        if (d === "report") {
          let reel = null;
          const r = body?.reel;
          if (r && typeof r.jpeg === "string") {
            const picture = new Uint8Array(Buffer.from(r.jpeg, "base64")),
              [w, h, frames, cols] = [num(r.w, 60, 640), num(r.h, 60, 640), num(r.frames, 1, 48), num(r.cols, 1, 12)];
            if (isJpeg(picture) && w && h && frames && cols) reel = { picture, w, h, frames, cols };
          }
          return jobs.report(j, { lease: String(body?.lease), ok: body?.ok === true, problems: problems(body?.problems), reel })
            ? json(jobs.show(j))
            : no(409, "Too late.");
        }
      }
      return no(404, "Nothing here.");
    }
    if (write) return no(405, "Nothing to change here.");
    if (a === "reel" && b) {
      const r = store.reel(b);
      return r ? file(req, r, "image/jpeg", { "content-security-policy": "default-src 'none'; sandbox" }) : no(404, "No picture.");
    }
    if (url.pathname === "/sprites.js") return file(req, sprites, TYPES.js);
    if (url.pathname === "/icon.svg") return file(req, readFileSync(join(import.meta.dir, "icon.svg")), TYPES.svg); // where the Library looks for it too
    const path = normalize(url.pathname === "/" ? "/index.html" : url.pathname), // no file here has a name that needs decoding
      full = join(WEB, path);
    if (!full.startsWith(WEB + "/") || !existsSync(full) || !path.includes(".")) return no(404, "Nothing here.");
    const type = TYPES[path.split(".").at(-1)!] ?? "application/octet-stream";
    return file(
      req,
      readFileSync(full),
      type,
      type === TYPES.html ? { "content-security-policy": arcadePolicy(req.headers.get("host")) } : {},
    );
  },
  error(e) {
    console.error(e);
    return no(500, "Something went wrong in here.");
  },
});
console.log(`arcade on ${server.port}: ${store.games().length} games${store.healed ? `, data restored from ${store.healed}` : ""}`);

for (const s of ["SIGTERM", "SIGINT"] as const)
  process.on(s, () => {
    jobs.close();
    server.stop(true);
    store.close();
    process.exit(0);
  });
