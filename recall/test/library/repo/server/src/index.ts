import { createServer } from "node:http";
import { parseArgs } from "node:util";
import { loadConfig, printConfig, type Config } from "./config.js";
import { openStore } from "./storage/sqliteStore.js";
import { migrate } from "./storage/migrations.js";
import { scheduleRetention } from "./storage/retention.js";
import { ReadingQueue } from "./ingest/readingQueue.js";
import { AlertEvaluator } from "./alerts/evaluate.js";
import { createNotifier } from "./alerts/notify.js";
import { createRouter } from "./http/router.js";
import { ensureSetupCode } from "./http/auth.js";
import { log } from "./util/log.js";

const { values: args } = parseArgs({
  options: {
    config: { type: "string" },
    data: { type: "string" },
    listen: { type: "string" },
    "read-only": { type: "boolean", default: false },
    "print-config": { type: "boolean", default: false },
  },
});

async function main(): Promise<void> {
  const config: Config = loadConfig({
    file: args.config ?? process.env.TIDEPOOL_CONFIG,
    overrides: { "server.listen": args.listen, dataDir: args.data },
  });

  if (args["print-config"]) {
    printConfig(config);
    return;
  }

  const readOnly = args["read-only"] ?? false;
  const store = openStore(config.storage, { readOnly });
  if (!readOnly) await migrate(store, config.storage.path);

  const notifier = createNotifier(config.alerts, { enabled: !readOnly });
  const evaluator = new AlertEvaluator(store, notifier, config.alerts);
  const queue = new ReadingQueue(store, config.ingest);
  queue.onFlushed((channels) => evaluator.evaluate(channels));

  const stopRetention = readOnly ? () => {} : scheduleRetention(store, config.retention);

  await ensureSetupCode(config.auth);

  const { host, port } = splitListen(config.server.listen);
  const server = createServer(createRouter({ config, store, queue, evaluator, readOnly }));

  // Keep-alive has to outlast the comment that the stream sends every 20 s,
  // or proxies hang up on a quiet night.
  server.keepAliveTimeout = 65_000;
  server.listen(port, host, () => log.info("listening", { host: host ?? "*", port, readOnly }));

  let stopping = false;
  const stop = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("stopping", { signal });
    server.close();
    stopRetention();
    // What is in the queue has not been acknowledged yet, so losing it would be
    // safe. Writing it is kinder, because the agents need not send it again.
    await queue.drain();
    store.close();
    process.exit(0);
  };
  process.on("SIGTERM", () => void stop("SIGTERM"));
  process.on("SIGINT", () => void stop("SIGINT"));
}

/** "*:8710" -> every address; "[::1]:8710" -> this machine only. */
export function splitListen(listen: string): { host?: string; port: number } {
  const at = listen.lastIndexOf(":");
  const host = listen.slice(0, at).replace(/^\[|\]$/g, "");
  const port = Number(listen.slice(at + 1));
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`server.listen: "${listen}" has no usable port. Write it like "*:8710".`);
  }
  return host === "*" ? { port } : { host, port };
}

main().catch((err: unknown) => {
  log.error("could not start", { reason: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});
