// Runs the real server in a folder of its own, with stand-ins for the web and GitHub, and puts the made-up library in
// it the way a person would: notes written, files dropped in, a repository and pages by address.

import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";

export const LIBRARY = join(import.meta.dir, "library");
export const walk = (dir: string): string[] => readdirSync(dir).sort().flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? walk(path) : [path]; });

/** A web server and a GitHub made of the library. `repo` can be pointed at another folder, to try a change. */
export function web(at: { pages?: string; repo?: string } = {}) {
  const pages = at.pages ?? join(LIBRARY, "pages"), folder = mkdtempSync(join(tmpdir(), "recall-web-"));
  const stand = { repo: at.repo ?? join(LIBRARY, "repo"), commit: "a".repeat(40), asked: [] as string[], url: "", host: "", stop() { server.stop(true); rmSync(folder, { recursive: true, force: true }); } };
  const server = Bun.serve({
    port: 0, hostname: "127.0.0.1",
    fetch(req) {
      const { pathname } = new URL(req.url);
      stand.asked.push(pathname);
      if (/^\/example\/tidepool\/archive\/HEAD\.tar\.gz$/.test(pathname)) return Response.redirect(`${stand.url}/tar/${stand.commit}`, 302);
      if (pathname.startsWith("/tar/")) {
        const top = join(folder, `tidepool-${stand.commit}`);
        rmSync(top, { recursive: true, force: true });
        cpSync(stand.repo, top, { recursive: true });
        const made = Bun.spawnSync(["tar", "-czf", "-", "-C", folder, `tidepool-${stand.commit}`]);
        return new Response(made.stdout as BlobPart as BodyInit, { headers: { "content-type": "application/x-gzip" } });
      }
      const file = Bun.file(join(pages, decodeURIComponent(pathname).replaceAll("..", "")));
      return file.size ? new Response(file, { headers: { "content-type": "text/html; charset=utf-8", etag: `"${file.lastModified}"` } }) : new Response("no", { status: 404 });
    },
  });
  stand.host = `127.0.0.1:${server.port}`;
  stand.url = `http://${stand.host}`;
  return stand;
}

const free = () => { const s = Bun.serve({ port: 0, fetch: () => new Response() }); const { port } = s; s.stop(true); return port!; };

