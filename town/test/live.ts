// Runs a town for a while with a stand-in for the model, and keeps count of everything.

import { DAY } from "../src/town/clock.ts";
import { IDS } from "../src/town/folk.ts";
import type { State } from "../src/town/state.ts";
import { askFor } from "../src/town/think.ts";
import { Town, type Out } from "../src/town/town.ts";
import { standIn, type Temper } from "./stand-in.ts";

export interface Life { town: Town; out: Out; asks: Record<string, number>; longest: number; stillest: { id: string; minutes: number; label: string }; missed: string[] }

export function live(from: Town | State, days: number, temper: Temper | null, each?: (town: Town) => void): Life {
  const town = from instanceof Town ? from : Town.load(from, temper !== null);
  town.thinks = temper !== null;
  const out: Out = { facts: [], talks: [], papers: [], diaries: [], days: [] };
  const life: Life = { town, out, asks: {}, longest: 0, stillest: { id: "", minutes: 0, label: "" }, missed: [] };
  const did = { ate: new Set<string>(), slept: new Set<string>(), walked: new Set<string>(), spoke: new Set<string>() };
  const end = town.t + days * DAY;
  while (town.t < end) {
    for (const th of town.s.thoughts) {
      if (town.answers.has(th.id)) continue;
      const ask = askFor(town, th);
      life.asks[th.kind] = (life.asks[th.kind] ?? 0) + 1;
      life.longest = Math.max(life.longest, ask.system.length + ask.user.length);
      town.answers.set(th.id, standIn(ask, temper ?? "empty"));
    }
    if (!town.tick()) throw new Error("the clock stuck with every thought answered");
    for (const id of IDS) {
      const l = town.live(id);
      if (l.doing.kind === "eat") did.ate.add(id);
      if (l.doing.kind === "sleep") did.slept.add(id);
      if (l.go) did.walked.add(id);
      if (l.doing.kind === "talk") did.spoke.add(id);
      const since = town.t - l.doing.since;
      if (l.doing.kind !== "sleep" && l.doing.kind !== "ill" && since > life.stillest.minutes) life.stillest = { id, minutes: since, label: l.doing.label };
    }
    if (town.minute === 239) {
      for (const id of IDS) if (town.live(id).ill < town.t - DAY) for (const [what, who] of Object.entries(did)) if (!who.has(id)) life.missed.push(`day ${town.day}: ${id} never ${what}`);
      for (const who of Object.values(did)) who.clear();
    }
    each?.(town);
    for (const key of ["facts", "talks", "papers", "diaries", "days"] as const) (out[key] as unknown[]).push(...town.out[key]);
    town.out = { facts: [], talks: [], papers: [], diaries: [], days: [] };
  }
  return life;
}

/** One short number for everything that happened and was written. */
export const mark = (life: Life): string => Bun.hash(JSON.stringify([life.out, life.town.s])).toString(36);
