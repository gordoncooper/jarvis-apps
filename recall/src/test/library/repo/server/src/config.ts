import { readFileSync } from "node:fs";
import { parseDocument, LineCounter } from "yaml";

/**
 * The settings, with their defaults. docs/configuration-v3.md is written by hand
 * from this file, and test/config.test.ts checks that the two agree.
 */
export const DEFAULTS = {
  server: { listen: "*:8710", base_path: "/", trust_proxy: false, max_body_kb: 512 },
  storage: {
    path: "/var/lib/tidepool/tidepool.db",
    busy_timeout_ms: 5000,
    checkpoint_pages: 1000,
    synchronous: "normal" as "normal" | "full",
  },
  retention: {
    raw_days: 90,
    hourly_days: 730,
    daily_days: 0,
    run_at: "03:40",
    protect_channels: [] as string[],
  },
  ingest: { max_batch: 500, max_batch_age_ms: 2000, clock_skew_s: 300, accept_backfill_days: 45 },
  auth: {
    session_hours: 12,
    session_sliding: true,
    password_file: "/var/lib/tidepool/password",
    public_dashboard: false,
    api_limit_per_minute: 120,
  },
  alerts: {
    webhook_url: undefined as string | undefined,
    webhook_secret_file: undefined as string | undefined,
    repeat_minutes: 60,
    quiet_hours: undefined as string | undefined,
    offline_after_s: 900,
  },
  dashboard: {
    title: "tidepool",
    units: "metric" as "metric" | "imperial" | "nautical",
    default_range_hours: 48,
    theme: "auto" as "light" | "dark" | "auto",
    smooth: false,
  },
  log: { level: "info" as "debug" | "info" | "warn" | "error", format: "text" as "text" | "json" },
};

export type Config = typeof DEFAULTS;
type Source = "default" | "file" | "environment" | "command line";

const SECRET_KEYS = new Set(["alerts.webhook_secret_file", "auth.password_file"]);
const origins = new Map<string, Source>();

export class ConfigError extends Error {}

export function loadConfig(opts: { file?: string; overrides?: Record<string, unknown> }): Config {
  const config: Config = structuredClone(DEFAULTS);
  const file = opts.file ?? "/etc/tidepool/tidepool.yaml";
  applyFile(config, file);
  applyEnvironment(config, process.env);
  for (const [key, value] of Object.entries(opts.overrides ?? {})) {
    if (value !== undefined && key.includes(".")) setKey(config, key, value, "command line");
  }
  const dataDir = opts.overrides?.dataDir;
  if (typeof dataDir === "string") setKey(config, "storage.path", `${dataDir}/tidepool.db`, "command line");
  return config;
}

function applyFile(config: Config, file: string): void {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (err) {
    throw new ConfigError(`Cannot read ${file}. Copy deploy/tidepool.example.yaml there to begin.`, { cause: err });
  }
  const lines = new LineCounter();
  const doc = parseDocument(text, { lineCounter: lines });
  for (const [section, body] of Object.entries((doc.toJS() ?? {}) as Record<string, unknown>)) {
    if (section === "port" || section === "db_file" || section === "keep_days") {
      throw new ConfigError(`${file} is for version 2 ("${section}" at the top level). See docs/upgrading.md.`);
    }
    for (const [key, value] of Object.entries((body ?? {}) as Record<string, unknown>)) {
      const node = doc.getIn([section, key], true) as { range?: [number] } | undefined;
      const line = node?.range ? lines.linePos(node.range[0]).line : undefined;
      setKey(config, `${section}.${key}`, value, "file", line);
    }
  }
}

/** TIDEPOOL_RETENTION__RAW_DAYS=30 -> retention.raw_days */
export function applyEnvironment(config: Config, env: NodeJS.ProcessEnv): void {
  for (const [name, value] of Object.entries(env)) {
    const match = /^TIDEPOOL_([A-Z]+)__([A-Z_]+)$/.exec(name);
    if (!match || value === undefined) continue;
    setKey(config, `${match[1]!.toLowerCase()}.${match[2]!.toLowerCase()}`, coerce(value), "environment");
  }
}

function coerce(value: string): unknown {
  if (value === "true" || value === "false") return value === "true";
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  if (value.startsWith("[")) return JSON.parse(value);
  return value;
}

function setKey(config: Config, path: string, value: unknown, source: Source, line?: number): void {
  const [section, key] = path.split(".") as [keyof Config, string];
  const target = config[section] as Record<string, unknown> | undefined;
  if (!target || !(key in target)) {
    const where = line ? ` on line ${line}` : "";
    const hint = closest(key!, Object.keys(target ?? DEFAULTS));
    throw new ConfigError(`Unknown setting "${path}"${where}.${hint ? ` Did you mean "${hint}"?` : ""}`);
  }
  target[key!] = value;
  origins.set(path, source);
}

/** The known key with the fewest letters out of place, if that is fewer than three. */
function closest(word: string, known: string[]): string | undefined {
  let best: string | undefined;
  let bestCost = 3;
  for (const candidate of known) {
    let cost = Math.abs(candidate.length - word.length);
    for (let i = 0; i < Math.min(candidate.length, word.length); i++) if (candidate[i] !== word[i]) cost++;
    if (cost < bestCost) [best, bestCost] = [candidate, cost];
  }
  return best;
}

export function printConfig(config: Config): void {
  for (const [section, body] of Object.entries(config)) {
    for (const [key, value] of Object.entries(body)) {
      const path = `${section}.${key}`;
      const shown = SECRET_KEYS.has(path) && value ? "(set)" : JSON.stringify(value);
      process.stdout.write(`${path} = ${shown}   # ${origins.get(path) ?? "default"}\n`);
    }
  }
}
