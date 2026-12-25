// What someone watching can drop into the town. Each really happens there, and what follows is up
// to the people who come upon it.

import { DAY } from "./clock.ts";
import type { PlaceId } from "./map.ts";
import { fallIll, put, setAir, STANDS } from "./turns.ts";
import { tidy } from "./think.ts";
import { CAST, IDS } from "./folk.ts";
import type { Town } from "./town.ts";

export type DropKind = "whale" | "balloon" | "fire" | "goose" | "marrow" | "fiddler" | "crate" | "lights" | "gale" | "purse" | "note" | "cold" | "fog";

export const DROPS: readonly { kind: DropKind; name: string; blurb: string }[] = [
  { kind: "note", name: "Pin up a note", blurb: "Unsigned, on the board in the square. They'll wonder who." },
  { kind: "purse", name: "Drop a purse", blurb: "Forty coins on the ground. Who finds it, and what then?" },
  { kind: "goose", name: "Open the goose's gate", blurb: "Thirza's goose, at large in the square." },
  { kind: "crate", name: "Wash up a crate", blurb: "Something good on the beach, for whoever's first." },
  { kind: "fiddler", name: "Send a fiddler", blurb: "Off the mail boat, for the evening." },
  { kind: "marrow", name: "Leave an enormous marrow", blurb: "By the hall. Nobody will own to it." },
  { kind: "whale", name: "Call a whale", blurb: "It lies off the quay for an hour or two." },
  { kind: "balloon", name: "Bring down a balloon", blurb: "On the green, with nobody in it." },
  { kind: "lights", name: "Light the sky", blurb: "Green lights in the north. Best after dark." },
  { kind: "gale", name: "Raise a gale", blurb: "Hold on to your hat." },
  { kind: "fog", name: "Bring in the fog", blurb: "They need the light, on nights like this." },
  { kind: "fire", name: "A chimney fire", blurb: "At the bakery. It gets put out, by those who run towards it." },
  { kind: "cold", name: "Give someone a cold", blurb: "And see who calls." },
];

const CRATES = ["forty tins of peaches", "a case of oranges", "three dozen left boots", "a gramophone and no records", "eleven clocks, all stopped", "a crate of lemons", "a box of red paint", "a dressmaker's dummy", "two hundred candles", "a stuffed pike"];

/** Town minutes between one drop and the next, so that each has room to matter. */
export const DROP_GAP = 90;

export type Dropped = { ok: true; said: string } | { ok: false; why: string };

