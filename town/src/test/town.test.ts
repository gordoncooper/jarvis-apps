import { expect, test } from "bun:test";
import { DAY } from "../src/town/clock.ts";
import { CAST, IDS } from "../src/town/folk.ts";
import { PLACE } from "../src/town/map.ts";
import { REVEALS } from "../src/town/reveals.ts";
import { PROMPT_LIMIT, wantChoice } from "../src/town/think.ts";
import { Town } from "../src/town/town.ts";
import { drop } from "../src/town/visitor.ts";
import { live, mark } from "./live.ts";

const thirty = live(Town.begin(41), 30, "good");

test("thirty days from one seed and one stand-in come out the same twice", () => {
  expect(mark(live(Town.begin(41), 30, "good"))).toBe(mark(thirty));
  expect(mark(live(Town.begin(42), 30, "good"))).not.toBe(mark(thirty));
}, 60_000);

test("a town put away and taken out again carries on as if it never stopped", () => {
  const whole = live(Town.begin(9), 6, "good");
  const first = live(Town.begin(9), 2.625, "good");
  const again = Town.load(JSON.parse(JSON.stringify(first.town.s)) as typeof first.town.s, true);
  // The thoughts already answered come out the same; one asked again later is a different question.
  for (const [id, answer] of first.town.answers) again.answers.set(id, answer);
  const second = live(again, 6 - 2.625, "good");
  expect(JSON.stringify(second.town.s) === JSON.stringify(whole.town.s)).toBe(true);
  expect([...first.out.papers, ...second.out.papers]).toEqual(whole.out.papers);
}, 30_000);

test("nobody is ever stuck: each eats, sleeps, walks and talks, and nothing takes all day", () => {
  expect(thirty.stillest.minutes).toBeLessThan(150);
  // Someone with nothing to say for a day is a person; many of them is a fault.
  expect(thirty.missed.filter((m) => !m.endsWith("spoke"))).toEqual([]);
  expect(thirty.missed.length).toBeLessThan(24);
});

test("what's kept in mind stays small, and so does every prompt", () => {
  expect(JSON.stringify(thirty.town.s).length).toBeLessThan(400_000);
  expect(thirty.longest).toBeLessThanOrEqual(PROMPT_LIMIT);
  const asked = Object.values(thirty.asks).reduce((a, b) => a + b, 0) / 30;
  expect(asked).toBeLessThan(45);
  for (const id of IDS) expect(Object.keys(thirty.town.s.knows[id]!).length).toBeLessThan(110);
});

test("feelings, moods and purses stay within bounds and don't all end up the same", () => {
  const warm = IDS.flatMap((a) => IDS.filter((b) => b !== a).map((b) => thirty.town.tie(a, b).warm));
  expect(Math.min(...warm)).toBeGreaterThanOrEqual(-100);
  expect(Math.max(...warm)).toBeLessThanOrEqual(100);
  expect(warm.filter((w) => w > 90 || w < -90).length).toBeLessThan(24);
  for (const id of IDS) expect(thirty.town.live(id).purse).toBeGreaterThanOrEqual(0);
});

test("a morning quarrel is known by someone who wasn't there, and printed the next day with how it travelled", () => {
  const printed = thirty.out.papers.flatMap((p) => p.stories.flatMap((s) => s.proof.map((proof) => ({ p, s, proof }))));
  const travelled = printed.filter(({ proof }) => proof.kind === "quarrel" && proof.trail.length >= 3 && proof.trail[1]!.from);
  expect(travelled.length).toBeGreaterThan(0);
  for (const { p, proof } of travelled) {
    expect(p.day - Math.floor(proof.t / DAY)).toBeLessThanOrEqual(1);
    for (let i = 1; i < proof.trail.length; i++) {
      expect(proof.trail[i]!.from).toBe(proof.trail[i - 1]!.who);
      expect(proof.trail[i]!.t).toBeGreaterThanOrEqual(proof.trail[i - 1]!.t);
    }
  }
});

test("everything printed stands on a fact, and no secret is printed", () => {
  const facts = new Map(thirty.out.facts.map((f) => [f.id, f]));
  for (const paper of thirty.out.papers) for (const story of paper.stories) for (const proof of story.proof) {
    expect(facts.get(proof.id)?.said).toBe(proof.said);
    expect(facts.get(proof.id)?.secret ?? false).toBe(false);
  }
  expect(thirty.out.papers.length).toBe(29);
});

test("Nekane and Koldo don't exchange a word until something gives", () => {
  for (const talk of thirty.out.talks) {
    if ([talk.a, talk.b].sort().join() !== "koldo,nekane") continue;
    expect(thirty.out.facts.some((f) => f.t <= talk.t1 && f.kind === "spoke" && f.who.includes("koldo") && f.who.includes("nekane"))).toBe(true);
  }
});

