import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import type { Config } from "../config.js";
import { chooseResolution, type Reading, type Resolution, type Store } from "../storage/sqliteStore.js";
import { QueueFullError, type ReadingQueue } from "../ingest/readingQueue.js";
import type { AlertEvaluator } from "../alerts/evaluate.js";
import { ApiError, identify, requireKind } from "./auth.js";
import { SlidingLimiter } from "./rateLimit.js";
import { findExtremes } from "../util/extremes.js";
import { log } from "../util/log.js";

interface Parts {
  config: Config;
  store: Store;
  queue: ReadingQueue;
  evaluator: AlertEvaluator;
  readOnly: boolean;
}

const DEFAULT_LIMIT = 5000;
const HARD_LIMIT = 50_000;

export function createRouter(parts: Parts): RequestListener {
  const limiter = new SlidingLimiter(parts.config.auth.api_limit_per_minute, 60_000);
  return async (req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    try {
      if (url.pathname === "/healthz") return healthz(parts, res);
      if (url.pathname.startsWith("/api/v2/")) {
        throw new ApiError(410, "gone", "Version 2 of the API has been removed. See docs/http-api.md.");
      }
      const caller = await identify(req, parts);
      // Holding agents back would only make them send more later on.
      if (caller.kind !== "agent") {
        const wait = limiter.hit(caller.id);
        if (wait > 0) {
          res.setHeader("Retry-After", Math.ceil(wait / 1000));
          throw new ApiError(429, "slow_down", `Too many requests. Wait ${Math.ceil(wait / 1000)} s.`);
        }
      }
      await dispatch(parts, req, res, url, caller);
    } catch (err) {
      sendError(res, err);
    }
  };
}

type Caller = Awaited<ReturnType<typeof identify>>;

async function dispatch(parts: Parts, req: IncomingMessage, res: ServerResponse, url: URL, caller: Caller) {
  const path = url.pathname.replace(/^\/api\/v3/, "");
  const route = `${req.method} ${path.replace(/^\/channels\/[^/]+/, "/channels/:name")}`;
  const name = decodeURIComponent(path.split("/")[2] ?? "");

  switch (route) {
    case "POST /readings":
      requireKind(caller, "agent", "admin");
      return postReadings(parts, req, res, caller);
    case "GET /channels/:name/readings":
      requireKind(caller, "agent", "reader", "admin");
      return getReadings(parts, res, url, name);
    case "GET /channels/:name/extremes": {
      requireKind(caller, "reader", "admin");
      const { from, to } = range(url);
      const points = parts.store.readRange(name, from, to, "minute", HARD_LIMIT);
      if (!points) throw new ApiError(404, "no_such_channel", `There is no channel called "${name}".`);
      const prominence = Number(url.searchParams.get("prominence") ?? 0.3);
      return sendJson(res, 200, { extremes: findExtremes(points as never, prominence) });
    }
    default:
      throw new ApiError(404, "no_such_route", `Nothing answers to ${req.method} ${url.pathname}.`);
  }
}

async function postReadings(parts: Parts, req: IncomingMessage, res: ServerResponse, caller: Caller) {
  if (parts.readOnly) throw new ApiError(403, "read_only", "This server was started with --read-only.");
  const body = await readJson(req, parts.config.server.max_body_kb);
  const { batch, readings } = body as { batch?: string; readings?: unknown[] };
  if (!batch || !Array.isArray(readings)) throw new ApiError(422, "bad_request", "Needs batch and readings.");
  if (readings.length > parts.config.ingest.max_batch) {
    throw new ApiError(422, "bad_request", `At most ${parts.config.ingest.max_batch} readings in one batch.`);
  }

  const now = Date.now();
  const latestAllowed = now + parts.config.ingest.clock_skew_s * 1000;
  const earliestAllowed = now - parts.config.ingest.accept_backfill_days * 86_400_000;
  const good: Reading[] = [];
  const refused: Array<{ index: number; code: string }> = [];

  readings.forEach((item, index) => {
    const r = item as { channel: string; at: string; value: number; quality?: Reading["quality"] };
    const at = Date.parse(r.at);
    if (typeof r.value !== "number" || !Number.isFinite(r.value)) refused.push({ index, code: "not_a_number" });
    else if (at > latestAllowed) refused.push({ index, code: "clock_skew" });
    else if (at < earliestAllowed) refused.push({ index, code: "too_old" });
    else good.push({ channel: r.channel, at, value: r.value, quality: r.quality ?? "ok" });
  });
  if (refused.some((r) => r.code === "clock_skew")) {
    log.warn("[clock_skew] agent is ahead of us, check its clock", { agent: caller.id });
  }

  try {
    const accepted = good.length > 0 ? await parts.queue.add(caller.id, batch, good) : 0;
    sendJson(res, 202, { accepted, refused });
  } catch (err) {
    if (err instanceof QueueFullError) res.setHeader("Retry-After", err.retryAfterS);
    throw new ApiError(503, "store_busy", (err as Error).message);
  }
}

function getReadings(parts: Parts, res: ServerResponse, url: URL, name: string) {
  const { from, to } = range(url);
  const resolution = (url.searchParams.get("resolution") as Resolution | null) ?? chooseResolution(from, to);
  const limit = Math.min(Number(url.searchParams.get("limit") ?? DEFAULT_LIMIT), HARD_LIMIT);

  if (resolution === "raw" || resolution === "minute") {
    const oldest = parts.store.oldestRawSample(name);
    if (oldest !== null && from < oldest && parts.config.retention.raw_days > 0) {
      const day = new Date(oldest).toISOString().slice(0, 10);
      throw new ApiError(409, "resolution_gone", `Raw samples before ${day} have been thinned.`, { finest: "hour" });
    }
  }
  const readings = parts.store.readRange(name, from, to, resolution, limit);
  if (!readings) throw new ApiError(404, "no_such_channel", `There is no channel called "${name}".`);
  sendJson(res, 200, { channel: name, resolution, readings });
}

function range(url: URL): { from: number; to: number } {
  const to = Date.parse(url.searchParams.get("to") ?? "") || Date.now();
  const from = Date.parse(url.searchParams.get("from") ?? "") || to - 48 * 3_600_000;
  if (from >= to) throw new ApiError(422, "bad_request", "from has to come before to.", { field: "from" });
  return { from, to };
}

function healthz(parts: Parts, res: ServerResponse): void {
  try {
    parts.store.db.prepare("SELECT 1").get();
    res.writeHead(200, { "Content-Type": "text/plain" }).end("ok\n");
  } catch {
    res.writeHead(503, { "Content-Type": "text/plain" }).end("store_busy\n");
  }
}

async function readJson(req: IncomingMessage, maxKb: number): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > maxKb * 1024) throw new ApiError(413, "too_big", `The body is larger than ${maxKb} kB.`);
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new ApiError(422, "bad_request", "The body is not JSON.");
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(body));
}

function sendError(res: ServerResponse, err: unknown): void {
  if (err instanceof ApiError) {
    return sendJson(res, err.status, { error: { code: err.code, message: err.message, ...err.extra } });
  }
  log.error("request failed", { reason: err instanceof Error ? err.stack : String(err) });
  sendJson(res, 500, { error: { code: "our_fault", message: "Something broke. The server's log has the details." } });
}