export function drop(town: Town, kind: string, note?: string): Dropped {
  const { s, t, rng } = town;
  const wait = s.visitor.at + DROP_GAP - t;
  if (wait > 0) return { ok: false, why: `Let the last thing settle: ${wait} town minutes more.` };
  const known = DROPS.find((d) => d.kind === kind);
  if (!known) return { ok: false, why: "The town doesn't know how to do that." };
  const scene = (k: keyof typeof STANDS, lasts: number, more: { place?: PlaceId; thing?: string; text?: string; said?: string; weight?: number; about: string; who?: string[]; from?: number }) => {
    const from = more.from ?? t;
    const place = more.place ?? STANDS[k].place;
    const fact = town.happen(k as never, more.who ?? [], { place, about: more.about, weight: more.weight ?? 45, by: more.who ?? [], ...(more.thing ? { thing: more.thing } : {}), ...(more.said ? { said: more.said } : {}) });
    put(town, k, from, from + lasts, { visitor: true, fact: fact.id, ...(more.thing ? { thing: more.thing } : {}), ...(more.text ? { text: more.text } : {}) });
    // Word gets round, and people come and look.
    for (const id of IDS) {
      if (!town.awake(id) || town.live(id).ill > t || !rng.chance(0.42)) continue;
      const at = t + rng.int(6, 70);
      if (at < from + lasts - 15) town.plan(id, { do: "look", place, at, until: at + 60, thing: k === "lights" ? "the lights" : k === "note" ? "the note on the board" : `the ${k}` });
    }
    return fact.said;
  };
  let said = "";
  switch (kind as DropKind) {
    case "whale": said = scene("whale", 150, { about: "the whale", weight: 60 }); break;
    case "balloon": said = scene("balloon", DAY, { about: "the balloon", weight: 58 }); break;
    case "marrow": said = scene("marrow", DAY * 2, { about: "the marrow", weight: 40 }); break;
    case "lights": said = scene("lights", 240, { about: "the lights in the sky", weight: 52 }); break;
    case "fiddler": {
      said = scene("fiddler", 200, { about: "the fiddler", weight: 42 });
      for (const id of town.about("square")) town.cheer(id, 8);
      break;
    }
    case "crate": said = scene("crate", DAY, { about: "the crate", weight: 44, thing: rng.pick(CRATES) }); break;
    case "goose": {
      const near = town.about("square", 22).filter((id) => id !== "thirza");
      const victim = near.length ? rng.pick(near) : "joaquim";
      said = scene("goose", 70, { about: "the goose", weight: 38, who: [victim] });
      town.cheer(victim, -10);
      if (CAST[victim]!.temper.fire > 40) town.feel(victim, "thirza", -8);
      town.plan("thirza", { do: "look", place: "square", at: t + 15, until: t + 70, thing: "the goose" });
      break;
    }
    case "fire": {
      said = scene("fire", 55, { about: "the chimney fire", weight: 56 });
      for (const id of town.about("bakery", 45)) if (rng.chance(CAST[id]!.temper.nerve / 90)) town.plan(id, { do: "look", place: "bakery", at: t + 2, until: t + 50, thing: "the buckets" });
      town.cheer("bastjan", -14);
      break;
    }
    case "gale": setAir(town, "gale", 7 * 60); s.used.gale = -99; said = "The glass is falling. A gale is on its way."; break;
    case "fog": setAir(town, "fog", 9 * 60); said = "Fog is coming in over the bar."; break;
    case "purse": s.used.purse = t; said = "There's a purse lying on the ground, and nobody has seen it yet."; break;
    case "cold": {
      const id = rng.pick(IDS.filter((x) => town.live(x).ill < t && town.awake(x) && !town.live(x).plans.some((p) => p.do === "scene")));
      if (!id) return { ok: false, why: "Everyone's asleep, or ill already." };
      fallIll(town, id, rng.int(20, 34) * 60);
      said = `${town.short(id)} has taken to bed.`;
      break;
    }
    case "note": {
      const text = tidy(note, 140);
      if (!text) return { ok: false, why: "The note needs a few plain words." };
      said = scene("note", DAY * 2, { about: "the note on the board", weight: 46, text, said: `An unsigned note was pinned to the board in the square. It said: “${text}”` });
      break;
    }
  }
  s.visitor = { at: t, day: town.day, count: s.visitor.count + 1 };
  return { ok: true, said };
}

/** The visitor stops someone for a word. Undefined when they can't be talked to, with a reason. */
export function approach(town: Town, id: string): string | undefined {
  const l = town.live(id);
  if (!CAST[id]) return "Nobody by that name.";
  if (l.doing.kind === "talk") return `${town.short(id)} is in the middle of a conversation.`;
  if (l.doing.kind === "sleep") return `${town.short(id)} is asleep.`;
  if (l.go) {
    const at = town.spot(id);
    l.at = { ...l.go.to, x: at.x, z: at.z, spot: 98, inside: false };
    l.go = null;
  }
  l.doing = { kind: "visitor", label: "talking to a visitor", pose: l.doing.pose === "sit" ? "sit" : "stand", since: town.t, until: town.t + 14 };
  return undefined;
}

export function noted(town: Town, id: string, you: string, they: string): void {
  const list = (town.s.chats[id] ??= []);
  list.push({ you: true, say: you.slice(0, 300), t: town.t }, { you: false, say: they, t: town.t });
  if (list.length > 8) list.splice(0, list.length - 8);
  if (!Object.values(town.s.facts).some((f) => f.kind === "visitor" && f.who[0] === id && town.t - f.t < DAY)) town.happen("visitor", [id], { about: "the visitor", weight: 12, hidden: true });
}
