// The server as a page and a stranger meet it (src/server.ts), run as it is in the pod.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { standIn } from "./standin.ts";

const ME = "a".repeat(24),
  dir = mkdtempSync(join(tmpdir(), "arcade-")),
  mind = standIn();
let base = "",
  host = "",
  child: ReturnType<typeof Bun.spawn>;
beforeAll(async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  host = `localhost:${port}`;
  base = `http://${host}`;
  child = Bun.spawn(["bun", "--smol", join(import.meta.dir, "../src/server.ts")], {
    env: { ...process.env, PORT: String(port), DATA_DIR: join(dir, "arcade"), MODEL_URL: mind.url, PING_MS: "300" },
    stdout: "pipe",
    stderr: "pipe",
  });
  // Read child output
  (async () => {
    const utf = new TextDecoder();
    for await (const chunk of child.stdout!) process.stderr.write(`S:${utf.decode(chunk)}`);
  })();
  (async () => {
    const utf = new TextDecoder();
    for await (const chunk of child.stderr!) process.stderr.write(`E:${utf.decode(chunk)}`);
  })();
  for (let i = 0; i < 100; i++)
    try {
      if ((await fetch(`${base}/healthz`)).ok) return;
    } catch {
      await Bun.sleep(50);
    }
  throw new Error("the server never answered");
});
afterAll(() => {
  child.kill();
  mind.stop();
  rmSync(dir, { recursive: true, force: true });
});

const get = (path: string, headers = {}) => fetch(base + path, { headers, redirect: "manual" });
const post = (path: string, body: unknown, headers = {}) =>
  fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

test("the shelf starts with six games, each with a recording", async () => {
  const s = (await (await get("/api/shelf")).json()) as any;
  expect(s.games.length).toBe(6);
  expect(s.model.here).toBe(true);
  for (const g of s.games) {
    expect(g).toMatchObject({ maker: "House", house: true });
    expect(g.reel.frames).toBeGreaterThan(12);
    const r = await get(`/reel/${g.id}`);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
  }
});

test("scores go up by name, and nonsense doesn't", async () => {
  const say = (b: object) => post("/api/games/night-post/scores", { device: ME, ...b }).then((r) => r.status);
  expect(await say({ name: " Mia\u202e ", score: 41.6 })).toBe(200);
  for (const bad of [
    { name: "", score: 1 },
    { name: "x", score: "9" },
    { name: "x", score: null },
    { name: ["x"], score: 1 },
    { score: 5 },
    { name: "x", score: 5, device: "short" },
  ])
    expect(await say(bad)).toBe(400);
  expect(((await (await get("/api/games/night-post")).json()) as any).board).toMatchObject([{ name: "Mia", score: 42 }]);
  expect(await say({ name: "Leo", score: 1e300 })).toBe(200);
  expect(((await (await get("/api/games/night-post")).json()) as any).board[0]).toMatchObject({ name: "Leo", score: 1e12 });
  expect((await post("/api/games/nope/scores", { device: ME, name: "x", score: 1 })).status).toBe(404);
});

