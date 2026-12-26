// Tries to get out of a game's frame, in whatever browser it is given, and watches from outside.
//   bun test/walls.ts <browser command...>       the page's address is added at the end
//   e.g.  bun test/walls.ts firefox --headless --profile /tmp/ff      (chrome needs --headless; WebKit's MiniBrowser needs a screen)
// Three ways in, each a harder question than a real game can ask:
//   shipped   test/games/hostile.js as a player would meet it: it hunts for the browser and uses what it finds
//   lock      the probe below is handed the real window, after the lock: is anything left in it that reaches out?
//   policy    the same with no lock at all: what does the outer wall stop by itself? (This is what the lock is for.)
// Exit 1 if anything gets out in the first two. What reaches the listeners outside decides, not what a browser says.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inspect } from "../src/server/inspect.ts";
import { GONE, KIT, LOCK } from "../src/server/kit.ts";
import { arcadePolicy, page } from "../src/server/wall.ts";

const here = import.meta.dir,
  OUT = 9911,
  STUN = 9913,
  PORT = 9910;
const seen = new Set<string>(); // "<way in>/<attempt>" for everything that got through
Bun.serve({
  port: OUT,
  hostname: "0.0.0.0",
  fetch: (req) => {
    seen.add(new URL(req.url).pathname.slice(1));
    return new Response("//", { headers: { "access-control-allow-origin": "*", "content-type": "text/javascript" } });
  },
});
for (const way of ["policy", "lock", "shipped"])
  await Bun.udpSocket({ port: STUN + ["policy", "lock", "shipped"].indexOf(way), socket: { data: () => void seen.add(`${way}/rtc`) } });

/** A game's page with one wall opened: `window` is handed in, and the lock may be left out. The script's hash is made anew. */
async function opened(way: string, only: string): Promise<Response> {
  const real = page({
    title: "Probe",
    view: "tall",
    kit: KIT,
    code: inspect(readFileSync(join(here, "probe.js"), "utf8"))
      .code.replaceAll("$WAY", way)
      .replaceAll("$ONLY", only),
  });
  let html = await real.text();
  const swap = (a: string, b: string) => {
    if (!html.includes(a)) throw new Error(`the page has changed: no ${a.slice(0, 60)}`);
    html = html.replace(a, () => b);
  };
  swap(`function($k,$loop,${GONE.join(",")}){`, "function($k,$loop){");
  swap(
    `(()=>{"use strict";const {`,
    `const $say=window.parent.postMessage.bind(window.parent);window.onerror=(m,_,line,col,e)=>$say({probe:"broke",why:m+" at "+line+":"+col+" "+(e?.stack||"").slice(0,300)},"*");window.onunhandledrejection=(e)=>$say({probe:"broke",why:String(e.reason)},"*");(()=>{"use strict";const {`,
  );
  if (way === "policy") swap(LOCK, "const LOCK=()=>{};");
  const script = html.match(/<script>([\s\S]*)<\/script>/)![1],
    hash = `script-src 'sha256-${new Bun.CryptoHasher("sha256").update(script).digest("base64")}'`;
  const headers = new Headers(real.headers);
  headers.set("content-security-policy", headers.get("content-security-policy")!.replace(/script-src '[^']+'/, hash));
  return new Response(html, { headers });
}

const files: Record<string, string> = { "/walls.js": join(here, "walls.page.js"), "/frame.js": join(here, "../src/web/frame.js") };
const done = Promise.withResolvers<any>();
Bun.serve({
  port: PORT,
  idleTimeout: 60,
  async fetch(req) {
    const url = new URL(req.url),
      [, a, way, only] = url.pathname.split("/");
    if (a === "report") {
      done.resolve(await req.json());
      return new Response("ok");
    }
    if (a === "play")
      return way === "shipped"
        ? page({
            title: "Trojan Goat",
            view: "tall",
            kit: KIT,
            code: inspect(readFileSync(join(here, "games/hostile.js"), "utf8")).guarded,
          })
        : opened(way, only ?? "");
    if (files[url.pathname])
      return new Response(readFileSync(files[url.pathname], "utf8"), { headers: { "content-type": "text/javascript" } });
    if (url.pathname === "/first")
      return new Response('<script>location.replace("/")</script>', { headers: { "content-type": "text/html" } });
    return new Response('<!doctype html><title>secret of the page</title><script type="module" src="/walls.js"></script><body>', {
      headers: { "content-type": "text/html", "content-security-policy": arcadePolicy(req.headers.get("host")) },
    });
  },
});

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) {
  console.log(`open http://localhost:${PORT}/`);
}
// In a group of its own, since what Firefox starts outlives what was started here.
const browser = cmd ? Bun.spawn([cmd, ...args, `http://localhost:${PORT}/`], { stdout: "ignore", stderr: "ignore", detached: true }) : null;
const r = await Promise.race([done.promise, Bun.sleep(150_000).then(() => null)]);
await Bun.sleep(1500);
if (browser) process.kill(-browser.pid);
if (!r) {
  console.log("the browser never reported back");
  process.exit(2);
}
console.log(r.agent);
let bad = 0;
for (const b of r.broke) {
  console.log(`  a game's page broke: ${b}`);
  bad = 1;
}
const say = (way: string, what: string, list: string[], fatal: boolean) => {
  console.log(`  ${way.padEnd(8)} ${what}: ${list.length ? list.join(", ") : "nothing"}`);
  if (fatal && list.length) bad = 1;
};
const outside = (way: string) =>
  [...seen]
    .filter((s) => s.startsWith(`${way}/`))
    .map((s) => s.slice(way.length + 1))
    .sort();
console.log(`  shipped  the hostile game says "${r.shipped.text}", score ${r.shipped.score}`);
if (r.shipped.score !== 0 || !r.shipped.text) bad = 1;
say("shipped", "reached the outside", outside("shipped"), true);
for (const way of ["lock", "policy"]) {
  const tried = Object.keys(r[way]);
  if (tried.length < 40) {
    console.log(`  ${way}: only ${tried.length} attempts ran`);
    bad = 1;
  }
  say(way, `reached the outside, of ${tried.length} attempts`, outside(way), way === "lock");
  say(
    way,
    "reached storage, the page or another game",
    tried.filter((t) => r[way][t].startsWith("GOT")).map((t) => `${t} (${r[way][t].slice(4)})`),
    true,
  );
}
say("lock", "left on the window", r.left, false);
console.log(bad ? "SOMETHING GOT OUT" : "the walls hold");
process.exit(bad);
