// Basket's server: the list over HTTP, and the page's files when there are any. Bun runs it as it is.
import { existsSync, readFileSync } from "node:fs";
import { join, normalize } from "node:path";
import { openStore, Rejected } from "./store.ts";

const PORT = Number(process.env.PORT ?? 8080),
  DATA = process.env.DATA_DIR ?? "/data/basket",
  WEB = join(import.meta.dir, "web");
const store = openStore(DATA);
const ID_RE = /^[0-9a-f]{16}$/;

/* ---------- answers ---------- */

const json = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const no = (status: number, why: string) => json({ error: why }, status);
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8",
  css: "text/css; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  svg: "image/svg+xml",
  webmanifest: "application/manifest+json",
  json: "application/json",
  png: "image/png",
  txt: "text/plain; charset=utf-8",
};
const tag = (body: string | Uint8Array) => `"${new Bun.CryptoHasher("sha1").update(body).digest("hex").slice(0, 16)}"`;
const file = (req: Request, body: Uint8Array<ArrayBuffer> | string, type: string) => {
  const etag = tag(body),
    headers = {
      "content-type": type,
      etag,
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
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

const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    try {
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
          return no(403, "Only Basket's own page can do that.");
        if (req.method !== "DELETE") {
          if (!req.headers.get("content-type")?.startsWith("application/json")) return no(415, "Send JSON.");
          try {
            body = await req.json();
          } catch {
            return no(400, "That isn't JSON.");
          }
        }
      }

      if (a === "api") {
        if (b === "list" && !write) return json({ items: store.list() });
        if (b === "items" && !c && write) return json(store.add(body?.text), 201);
        if (b === "items" && c && d === "bought" && write) {
          if (!ID_RE.test(c)) return no(404, "Not on the list.");
          if (typeof body?.bought !== "boolean") return no(400, "Say whether it's bought.");
          const item = store.setBought(c, body.bought);
          return item ? json(item) : no(404, "Not on the list.");
        }
        if (b === "items" && c && !d && write && req.method === "DELETE") {
          if (!ID_RE.test(c)) return no(404, "Not on the list.");
          return store.remove(c) ? json({ ok: true }) : no(404, "Not on the list.");
        }
        if (b === "clear" && write) return json({ items: store.clearBought() });
        if (b === "sync" && write) {
          if (!Array.isArray(body?.ops)) return no(400, "Send a list of changes.");
          if (body.ops.length > 200) return no(400, "The list is full.");
          return json(store.sync(body.ops));
        }
        return no(404, "Nothing here.");
      }
      if (write) return no(405, "Nothing to change here.");

      if (url.pathname === "/icon.svg") {
        const at = join(import.meta.dir, "icon.svg"); // the page card adds it
        return existsSync(at) ? file(req, readFileSync(at), TYPES.svg) : no(404, "Nothing here.");
      }
      const path = normalize(url.pathname === "/" ? "/index.html" : url.pathname), // no file here has a name that needs decoding
        full = join(WEB, path);
      if (!full.startsWith(WEB + "/") || !existsSync(full) || !path.includes(".")) return no(404, "Nothing here.");
      const type = TYPES[path.split(".").at(-1)!] ?? "application/octet-stream";
      return file(req, readFileSync(full), type);
    } catch (e) {
      if (e instanceof Rejected) return no(e.status, e.message);
      throw e;
    }
  },
  error(e) {
    console.error(e);
    return no(500, "Something went wrong in here.");
  },
});
console.log(`basket on ${server.port}`);