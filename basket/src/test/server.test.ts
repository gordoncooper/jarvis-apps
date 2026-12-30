import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "basket-"));
let base = "";
let child: ReturnType<typeof Bun.spawn>;
beforeAll(async () => {
  const port = 20000 + Math.floor(Math.random() * 20000);
  base = `http://localhost:${port}`;
  child = Bun.spawn(["bun", "--smol", join(import.meta.dir, "../src/server.ts")], {
    env: { ...process.env, PORT: String(port), DATA_DIR: join(dir, "basket") },
    stdout: "ignore",
    stderr: "inherit",
  });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/healthz`)).ok) return;
    } catch {
      await Bun.sleep(50);
    }
  }
  throw new Error("the server never answered");
});
afterAll(() => {
  child.kill();
  rmSync(dir, { recursive: true, force: true });
});

const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });
const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, {
    method,
    headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });
const post = (path: string, body: unknown, headers: Record<string, string> = {}) => send("POST", path, body, headers);

test("GET /healthz is ok", async () => {
  const r = await get("/healthz");
  expect(r.status).toBe(200);
  expect(await r.text()).toBe("ok\n");
});

test("add, list, tick, remove, and clear bought", async () => {
  const created = post("/api/items", { text: "  Milk  " });
  const r = await created;
  expect(r.status).toBe(201);
  const milk = (await r.json()) as { id: string; text: string; bought: boolean; added: number };
  expect(milk).toMatchObject({ text: "Milk", bought: false });
  expect(milk.id).toMatch(/^[0-9a-f]{16}$/);

  const eggs = (await (await post("/api/items", { text: "Eggs" })).json()) as { id: string };
  const listed = (await (await get("/api/list")).json()) as { items: { text: string }[] };
  expect(listed.items.map((i) => i.text)).toEqual(["Milk", "Eggs"]);

  const ticked = await post(`/api/items/${milk.id}/bought`, { bought: true });
  expect(ticked.status).toBe(200);
  expect(((await ticked.json()) as { bought: boolean }).bought).toBe(true);

  expect((await send("DELETE", `/api/items/${eggs.id}`)).status).toBe(200);
  const afterDel = (await (await get("/api/list")).json()) as { items: { text: string; bought: boolean }[] };
  expect(afterDel.items).toEqual([{ ...milk, bought: true }]);

  const bread = (await (await post("/api/items", { text: "Bread" })).json()) as { text: string };
  const cleared = await post("/api/clear", {});
  expect(cleared.status).toBe(200);
  expect(((await cleared.json()) as { items: { text: string }[] }).items.map((i) => i.text)).toEqual(["Bread"]);
  expect(bread.text).toBe("Bread");
});

test("bad input is refused in English", async () => {
  expect((await post("/api/items", { text: "  " })).status).toBe(400);
  expect(await (await post("/api/items", { text: "  " })).json()).toEqual({ error: "Type something." });
  expect(await (await post("/api/items", { text: "x".repeat(81) })).json()).toEqual({ error: "That's too long." });
  expect(await (await post("/api/items/not-an-id/bought", { bought: true })).json()).toEqual({ error: "Not on the list." });
  expect((await post("/api/items/abcdabcdabcdabcd/bought", { bought: true })).status).toBe(404);
  expect((await send("DELETE", "/api/items/abcdabcdabcdabcd")).status).toBe(404);
  const item = (await (await post("/api/items", { text: "Tea" })).json()) as { id: string };
  expect(await (await post(`/api/items/${item.id}/bought`, { bought: "yes" })).json()).toEqual({
    error: "Say whether it's bought.",
  });
});

test("only Basket's own page may change anything", async () => {
  expect((await post("/api/items", { text: "x" }, { origin: "https://elsewhere.example" })).status).toBe(403);
  expect(await (await post("/api/items", { text: "x" }, { origin: "https://elsewhere.example" })).json()).toEqual({
    error: "Only Basket's own page can do that.",
  });
  expect((await post("/api/items", { text: "x" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await fetch(`${base}/api/items`, { method: "POST", body: JSON.stringify({ text: "x" }) })).status).toBe(415);
  expect((await post("/api/items", "{", {})).status).toBe(400);
  expect((await post("/api/items", { text: "From here" }, { origin: base, "sec-fetch-site": "same-origin" })).status).toBe(201);
});

test("odd paths get an answer, and the server stays up", async () => {
  for (const p of ["/%", "/../server.ts", "/server.ts", "/store.ts", "/api", "/api/nope"]) {
    expect([p, (await get(p)).status]).toEqual([p, 404]);
  }
  expect((await post("/", {})).status).toBe(405);
  expect((await get("/healthz")).status).toBe(200);
});

test("the list is still there after a restart", async () => {
  const data = mkdtempSync(join(tmpdir(), "basket-restart-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const start = () =>
    Bun.spawn(["bun", "--smol", join(import.meta.dir, "../src/server.ts")], {
      env: { ...process.env, PORT: String(port), DATA_DIR: join(data, "basket") },
      stdout: "ignore",
      stderr: "inherit",
    });
  const wait = async (proc: ReturnType<typeof Bun.spawn>) => {
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`http://localhost:${port}/healthz`)).ok) return;
      } catch {
        await Bun.sleep(50);
      }
    }
    proc.kill();
    throw new Error("the server never answered");
  };
  let proc = start();
  await wait(proc);
  const created = await (
    await fetch(`http://localhost:${port}/api/items`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text: "Eggs" }),
    })
  ).json();
  proc.kill();
  await proc.exited;
  proc = start();
  await wait(proc);
  const again = await (await fetch(`http://localhost:${port}/api/list`)).json();
  proc.kill();
  rmSync(data, { recursive: true, force: true });
  expect(again).toEqual({ items: [created] });
});

