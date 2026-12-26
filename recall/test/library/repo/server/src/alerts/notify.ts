import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Config } from "../config.js";
import type { Rule } from "./evaluate.js";
import { backoffDelays } from "../util/backoff.js";
import { log } from "../util/log.js";

const ANSWER_WITHIN_MS = 5000;
const GIVE_UP_AFTER_MS = 10 * 60_000;
const SIGNATURE_HEADER = "X-Tidepool-Signature";

export interface Notifier {
  send(rule: Rule, state: "firing" | "resolved" | "test", value: number): Promise<boolean>;
}

export function createNotifier(options: Config["alerts"], { enabled }: { enabled: boolean }): Notifier {
  const url = options.webhook_url;
  if (!enabled || !url) return { send: async () => false };

  const secret = options.webhook_secret_file ? readFileSync(options.webhook_secret_file, "utf8").trim() : undefined;
  if (!secret) log.warn("alerts are sent without a signature, set alerts.webhook_secret_file");

  return {
    async send(rule, state, value) {
      const body = JSON.stringify({
        rule: rule.name,
        state,
        channel: rule.channel,
        value,
        since: new Date(rule.stateSince).toISOString(),
        message: rule.message.replace("{value}", String(value)),
      });
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (secret) headers[SIGNATURE_HEADER] = `sha256=${signBody(body, secret)}`;

      for (const delay of backoffDelays({ firstMs: 0, baseMs: 2000, totalMs: GIVE_UP_AFTER_MS })) {
        if (delay > 0) await new Promise((r) => setTimeout(r, delay));
        const outcome = await attempt(url, body, headers);
        if (outcome === "delivered") return true;
        if (outcome === "refused") break;
      }
      log.error("alert undelivered", { rule: rule.name, state });
      return false;
    },
  };
}

export const signBody = (body: string, secret: string) => createHmac("sha256", secret).update(body).digest("hex");

async function attempt(url: string, body: string, headers: Record<string, string>): Promise<"delivered" | "again" | "refused"> {
  try {
    const res = await fetch(url, {
      method: "POST",
      body,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(ANSWER_WITHIN_MS),
    });
    if (res.ok) return "delivered";
    // A 4xx will not get better by asking again.
    if (res.status < 500 && res.status !== 429) return "refused";
    return "again";
  } catch {
    return "again";
  }
}