describe("only the arcade's own page may change anything", () => {
  const order = { request: "a goat", maker: "x", device: ME };
  test("not another site, nor a game in its frame", async () => {
    expect((await post("/api/jobs", order, { origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await post("/api/jobs", order, { origin: "null" })).status).toBe(403);
    expect((await post("/api/jobs", order, { "sec-fetch-site": "cross-site" })).status).toBe(403);
    expect((await fetch(`${base}/api/jobs`, { method: "POST", body: JSON.stringify(order) })).status).toBe(415); // what a plain form can send
  });
  test("the page itself may", async () =>
    expect((await post("/api/jobs", order, { origin: base, "sec-fetch-site": "same-origin" })).status).toBe(201));
});

test("odd requests get an answer, and the server stays up", async () => {
  for (const b of ["", "{", "null", "[]", "7", '{"device":{}}']) expect((await post("/api/jobs", b)).status).toBe(400);
  for (const p of [
    "/%",
    "/%00",
    "/..%2f..%2fetc%2fpasswd",
    "/../server.ts",
    "/server.ts",
    "/server/store.ts",
    "/fonts",
    "/api",
    "/api/games/%zz",
    "/reel/",
    "/play/",
    "/play/try/none",
    "/api/jobs/none",
  ])
    expect((await get(p)).status).toBe(404);
  expect((await post("/", {})).status).toBe(405);
  expect((await get("/healthz")).status).toBe(200);
});

describe("a game's page", () => {
  test("opened by itself, sends you to the arcade", async () => {
    const r = await get("/play/night-post", { "sec-fetch-dest": "document" });
    expect(r.status).toBe(302);
    expect(r.headers.get("location")).toBe("/#/game/night-post");
  });
  test("comes with its wall, and the arcade's page may frame nothing else", async () => {
    const g = await get("/play/night-post", { "sec-fetch-dest": "iframe" });
    expect(g.headers.get("content-security-policy")).toContain("sandbox allow-scripts");
    expect(g.headers.get("permissions-policy")).toContain("camera=()");
    const p = (await get("/")).headers.get("content-security-policy")!;
    expect(p).toContain(`frame-src ${host}/play/;`);
    for (const rule of ["script-src 'self';", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'"]) expect(p).toContain(rule);
    expect(p).not.toContain("'unsafe-inline'; script");
  });
});

test("an order, start to finish, over the line the page listens on", async () => {
  const ear = await get("/api/events"),
    heard: string[] = [],
    reader = ear.body!.getReader(),
    utf = new TextDecoder();
  (async () => {
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) return;
        heard.push(utf.decode(value));
      }
    } catch {}
  })();
  const j = (await (
    await post("/api/jobs", { request: "a goat <img src=x onerror=alert(1)>", maker: "<b>Leo</b>", device: ME })
  ).json()) as any;
  expect(j.device).toBe(ME.slice(0, 8));
  const now = async () => (await (await get(`/api/jobs/${j.id}`)).json()) as any;
  for (let i = 0; i < 200 && (await now()).state !== "trying"; i++) await Bun.sleep(20);
  expect((await get(`/play/try/${j.id}`)).status).toBe(200);
  const { lease } = (await (await post(`/api/jobs/${j.id}/claim`, { device: ME })).json()) as any;
  expect((await post(`/api/jobs/${j.id}/claim`, { device: ME })).status).toBe(409);
  const jpeg = readFileSync(join(import.meta.dir, "../src/games/night-post.jpg")).toString("base64");
  const r = await post(`/api/jobs/${j.id}/report`, {
    device: ME,
    lease,
    ok: true,
    problems: [],
    reel: { jpeg, w: 180, h: 320, frames: 24, cols: 6 },
  });
  const done = (await r.json()) as any;
  expect(done.state).toBe("ready");
  expect((await get(`/play/try/${j.id}`)).status).toBe(404);
  expect((await get(`/reel/${done.game}`)).status).toBe(200);
  const all = heard.join("");
  for (const e of ["event: hello", "event: text", '"state":"writing"', '"state":"ready"', "event: shelf"]) expect(all).toContain(e);
  expect(all).not.toContain(ME);
  reader.cancel();
});

test("a line with nothing to say still shows it's alive, so nothing on the way hangs up on it", async () => {
  const reader = (await get("/api/events")).body!.getReader(),
    utf = new TextDecoder();
  let heard = "";
  for (let i = 0; i < 20 && heard.split(": still here").length < 3; i++) heard += utf.decode((await reader.read()).value);
  expect(heard.split(": still here").length).toBeGreaterThanOrEqual(3);
  reader.cancel();
});

test("a picture that isn't one is dropped, and a stranger can't stop or paint someone's build", async () => {
  const j = (await (await post("/api/jobs", { request: "a goat", maker: "Leo", device: ME })).json()) as any,
    other = "b".repeat(24);
  expect((await post(`/api/jobs/${j.id}/stop`, { device: other })).status).toBe(403);
  expect((await post(`/api/jobs/${j.id}/plate`, { device: other, plate: [] })).status).toBe(400);
  expect((await post(`/api/jobs/${j.id}/plate`, { device: ME, plate: [{ c: 1, p: [1, 2, 3, 4] }] })).status).toBe(200);
  expect((await post(`/api/jobs/${j.id}/plate`, { device: ME, plate: [{ c: 1, p: ["x"] }] })).status).toBe(400);
  for (let i = 0; i < 200; i++) {
    if (((await (await get(`/api/jobs/${j.id}`)).json()) as any).state === "trying") break;
    await Bun.sleep(20);
  }
  const { lease } = (await (await post(`/api/jobs/${j.id}/claim`, { device: ME })).json()) as any,
    svg = Buffer.from("<svg onload=alert(1)>".repeat(40)).toString("base64");
  const done = (await (
    await post(`/api/jobs/${j.id}/report`, { device: ME, lease, ok: true, reel: { jpeg: svg, w: 180, h: 320, frames: 24, cols: 6 } })
  ).json()) as any;
  expect(done.state).toBe("ready");
  expect((await get(`/reel/${done.game}`)).status).toBe(404);
  expect(((await (await get(`/api/games/${done.game}`)).json()) as any).plate).toEqual([{ c: 1, p: [1, 2, 3, 4] }]);
});

/* ---------- take-down: the maker can pull their own game, nobody else can ---------- */

describe("taking a game down", () => {
  const OTHER = "b".repeat(24);

  /* The maker builds a game, then takes it down. */
  test("the maker can take their own game down", async () => {
    const j = (await (await post("/api/jobs", { request: "a ghost", maker: "Echo", device: ME })).json()) as any;
    for (let i = 0; i < 200; i++) {
      if (((await (await get(`/api/jobs/${j.id}`)).json()) as any).state === "trying") break;
      await Bun.sleep(20);
    }
    const { lease } = (await (await post(`/api/jobs/${j.id}/claim`, { device: ME })).json()) as any,
      jpeg = readFileSync(join(import.meta.dir, "../src/games/night-post.jpg")).toString("base64");
    const done = (await (
      await post(`/api/jobs/${j.id}/report`, { device: ME, lease, ok: true, reel: { jpeg, w: 180, h: 320, frames: 24, cols: 6 } })
    ).json()) as any;
    expect(done.state).toBe("ready");
    expect(((await (await get(`/api/games/${done.game}`)).json()) as any).maker).toBe("Echo");
    // The test sends device: ME to the take endpoint
    expect((await post(`/api/games/${done.game}/take`, { device: ME })).status).toBe(200);
    expect((await get(`/api/games/${done.game}`).then((r) => r.status))).toBe(404);
  });

  /* Non-owners are refused; the game stays. */
  test("only the maker can take the game; others are refused", async () => {
    const j = (await (await post("/api/jobs", { request: "a whisper", maker: "Echo", device: ME })).json()) as any;
    for (let i = 0; i < 200; i++) {
      if (((await (await get(`/api/jobs/${j.id}`)).json()) as any).state === "trying") break;
      await Bun.sleep(20);
    }
    const { lease } = (await (await post(`/api/jobs/${j.id}/claim`, { device: ME })).json()) as any,
      jpeg = readFileSync(join(import.meta.dir, "../src/games/night-post.jpg")).toString("base64");
    const done = (await (
      await post(`/api/jobs/${j.id}/report`, { device: ME, lease, ok: true, reel: { jpeg, w: 180, h: 320, frames: 24, cols: 6 } })
    ).json()) as any;
    expect((await post(`/api/games/${done.game}/take`, { device: OTHER })).status).toBe(403);
    expect((await get(`/api/games/${done.game}`).then((r) => r.status))).toBe(200);
  });

  /* A shelf game can't be taken by anyone. */
  test("house games can't be taken down by anybody", async () => {
    for (const g of (await (await get("/api/shelf")).json()).games) {
      if (!g.house) continue;
      expect((await post(`/api/games/${g.id}/take`, { device: ME })).status).toBe(403);
      expect((await post(`/api/games/${g.id}/take`, { device: OTHER })).status).toBe(403);
    }
  });

  /* Scores follow the game; copies survive. */
  test("scores go with the game; copies made from it survive", async () => {
    /* build a game */
    const j = (await (await post("/api/jobs", { request: "a spark", maker: "Echo", device: ME })).json()) as any;
    for (let i = 0; i < 200; i++) {
      if (((await (await get(`/api/jobs/${j.id}`)).json()) as any).state === "trying") break;
      await Bun.sleep(20);
    }
    const { lease } = (await (await post(`/api/jobs/${j.id}/claim`, { device: ME })).json()) as any,
      jpeg = readFileSync(join(import.meta.dir, "../src/games/night-post.jpg")).toString("base64");
    const done = (await (
      await post(`/api/jobs/${j.id}/report`, { device: ME, lease, ok: true, reel: { jpeg, w: 180, h: 320, frames: 24, cols: 6 } })
    ).json()) as any;
    const gid = done.game;

    /* add a score */
    expect((await post(`/api/games/${gid}/scores`, { device: ME, name: "Sasha", score: 100 })).status).toBe(200);
    const board = (await (await get(`/api/games/${gid}/board`)).json()) as any;
    expect(board.find((s: any) => s.name === "Sasha")).toBeTruthy();

    /* build a copy (fork) */
    const k = (await (await post("/api/jobs", { request: "a spark, brighter", maker: "Echo", device: ME, parent: gid, broke: false })).json()) as any;
    for (let i = 0; i < 200; i++) {
      if (((await (await get(`/api/jobs/${k.id}`)).json()) as any).state === "trying") break;
      await Bun.sleep(20);
    }
    const { lease: lease2 } = (await (await post(`/api/jobs/${k.id}/claim`, { device: ME })).json()) as any;
    const fork = (await (
      await post(`/api/jobs/${k.id}/report`, { device: ME, lease: lease2, ok: true, reel: { jpeg, w: 180, h: 320, frames: 24, cols: 6 } })
    ).json()) as any;
    expect((await get(`/api/games/${fork.game}`).then((r) => r.status))).toBe(200);

    /* now take down the original */
    expect((await post(`/api/games/${gid}/take`, { device: ME })).status).toBe(200);
    expect((await get(`/api/games/${gid}`).then((r) => r.status))).toBe(404);

    /* fork survives */
    expect((await get(`/api/games/${fork.game}`).then((r) => r.status))).toBe(200);

    /* scores are gone */
    const board2 = (await (await get(`/api/games/${gid}/board`)).json()) as any;
    expect(board2.length).toBe(0);
  });
});
