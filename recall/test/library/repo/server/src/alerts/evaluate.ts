import type { Config } from "../config.js";
import type { Store } from "../storage/sqliteStore.js";
import type { Notifier } from "./notify.js";
import { log } from "../util/log.js";

export interface Rule {
  id: number;
  name: string;
  channel: string;
  when: Condition;
  clear?: Condition;
  forS: number;
  urgent: boolean;
  message: string;
  state: "ok" | "pending" | "firing" | "silenced";
  stateSince: number;
  lastSent: number;
  silencedUntil: number;
}

export type Condition =
  | { op: "above" | "below"; limit: number }
  | { op: "rises_by"; amount: number; withinMs: number }
  | { op: "silent_for"; ms: number };

/** Without a `clear` of its own a rule ends when the value has come back by this part of the recent range. */
const DEFAULT_HYSTERESIS = 0.02;

const CONDITION = /^(above|below)\s+(-?\d+(?:\.\d+)?)$/;
const RISE = /^rises_by\s+(\d+(?:\.\d+)?)\s+in\s+(\d+)([smh])$/;
const SILENT = /^silent_for\s+(\d+)([smh])$/;
const UNIT_MS = { s: 1000, m: 60_000, h: 3_600_000 } as const;

export function parseCondition(text: string): Condition {
  let m = CONDITION.exec(text.trim());
  if (m) return { op: m[1] as "above" | "below", limit: Number(m[2]) };
  m = RISE.exec(text.trim());
  if (m) return { op: "rises_by", amount: Number(m[1]), withinMs: Number(m[2]) * UNIT_MS[m[3] as "s"] };
  m = SILENT.exec(text.trim());
  if (m) return { op: "silent_for", ms: Number(m[1]) * UNIT_MS[m[2] as "s"] };
  throw new Error(`Cannot make sense of "${text}". Try "above 4.9", "rises_by 0.5 in 30m" or "silent_for 15m".`);
}

export class AlertEvaluator {
  private rules: Rule[] = [];

  constructor(
    private readonly store: Store,
    private readonly notifier: Notifier,
    private readonly options: Config["alerts"],
  ) {}

  setRules(rules: Rule[]): void {
    this.rules = rules;
  }

  /** Called after each flush, with the channels that have something new. */
  evaluate(channels: Set<string>, now = Date.now()): void {
    for (const rule of this.rules) if (channels.has(rule.channel)) this.step(rule, now);
  }

  private step(rule: Rule, now: number): void {
    const latest = this.store.latestReading(rule.channel);
    if (!latest || latest.quality !== "ok") return;
    if (rule.state === "silenced") {
      if (now < rule.silencedUntil) return;
      this.enter(rule, "ok", now);
    }

    const active = rule.state === "firing" ? !this.hasCleared(rule, latest.value) : this.holds(rule.when, rule, latest.value, now);

    if (!active) {
      if (rule.state === "firing") void this.notifier.send(rule, "resolved", latest.value);
      if (rule.state !== "ok") this.enter(rule, "ok", now);
      return;
    }
    if (rule.state === "ok") this.enter(rule, "pending", now);
    if (rule.state === "pending" && now - rule.stateSince >= rule.forS * 1000) {
      this.enter(rule, "firing", now);
      this.tell(rule, latest.value, now);
    } else if (rule.state === "firing" && this.isDueAgain(rule, now)) {
      this.tell(rule, latest.value, now);
    }
  }

  private holds(condition: Condition, rule: Rule, value: number, now: number): boolean {
    switch (condition.op) {
      case "above":
        return value > condition.limit;
      case "below":
        return value < condition.limit;
      case "rises_by": {
        const buckets = this.store.readRange(rule.channel, now - condition.withinMs, now, "minute", 2000) as Array<{ min: number }>;
        return buckets.length > 0 && value - Math.min(...buckets.map((b) => b.min)) >= condition.amount;
      }
      case "silent_for":
        return now - (this.store.latestReading(rule.channel)?.at ?? 0) >= condition.ms;
    }
  }

  private hasCleared(rule: Rule, value: number): boolean {
    if (rule.clear) return this.holds(rule.clear, rule, value, Date.now());
    const { when } = rule;
    if (when.op !== "above" && when.op !== "below") return !this.holds(when, rule, value, Date.now());
    const margin = DEFAULT_HYSTERESIS * this.recentRange(rule.channel);
    return when.op === "above" ? value < when.limit - margin : value > when.limit + margin;
  }

  private recentRange(channel: string): number {
    const to = Date.now();
    const hours = this.store.readRange(channel, to - 7 * 86_400_000, to, "hour", 200) as Array<{ min: number; max: number }>;
    if (hours.length === 0) return 0;
    return Math.max(...hours.map((h) => h.max)) - Math.min(...hours.map((h) => h.min));
  }

  private isDueAgain(rule: Rule, now: number): boolean {
    return this.options.repeat_minutes > 0 && now - rule.lastSent >= this.options.repeat_minutes * 60_000;
  }

  private tell(rule: Rule, value: number, now: number): void {
    if (!rule.urgent && isQuiet(this.options.quiet_hours, new Date(now))) return;
    rule.lastSent = now;
    void this.notifier.send(rule, "firing", value);
  }

  private enter(rule: Rule, state: Rule["state"], now: number): void {
    log.debug("rule changes state", { rule: rule.name, from: rule.state, to: state });
    rule.state = state;
    rule.stateSince = now;
  }
}

/** "22:30-06:30" goes over midnight, "13:00-15:00" does not. Both have to work. */
export function isQuiet(span: string | undefined, now: Date): boolean {
  if (!span) return false;
  const [from, to] = span.split("-").map((t) => {
    const [h, m] = t.split(":").map(Number);
    return h! * 60 + m!;
  }) as [number, number];
  const minute = now.getHours() * 60 + now.getMinutes();
  return from < to ? minute >= from && minute < to : minute >= from || minute < to;
}