// The sync tests get a server and a data directory of their own, the way the
// restart test does, so they start from an empty list no matter what the
// tests above left behind.
describe("POST /api/sync", () => {
  const dir = mkdtempSync(join(tmpdir(), "basket-sync-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const base = `http://localhost:${port}`;
  let child: ReturnType<typeof Bun.spawn>;

  beforeAll(async () => {
    child = Bun.spawn(["bun", "--smol", join(import.meta.dir, "../src/server.ts")], {
      env: { ...process.env, PORT: String(port), DATA_DIR: join(dir, "basket") },
      stdout: "ignore",
      stderr: "inherit",
    });
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(`${base}/healthz`)).ok) return;
      } catch {
        await Bun.sleep(50);
      }
    }
    throw new Error("the server never answered");
  });

  afterAll(() => {
    child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  const get = (path: string, headers: Record<string, string> = {}) => fetch(base + path, { headers });
  const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
    fetch(base + path, {
      method,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
    });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) => send("POST", path, body, headers);

  test("POST /api/sync applies waiting changes", async () => {
    const milk = (await (await post("/api/items", { text: "Milk" })).json()) as { id: string; added: number };
    const r = await post("/api/sync", {
      ops: [
        { op: "bought", id: milk.id, bought: true },
        { op: "add", id: "dddddddddddddddd", text: "Bread", added: 9 },
        { op: "delete", id: "ffffffffffffffff" },
      ],
    });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { items: { id: string; text: string; bought: boolean }[]; dropped: number };
    expect(body.dropped).toBe(0);
    expect(body.items.map((i) => i.text)).toEqual(["Milk", "Bread"]);
    expect(body.items[0].bought).toBe(true);
    expect((await (await get("/api/list")).json()) as { items: { text: string }[] }).toEqual({
      items: body.items,
    });

    const again = await post("/api/sync", {
      ops: [{ op: "add", id: "dddddddddddddddd", text: "Bread", added: 9 }],
    });
    expect(again.status).toBe(200);
    expect(((await again.json()) as { items: { text: string }[] }).items.map((i) => i.text)).toEqual(["Milk", "Bread"]);

    expect((await post("/api/sync", { ops: "nope" })).status).toBe(400);
    expect(await (await post("/api/sync", { ops: "nope" })).json()).toEqual({ error: "Send a list of changes." });
    expect(await (await post("/api/sync", {})).json()).toEqual({ error: "Send a list of changes." });
    expect((await post("/api/sync", { ops: [{ op: "add", id: "eeeeeeeeeeeeeeee", text: "  ", added: 1 }] })).status).toBe(400);
    expect(
      await (await post("/api/sync", { ops: [{ op: "add", id: "eeeeeeeeeeeeeeee", text: "  ", added: 1 }] })).json(),
    ).toEqual({ error: "Type something." });
    expect((await get("/api/list")).status).toBe(200);
    expect(((await (await get("/api/list")).json()) as { items: { text: string }[] }).items.map((i) => i.text)).toEqual([
      "Milk",
      "Bread",
    ]);
  });

  test("a retried add does not bring back a removed item", async () => {
    await post("/api/sync", { ops: [{ op: "add", id: "abababababababab", text: "Tea", added: 1 }] });
    expect((await send("DELETE", "/api/items/abababababababab")).status).toBe(200);
    const r = await post("/api/sync", { ops: [{ op: "add", id: "abababababababab", text: "Tea", added: 1 }] });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { items: { id: string }[] }).items.some((i) => i.id === "abababababababab")).toBe(false);
  });

  test("only Basket's own page may sync", async () => {
    expect((await post("/api/sync", { ops: [] }, { origin: "https://elsewhere.example" })).status).toBe(403);
    expect((await fetch(`${base}/api/sync`, { method: "POST", body: JSON.stringify({ ops: [] }) })).status).toBe(415);
  });
});