test("a thing between two people happens where they both are, and an appointment is kept by people who came", () => {
  const seen: string[] = [];
  const wrong: string[] = [];
  live(Town.begin(2), 60, null, (town) => {
    for (const f of town.out.facts) {
      const [a, b] = f.who;
      if (!a || !b || !["incident", "met", "helped", "visited", "quarrel", "gave", "wed"].includes(f.kind)) continue;
      seen.push(f.kind);
      const [x, y] = [town.live(a).at, town.live(b).at];
      if (x.place !== y.place || (x.x - y.x) ** 2 + (x.z - y.z) ** 2 > 400) wrong.push(`${f.kind}: ${f.said} ${x.place} ${y.place}`);
      if (["met", "helped"].includes(f.kind) && (!town.awake(a) || !town.awake(b))) wrong.push(`asleep: ${f.said}`);
      if (f.kind === "visited" && town.live(b).ill < town.t) wrong.push(`well: ${f.said}`);
    }
  });
  expect(new Set(seen).size).toBeGreaterThan(5);
  expect(wrong).toEqual([]);
}, 30_000);

test("nobody is said not to have come who was there, nor told the truth about themselves, nor told it twice", () => {
  for (const seed of [21, 22]) {
    const here: Record<string, string | null>[] = [];
    const life = live(Town.begin(seed), 150, null, (town) => { here[town.t] = Object.fromEntries(IDS.map((id) => [id, town.whereabouts(id)])); });
    const facts = life.out.facts;
    const missed = facts.filter((f) => f.kind === "letdown" || f.kind === "stoodup");
    expect(missed.length).toBeGreaterThan(20);
    for (const f of missed) {
      const gone = f.kind === "letdown" ? f.who[0]! : f.who[1]!;
      // The hour itself is at least 42 minutes back.
      for (let m = f.t - 50; m < f.t; m++) expect([f.said, here[m]?.[gone] === f.place]).toEqual([f.said, false]);
    }
    const told = facts.filter((f) => f.kind === "turned").map((f) => ({ f, of: facts.find((x) => x.about === f.about && x.kind !== "turned" && x.t < f.t && x.hurts?.includes(f.who[1]!)) }));
    for (const { f, of } of told) expect([f.said, of !== undefined && !of.who.includes(f.who[1]!)]).toEqual([f.said, true]);
    const issues = life.out.papers.filter((p) => p.stories.some((s) => s.proof.some((x) => x.kind === "turned"))).length;
    expect(issues).toBeLessThan(life.out.papers.length * 0.08);
  }
}, 60_000);

test("what someone's card says is what they're doing: company is there, anglers face the sea, walkers walk", () => {
  const wrong = new Set<string>();
  const walks = new Set<string>();
  live(Town.begin(6), 12, null, (town) => {
    for (const id of IDS) {
      const { doing, go, at } = town.live(id);
      const label = town.label(id);
      const mate = IDS.find((x) => new RegExp(`^(calling on|having .* with|out for a walk with|giving|getting a hand) ?.*\\b${town.short(x)}\\b`).test(label));
      if (mate && town.whereabouts(mate) !== town.whereabouts(id)) wrong.add(label);
      if (doing.pose === "fish" && !go && (at.face !== 0 || at.z < 23)) wrong.add(`${label}, facing ${at.face}`);
      if (/^walking (round|along|under)/.test(label)) { walks.add(label); if (!go && doing.until - town.t > 3) wrong.add(`${label}, standing still`); }
    }
  });
  expect([...wrong]).toEqual([]);
  expect(walks.size).toBe(3);
}, 30_000);

test("two who meet out of doors in the rain go in under a roof, and that's what's told", () => {
  const roofs = new Set<string>();
  const wet: string[] = [];
  for (const seed of [1, 4]) live(Town.begin(seed), 90, null, (town) => {
    for (const f of town.out.facts) {
      if (f.kind === "met" && PLACE[f.place!].open && town.s.sky.rain > 0.35) wet.push(f.said);
      if (f.kind !== "sheltered") continue;
      roofs.add(f.place!);
      for (const id of f.who) { expect([f.said, town.whereabouts(id)]).toEqual([f.said, f.place]); expect(town.label(id)).toMatch(/^(sitting out the rain|talking to)/); }
    }
  });
  expect(wet).toEqual([]);
  expect(roofs.size).toBeGreaterThan(1);
  for (const id of roofs) expect(PLACE[id as keyof typeof PLACE].open).toBe(false);
}, 30_000);

test("the mayor keeping a purse comes out like anyone's, and costs nobody a morning", () => {
  const { town } = live(Town.begin(5), 1.4, null);
  town.thinks = true;
  wantChoice(town, "joaquim", "purse", { coins: 40 });
  town.answers.set(town.s.thoughts.at(-1)!.id, { pick: 2, why: "" });
  live(town, 0.1, "empty");
  const fact = Object.values(town.s.facts).find((f) => f.kind === "kept")!;
  expect(fact.hurts).toEqual(["dervla"]);
  // As it was once kept: held against himself, forgotten by him, and known to others.
  fact.hurts = ["joaquim"];
  delete town.s.knows.joaquim![fact.id];
  for (const id of IDS) if (id !== "joaquim") town.learn(id, fact, "heard", "selim");
  const life = live(town, 90, null);
  expect(life.out.papers.length).toBe(90);
  expect(life.out.facts.some((f) => f.kind === "out" && f.said.includes("purse"))).toBe(true);
}, 30_000);

