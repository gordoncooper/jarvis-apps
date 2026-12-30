import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const dir = mkdtempSync(join(tmpdir(), "basket-page-"));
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

test("the page is Basket", async () => {
  const r = await fetch(`${base}/`);
  expect(r.status).toBe(200);
  expect(r.headers.get("content-type")).toContain("text/html");
  const html = await r.text();
  expect(html).toContain("<h1>Basket</h1>");
  expect(html).toContain("Milk, eggs, …");
  expect(html).toContain("Nothing on the list.");
  expect(html).toContain("Clear bought");
  expect(html).toContain('id="add"');
  expect(html).toContain('id="item"');
  expect(html).toContain('id="list"');
  expect(html).toContain('id="empty"');
  expect(html).toContain('id="clear"');
  expect(html).toContain('id="notice"');
  expect(html).toContain('id="away"');
  expect(html).toContain('src="/app.js"');
  expect(html).toContain('href="/page.css"');
  expect(html).toContain('href="/icon.svg"');
});

test("the page's files are served", async () => {
  expect((await fetch(`${base}/app.js`)).status).toBe(200);
  expect((await fetch(`${base}/page.css`)).status).toBe(200);
  const icon = await fetch(`${base}/icon.svg`);
  expect(icon.status).toBe(200);
  expect(icon.headers.get("content-type")).toContain("image/svg+xml");
});

test("?source=sample is a list you can look at", async () => {
  const js = await (await fetch(`${base}/app.js`)).text();
  expect(js).toContain('get("source") === "sample"');
  expect(js).toContain('text: "Milk"');
  expect(js).toContain('text: "Eggs"');
  expect(js).toContain("bought: true");
  expect(js).toContain('text: "The olive oil from the place by the station"');
});

test("a ticked box is leaf, and a long line wraps under it", async () => {
  const css = await (await fetch(`${base}/page.css`)).text();
  expect(css).toContain("accent-color: var(--leaf)");
  expect(css).toContain("flex-shrink: 0");
  expect(css).toMatch(/#list li \{[^}]*align-items: flex-start/s);
  expect(css).toMatch(/#list label \{[^}]*align-items: flex-start/s);
});

test("the item field can shrink so Add stays on the phone", async () => {
  const css = await (await fetch(`${base}/page.css`)).text();
  expect(css).toMatch(/#item \{[^}]*min-width: 0/s);
});

test("a long word wraps instead of pushing × off the phone", async () => {
  const css = await (await fetch(`${base}/page.css`)).text();
  expect(css).toMatch(/#list label \{[^}]*min-width: 0/s);
  expect(css).toMatch(/#list label span \{[^}]*min-width: 0/s);
  expect(css).toMatch(/#list label span \{[^}]*overflow-wrap: anywhere/s);
});

test("one press adds one item", async () => {
  const js = await (await fetch(`${base}/app.js`)).text();
  expect(js).toContain("let adding = false;");
  expect(js).toContain("if (adding) return;");
  expect(js).toContain("adding = true;");
  expect(js).toMatch(/finally \{\s*adding = false;/s);
});

test("the × sits with the words and the box", async () => {
  const css = await (await fetch(`${base}/page.css`)).text();
  expect(css).toMatch(/#list li > button \{[^}]*padding: 0;/s);
  expect(css).toMatch(/#list li > button \{[^}]*display: flex/s);
  expect(css).toMatch(/#list li > button \{[^}]*align-items: flex-start/s);
});

test("the away banner stays on a long list", async () => {
  const css = await (await fetch(`${base}/page.css`)).text();
  expect(css).toMatch(/#away \{[^}]*position: sticky/s);
  expect(css).toMatch(/#away \{[^}]*top: 0/s);
  expect(css).toMatch(/#away \{[^}]*z-index: 1/s);
  const js = await (await fetch(`${base}/app.js`)).text();
  expect(js).toContain("from \"./away.js\"");
  expect(js).toContain("notice.textContent = \"\"");
});

test("the page can go on the home screen", async () => {
  const html = await (await fetch(`${base}/`)).text();
  expect(html).toContain('rel="manifest"');
  expect(html).toContain("/manifest.webmanifest");
  expect(html).toContain('rel="apple-touch-icon"');
  expect(html).toContain("/icon.png");
  expect(html).toContain('apple-mobile-web-app-title" content="Basket"');
  const manifest = await fetch(`${base}/manifest.webmanifest`);
  expect(manifest.status).toBe(200);
  expect(manifest.headers.get("content-type")).toContain("manifest");
  const body = (await manifest.json()) as { name: string; short_name: string; display: string; start_url: string };
  expect(body).toMatchObject({
    name: "Basket",
    short_name: "Basket",
    display: "standalone",
    start_url: "/",
  });
  const png = await fetch(`${base}/icon.png`);
  expect(png.status).toBe(200);
  expect(png.headers.get("content-type")).toContain("image/png");
});

test("the service worker is served and does not cache /api/", async () => {
  const r = await fetch(`${base}/sw.js`);
  expect(r.status).toBe(200);
  const sw = await r.text();
  expect(sw).toContain('const CACHE = "basket"');
  expect(sw).toContain('url.pathname.startsWith("/api/")');
  expect(sw).toContain("return;");
  const js = await (await fetch(`${base}/app.js`)).text();
  expect(js).toContain('navigator.serviceWorker.register("/sw.js")');
});

test("a busy catch-up does not show the away banner", async () => {
  const js = await (await fetch(`${base}/app.js`)).text();
  expect(js).toContain('r.status === "busy"');
  expect(js).not.toMatch(/r\.status === "away" \|\| r\.status === "busy"/);
});