export type Recall = Awaited<ReturnType<typeof start>>;
/** The server, answering. `env` is added to what it's told (with SAYS, a file, for what it complains of), and `code` is where it is: another version's, to go there and back. */
export async function start(env: Record<string, string> = {}, data = mkdtempSync(join(tmpdir(), "recall-data-")), code = join(import.meta.dir, "../src")) {
  // A port that was free a moment ago may have been taken since, and then it ends at once.
  return (await tried(env, data, code)) ?? (await tried(env, data, code)) ?? Promise.reject(new Error("Recall didn't start"));
}
async function tried(env: Record<string, string>, data: string, code: string) {
  const port = free(), appsPort = free(), housePort = free(), writePort = free();
  mkdirSync(data, { recursive: true });
  const child = Bun.spawn([process.execPath, "--no-install", join(code, "server.ts")], {
    // RECALL_PORT and the like are what a cluster puts in a pod beside a Service called recall.
    env: { PATH: process.env.PATH, HOME: "/tmp", RECALL_SERVICE_HOST: "10.0.0.1", RECALL_SERVICE_PORT: "80", RECALL_PORT: "tcp://10.0.0.1:80", RECALL_DATA: data, RECALL_LISTEN: String(port), RECALL_LISTEN_APPS: String(appsPort), RECALL_LISTEN_HOUSE: String(housePort), RECALL_LISTEN_WRITE: String(writePort), RECALL_LISTEN_MCP: String(appsPort), ...env }, stdout: "ignore", stderr: env.SAYS ? Bun.file(env.SAYS) : process.env.QUIET ? "ignore" : "inherit",
  });
  const url = `http://127.0.0.1:${port}`;
  /** A device on the network, with the cookie it was given, if any. */
  const device = (name = "") => {
    let cookie = name;
    const send = async (path: string, init: RequestInit = {}): Promise<Response> => { const res = await fetch(url + path, { ...init, headers: { ...(cookie && { cookie }), ...(init.headers as Record<string, string>) } }); const set = res.headers.get("set-cookie"); if (set) cookie = set.split(";")[0]!; return res; };
    const it = {
      send, get cookie() { return cookie; },
      ask: async <T = any>(path: string, body?: unknown, method = body === undefined ? "GET" : "POST"): Promise<T> => (await (await send(path, { method, body: body === undefined ? undefined : body instanceof Blob ? body : JSON.stringify(body) })).json()) as T,
      /** The last word on a query: after its meaning, where there is one. */
      async find(q: string, more = ""): Promise<any> { const text = await (await send(`/api/find?q=${encodeURIComponent(q)}${more}`)).text(); return JSON.parse(text.trim().split("\n").at(-1)!); },
      /** Where a shelf (0 to 2) has its notes or files. */
      async source(kind: string, shelf = 0): Promise<any> { return (await it.ask("/api/state")).sources.find((s: any) => s.kind === kind && s.shelf === shelf && !s.told); },
    };
    return it;
  };
  /** One of the doors for other apps, for a caller at this address of the machine's own, which the connection comes from. */
  const way = (port: number, localAddress = "127.0.0.1", more: Record<string, string> = {}) => {
    const at = `http://127.0.0.1:${port}`, post = (body: string) => new Promise<string>((done, fail) => { const req = request(at, { method: "POST", localAddress, headers: { "content-type": "application/json", ...more } }, (res) => { let said = ""; res.setEncoding("utf8"); res.on("data", (part) => { said += part; }); res.on("end", () => done(said)); }); req.on("error", fail); req.end(body); });
    const call = async (name: string, args: object = {}): Promise<any> => { const { result, error } = JSON.parse(await post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }))); return error ? { content: [{ text: `ERROR ${error.message}` }], isError: true } : result; };
    return { at, call, tool: async (name: string, args: object = {}): Promise<string> => (await call(name, args)).content[0].text };
  };
  const me = device(), { ask } = me;
  const recall = {
    url, data, child, ...me, get cookie() { return me.cookie; }, device, apps: way(appsPort), house: way(housePort), write: way(writePort), /** The one that writes, for the app at this address. */ from: (address: string, headers = {}) => way(writePort, address, headers),
    /** Until everything is read, and learned if `learned`. */
    async settle(learned = false, ms = 600_000): Promise<any> {
      for (const until = Date.now() + ms; Date.now() < until; await Bun.sleep(100)) {
        const s = await ask("/api/state");
        if (s.sources.every((x: any) => !x.waiting && x.state !== "waiting" && x.state !== "reading") && !(learned && s.unlearned)) return s;
      }
      throw new Error("Recall didn't settle");
    },
    async stop(signal: NodeJS.Signals = "SIGKILL") { child.kill(signal); await child.exited; },
  };
  const up = async () => { try { const said = await (await fetch(`${url}/healthz`)).text(); await fetch(recall.apps.at); if (!code.includes("0.1.0")) await fetch(recall.house.at); return said === "ok\n" && child.exitCode === null; } catch { return false; } };
  for (let i = 0; i < 400 && child.exitCode === null; i++) { if (await up()) return recall; await Bun.sleep(50); }
  await recall.stop();
  return null;
}

/** Puts the library in, on My apps, so that the page and the door find the same, and waits until it's read. Returns where each file of it went. */
export async function feed(recall: Recall, stand: ReturnType<typeof web>, learned = false, shelf = 1): Promise<Map<string, number>> {
  const where = new Map<string, number>();
  for (const path of walk(join(LIBRARY, "notes"))) where.set(relative(LIBRARY, path), (await recall.ask("/api/note", { text: await Bun.file(path).text(), shelf })).id);
  for (const path of walk(join(LIBRARY, "files"))) where.set(relative(LIBRARY, path), (await recall.ask(`/api/file?name=${encodeURIComponent(relative(join(LIBRARY, "files"), path))}&shelf=${shelf}`, Bun.file(path))).id);
  const repo = (await recall.ask("/api/add", { address: "https://github.com/example/tidepool", shelf })).id;
  const pages = new Map<number, string>();
  for (const path of walk(join(LIBRARY, "pages"))) { const name = relative(join(LIBRARY, "pages"), path); pages.set((await recall.ask("/api/add", { address: `${stand.url}/${encodeURIComponent(name)}`, shelf })).id, `pages/${name}`); }
  await recall.settle(learned);
  for (const [source, name] of pages) { const { docs } = await recall.ask(`/api/docs?source=${source}`); if (docs[0]) where.set(name, docs[0].id); }
  for (let page = 1; ; page++) { const { docs } = await recall.ask(`/api/docs?source=${repo}&page=${page}`); if (!docs.length) break; for (const d of docs) where.set(`repo/${d.key}`, d.id); }
  return where;
}