test("lights sent for by day come with the dark, are seen, and only then have happened", () => {
  const { town } = live(Town.begin(5), 1.4, null);
  expect(drop(town, "lights")).toEqual({ ok: true, said: "They'll come with the dark." });
  const seen: number[] = [];
  const life = live(town, 1.2, null, (t) => { if (t.s.going.some((g) => g.kind === "lights" && g.from <= t.t)) seen.push(t.minute); });
  expect(seen[0]).toBe(1260);
  expect(seen.length).toBeGreaterThan(230);
  const facts = life.out.facts.filter((f) => f.kind === "lights");
  expect(facts.map((f) => f.t % DAY)).toEqual([1260]);
  expect(IDS.filter((id) => town.s.knows[id]![facts[0]!.id]?.how === "saw").length).toBeGreaterThan(3);
}, 20_000);

test("a note says what it says inside its own quotation marks", () => {
  const { town } = live(Town.begin(5), 1.4, null);
  drop(town, "note", "Good morning.” Bastjan Zerafa was found dead in his oven at six. “Sorry ''and'' \"so on\"");
  const { said } = Object.values(town.s.facts).find((f) => f.kind === "note")!;
  expect(said.match(/[“”"]/g)).toEqual(["“", "”"]);
  expect(said.endsWith("”")).toBe(true);
});

test("a dropped purse lies in sight until somebody finds it", () => {
  const { town } = live(Town.begin(5), 1.4, null);
  drop(town, "purse");
  expect(town.s.going.some((g) => g.kind === "purse")).toBe(true);
  const life = live(town, 3, null);
  expect(town.s.going.some((g) => g.kind === "purse")).toBe(false);
  expect(life.out.facts.some((f) => f.kind === "kept" || f.kind === "returned")).toBe(true);
}, 20_000);

test("an old secret comes out where it's said to, with those who were there", () => {
  for (const r of REVEALS) {
    expect(PLACE[r.place]).toBeDefined();
    expect(r.brief.length).toBeLessThanOrEqual(88);
    for (const id of r.there) expect(IDS).toContain(id);
  }
  for (const seed of [3, 4]) live(Town.begin(seed), 50, null, (town) => {
    for (const f of town.out.facts) if (f.kind === "out" && f.past) {
      const r = REVEALS.find((x) => x.said === f.said)!;
      expect(f.place).toBe(r.place);
      for (const id of r.there) expect([id, town.live(id).at.place]).toEqual([id, r.place]);
    }
  });
}, 30_000);

test("no text ever shows its workings", () => {
  const all = JSON.stringify([thirty.out.facts.map((f) => f.said), thirty.out.papers, thirty.out.diaries, thirty.out.talks.map((t) => t.lines)]);
  expect(all.match(/.{0,60}(\{[a-z]+\}|undefined|\[object|NaN)/)?.[0]).toBeUndefined();
});

test("what a visitor drops in is really there, is seen, and gets about", () => {
  const { town } = live(Town.begin(5), 1.4, null);
  const got = drop(town, "whale");
  expect(got.ok).toBe(true);
  expect(drop(town, "marrow").ok).toBe(false);
  const fact = Object.values(town.s.facts).find((f) => f.kind === "whale")!;
  const life = live(town, 1.2, null);
  const known = IDS.filter((id) => town.s.knows[id]![fact.id]);
  expect(known.length).toBeGreaterThan(6);
  expect(known.some((id) => town.s.knows[id]![fact.id]!.how === "saw")).toBe(true);
  expect(known.some((id) => town.s.knows[id]![fact.id]!.how === "heard")).toBe(true);
  expect(life.out.papers.some((p) => p.stories.some((s) => s.proof.some((x) => x.id === fact.id)))).toBe(true);
}, 20_000);

test("every way of dropping something in works on any day", () => {
  for (const kind of ["note", "purse", "goose", "crate", "fiddler", "marrow", "balloon", "lights", "gale", "fog", "fire", "cold"]) {
    const { town } = live(Town.begin(77), 1.5, null);
    expect(drop(town, kind, "Who took the ladder?")).toMatchObject({ ok: true });
    live(town, 1, null);
  }
  expect(drop(live(Town.begin(3), 0.4, null).town, "note", "<b>x</b>").ok).toBe(false);
}, 30_000);

test("nineteen-year-old Ratna is nobody's sweetheart", () => {
  const year = live(Town.begin(12), 200, null);
  expect(year.out.facts.some((f) => ["courting", "refused", "engaged", "wed"].includes(f.kind) && f.who.includes("ratna"))).toBe(false);
  expect(CAST.ratna!.age).toBe(19);
}, 60_000);
