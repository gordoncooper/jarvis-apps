import { expect, test } from "bun:test";
import { PAST, PEOPLE, TIES } from "../src/town/cast.ts";
import { IDS } from "../src/town/folk.ts";
import { INCIDENTS } from "../src/town/incidents.ts";
import { NODES, PLACE, PLACES, SPOTS, WORK_AT, lanes, route, shore, spotAt } from "../src/town/map.ts";
import { own } from "../src/town/press.ts";
import { NOTICES, STORY } from "../src/town/pressroom.ts";
import { REVEALS } from "../src/town/reveals.ts";
import { Town } from "../src/town/town.ts";
import { VOICES } from "../src/town/voices/index.ts";

test("sixteen people who can be told apart: by name, hat, coat and shape", () => {
  expect(PEOPLE.length).toBe(16);
  expect(new Set(PEOPLE.map((p) => p.short[0])).size).toBe(16);
  const hats = PEOPLE.map((p) => p.look.hat).filter(Boolean);
  expect(new Set(hats).size).toBe(hats.length);
  expect(new Set(PEOPLE.map((p) => p.look.top)).size).toBe(16);
  for (const p of PEOPLE) expect(p.age).toBeGreaterThanOrEqual(19);
});

test("everyone has every line they could need, short enough to be said", () => {
  for (const id of IDS) {
    const slots = Object.entries(VOICES[id]!) as [string, string[]][];
    expect(slots.length).toBe(37);
    for (const [slot, lines] of slots) {
      expect(lines.length).toBeGreaterThan(1);
      expect(new Set(lines).size).toBe(lines.length);
      for (const line of lines) {
        expect(line.length).toBeLessThanOrEqual(110);
        const need = { news: "{news}", secret: "{news}", gripe: "{about}", sorry: "{about}", ask: "{thing}", give: "{thing}", invite: "{plan}", dun: "{coins}" }[slot];
        if (need) expect(line).toContain(need); else expect(line).not.toContain("{");
      }
    }
  }
});

test("nobody speaks of themselves by name", () => {
  const town = Town.begin(1);
  expect(own(town, "dervla", "the story Dervla didn't print")).toBe("the story I didn't print");
  expect(own(town, "gunvor", "what Gunvor asked Ousmane")).toBe("what I asked Ousmane");
  expect(own(town, "bastjan", "Nobody knows what Yetunde told Bastjan. It's Bastjan's fever.")).toBe("Nobody knows what Yetunde told me. It's my fever.");
});

test("every secret can come out, in an order that exists", () => {
  const secrets = PAST.filter((p) => p.secret).map((p) => p.id);
  const out = new Set<string>();
  for (let i = 0; i < 30; i++) for (const r of REVEALS) if ((r.after ?? []).every((x) => out.has(x))) out.add(r.secret);
  expect(secrets.filter((s) => !out.has(s))).toEqual([]);
  for (const t of TIES) expect(IDS.includes(t.a) && IDS.includes(t.b)).toBe(true);
  expect(new Set(INCIDENTS.map((i) => i.id)).size).toBe(INCIDENTS.length);
  expect(NOTICES.every((n) => IDS.includes(n.from))).toBe(true);
  expect(Object.keys(STORY).length).toBeGreaterThan(38);
});

test("every door can be walked to from every other, and no lane runs through a wall or the sea", () => {
  for (const a of PLACES) for (const b of PLACES) expect(route(a.node, b.node).len).toBeLessThan(130);
  for (const [a, b] of lanes()) for (let k = 0; k <= 1; k += 0.05) {
    const x = NODES[a]![0] + (NODES[b]![0] - NODES[a]![0]) * k;
    const z = NODES[a]![1] + (NODES[b]![1] - NODES[a]![1]) * k;
    expect(shore(x) - z).toBeGreaterThan(0.5);
    for (const p of PLACES) {
      if (p.open) continue;
      const [c, s] = [Math.cos(p.face), Math.sin(p.face)];
      const inside = Math.abs((x - p.x) * c - (z - p.z) * s) < p.w / 2 && Math.abs((x - p.x) * s + (z - p.z) * c) < p.d / 2;
      if (inside) throw new Error(`the lane ${a} to ${b} runs through ${p.name}`);
    }
  }
  for (const p of PLACES) for (const spot of SPOTS[p.id]) { const at = spotAt(p, spot); expect(shore(at.x) - at.z).toBeGreaterThan(0); }
  expect(Object.keys(WORK_AT).length).toBe(8);
  expect(PLACE.tavern.name).toBe("the Slack Rope");
});
