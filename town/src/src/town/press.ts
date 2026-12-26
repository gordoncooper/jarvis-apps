// What gets written down: The Morning Tide each night, everyone's diary, a row for each day, and
// what to tell someone who has been away. The paper prints only what reached its editor or was
// done in front of the town, and every story carries the facts it stands on.

import { PAST, PEOPLE } from "./cast.ts";
import { beyond, claimsNothing, claimsOf } from "./claims.ts";
import { DAY, WEEK, clockOf, dateOf, dayOf, minuteOf, weekday } from "./clock.ts";
import { HEARD_WORDS, MINE, fill } from "./facts.ts";
import { INCIDENTS } from "./incidents.ts";
import { line } from "./days.ts";
import { PLACE, type PlaceId } from "./map.ts";
import { DIGEST, NOTICES, QUIET, SIGNOFF, STORY, WEATHER } from "./pressroom.ts";
import type { Fact, Kind, Thought } from "./state.ts";
import { BUDGET, KNOWN, namesIn, strangers, systemFor, tidy, unknown, words, type Ask, type Why } from "./think.ts";
import { WORKS, feastOn } from "./turns.ts";
import { CAST, IDS, cap } from "./folk.ts";
import { VOICES } from "./voices/index.ts";
import type { Town } from "./town.ts";

/** What a story rests on, kept with it for good: the facts themselves may be forgotten. */
export interface Proof { id: number; t: number; kind: Kind; said: string; who: string[]; place: PlaceId | null; trail: { who: string; from?: string; t: number; how: string }[] }
export interface Story { head: string; body: string; proof: Proof[]; by: "code" | "model" }
export interface Issue { no: number; day: number; date: string; weather: string; stories: Story[]; notices: { from: string; text: string }[]; signoff: string }
export interface Entry { who: string; day: number; text: string; mood: number; by: "code" | "model" }
/** One line of history per day, kept for good: enough to say what changed between any two. */
export interface DayRow { day: number; sky: string; mood: number[]; purse: number[]; warm: number[]; couples: string[]; works: string[]; issue: number }

/** A line from a list, never the one used last time or the few before. */
function turn(town: Town, key: string, n: number): number {
  const last = town.s.used[`p.${key}`];
  const i = last === undefined ? town.rng.int(0, n - 1) : (last + 1 + town.rng.int(0, Math.max(0, Math.floor(n / 3) - 1))) % n;
  town.s.used[`p.${key}`] = i;
  return i;
}

// ---------------------------------------------------------------- the paper

/** What she leaves out, whoever tells her. */
export const PRIVATE: ReadonlySet<Kind> = new Set<Kind>(["decided", "visitor", "refused", "kept", "lent", "repaid", "dunned", "letoff", "swam"]);

/** What the editor has for tomorrow, best first. */
export function copy(town: Town): Fact[] {
  const { s } = town;
  const from = s.used.cut ?? 0;
  const list: { fact: Fact; w: number }[] = [];
  for (const key in s.facts) {
    const fact = s.facts[key]!;
    if (fact.t <= from || fact.t > town.t || fact.secret || PRIVATE.has(fact.kind) || fact.kind === "past") continue;
    if (fact.kind === "festival" && !fact.thing) continue;
    // She prints what has reached her, and what was done in front of enough people that it was bound to.
    const saw = IDS.filter((id) => { const k = s.knows[id]![key]; return k && k.how !== "heard"; }).length;
    if (!s.knows.dervla![key] && saw < 4) continue;
    const stale = s.used[`k.${fact.kind}`] ?? -9;
    const worn = town.day - stale < 4 ? 0.62 : 1;
    list.push({ fact, w: fact.weight * worn * (fact.kind === "met" || fact.kind === "sheltered" ? 0.5 : 1) });
  }
  list.sort((x, y) => y.w - x.w || x.fact.id - y.fact.id);
  const seen = new Map<string, number>();
  const kinds = new Map<string, number>();
  return list.filter(({ fact }) => {
    const pair = `${fact.kind}.${[...fact.who].sort().join()}`;
    const n = kinds.get(fact.kind) ?? 0;
    if (seen.has(pair) || n >= (fact.kind === "incident" ? 3 : 2)) return false;
    seen.set(pair, 1);
    kinds.set(fact.kind, n + 1);
    return true;
  }).map((x) => x.fact);
}

/** How a fact reached the paper: from whoever did it, mouth to ear, to the editor. */
export function trailOf(town: Town, fact: Fact, end = "dervla"): Proof["trail"] {
  const out: Proof["trail"] = [];
  if (!town.s.knows[end]![fact.id]) {
    // Never told: these are the people it was done in front of.
    for (const id of IDS) { const k = town.s.knows[id]![fact.id]; if (k && k.how !== "heard" && out.length < 6) out.push({ who: id, how: k.how, t: k.t }); }
    return out;
  }
  let id: string | undefined = end;
  for (let i = 0; i < 8 && id; i++) {
    const k: { how: string; from?: string; t: number } | undefined = town.s.knows[id]?.[fact.id];
    if (!k) break;
    out.unshift({ who: id, how: k.how, t: k.t, ...(k.from ? { from: k.from } : {}) });
    id = k.from;
  }
  return out;
}

const proofOf = (town: Town, f: Fact): Proof => ({ id: f.id, t: f.t, kind: f.kind, said: f.said, who: f.who, place: f.place, trail: trailOf(town, f) });

export function issue(town: Town): void {
  if (town.day < 1) { town.s.used.cut = 0; return; }
  const list = copy(town);
  if (town.thinks && list.length) {
    town.s.thoughts.push({ id: town.s.next++, kind: "paper", who: ["dervla"], asked: town.t, due: town.t + 280, about: { facts: list.slice(0, 12).map((f) => f.id), cut: town.t } });
    return;
  }
  print(town, list, undefined, town.t);
}

export function paperThought(town: Town, th: Thought): Ask {
  const facts = (th.about.facts as number[]).map((id) => town.fact(id)).filter((f): f is Fact => !!f);
  const user = [`You are Dervla Quane, 36, editor of The Morning Tide, writing tomorrow's paper: ${dateOf(town.day)}. ${CAST.dervla!.voice}`,
    "She is exact, fair and dry, and fond of the town without letting on. She never says who told her.", "",
    "YESTERDAY'S FACTS, all of them true and all there is:",
    ...facts.map((f) => `[${f.id}] ${clockOf(f.t)}${f.place ? `, ${PLACE[f.place].name}` : ""}: ${f.said}`), "",
    `WHO'S WHO: ${[...new Set(facts.flatMap((f) => f.who))].map((id) => `${town.short(id)} the ${CAST[id]!.job}`).join("; ")}.`, "",
    `Write ${Math.min(4, Math.max(1, facts.length))} stories, the best first. Join facts that belong together. Each is {"facts": [numbers it rests on], "head": "…", "body": "…"}:`,
    "a headline under 60 characters, sentence case; a body of two to four sentences under 420 characters.",
    "Use only what those facts say. No quotations; no name, number, place or weekday that isn't in them; no guessing at reasons or feelings. What a note says is only what somebody wrote.",
    'Then "signoff": the editor\'s last line at the foot of the page, about nothing in particular, naming nobody, no place, no day and no number, under 90 characters.'].join("\n");
  return {
    system: systemFor(), user, tokens: 900,
    schema: {
      type: "object", additionalProperties: false, required: ["stories", "signoff"],
      properties: {
        stories: { type: "array", minItems: 1, maxItems: 4, items: { type: "object", additionalProperties: false, required: ["facts", "head", "body"], properties: { facts: { type: "array", minItems: 1, maxItems: 4, items: { enum: facts.map((f) => f.id) } }, head: { type: "string", maxLength: 80 }, body: { type: "string", maxLength: 520 } } } },
        signoff: { type: "string", maxLength: 120 },
      },
    },
  };
}

/** Plain words that open a sentence and that the town's own writing happens not to use. */
const OPENERS = `although altogether around aside awfully barely beneath besides clearly considering curious definitely despite during elsewhere eventually fairly finally forgot fourteen fifteen furthermore happily hence
  hers high honestly hopefully however indeed lately likely lots luckily mainly maybe meanwhile moreover mostly naturally nevertheless nonetheless normally obviously ordinarily overall perhaps presumably provided regardless
  sadly similarly spring strangely summer supposedly surely surprisingly thereafter therefore thirty thirteen though thus truthfully typical understandably unfortunately unlike unusually upon usually whereas wherever whichever winter within worst young`;
/** Every word the town's own writing uses, for telling a name at the head of a sentence from a word. */
let vocabulary: Set<string> | undefined;
const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-zà-öø-ÿ]+/g) ?? [];
/** What a word may have been before its ending: "mending" and "mended" from "mend", "quietly" from "quiet". */
const roots = (word: string): string[] => {
  const cut = /^(.{3,}?)(?:ing|ed|ly|es|er|est|s)$/.exec(word)?.[1];
  return cut ? [cut, `${cut}e`, cut.replace(/(.)\1$/, "$1"), cut.replace(/i$/, "y")] : [];
};
/** The capitalised word a sentence opens with, where it's neither plain English nor a name known here: a name inside one is `strangers`' business. */
export function strangeStart(text: string, ground = ""): string | undefined {
  vocabulary ??= new Set([...Object.values(STORY).flatMap((s) => [...s.heads, ...s.bodies]), ...QUIET.map((q) => `${q.head} ${q.body}`), ...NOTICES.map((n) => n.text), ...SIGNOFF, ...Object.values(WEATHER).flat(),
    OPENERS, ...INCIDENTS.map((i) => i.said), ...PAST.map((p) => p.said), ...PEOPLE.flatMap((p) => [p.portrait, p.voice, ...p.sample]), ...Object.values(VOICES).flatMap((v) => Object.values(v).flat() as string[])].flatMap(wordsOf));
  const near = new Set(wordsOf(ground));
  const plain = (word: string) => vocabulary!.has(word) || near.has(word);
  return [...text.matchAll(/(?:^|[.!?:]\s+)([A-Z][a-zà-öø-ÿ]{2,})/g)].map(([, word]) => word!).find((word) => !KNOWN.has(word) && ![word.toLowerCase(), ...roots(word.toLowerCase())].some(plain));
}

/** All that a story resting on these facts may name. What an unsigned note says is somebody's word, not a fact. */
function groundOf(facts: readonly Fact[]): { text: string; claims: ReturnType<typeof claimsOf> } {
  const text = facts.map((f) => `${f.kind === "note" ? f.said.replace(/“.*”/, "") : f.said} ${f.about} ${f.kind === "note" ? "" : f.thing ?? ""} ${f.place ? PLACE[f.place].name : ""}`).join(". ");
  const claims = claimsOf(text, true);
  for (const f of facts) {
    if (f.place) claims.places.add(f.place);
    claims.days.add(WEEK[weekday(dayOf(f.t))]!);
    // The hour it happened, by the clock or as people say it; and how many people were in it.
    const m = minuteOf(f.t);
    const hour = Math.floor(m / 60);
    claims.numbers.add(clockOf(f.t)).add(String(hour)).add(String(hour % 12 || 12)).add(String(f.who.length));
    if (m % 60 >= 30) claims.numbers.add(String((hour + 1) % 12 || 12));
  }
  claims.numbers.add(String(new Set(facts.flatMap((f) => f.who)).size)).add(String(facts.length));
  return { text, claims };
}

/** A story holds up when every name, place, weekday and number in it is in the facts it cites, and nothing grave is said that they don't say. */
export function checkStory(town: Town, raw: unknown, allowed: ReadonlySet<number>, no: Why = () => undefined): { head: string; body: string; facts: Fact[] } | undefined {
  const got = raw as { facts?: unknown; head?: unknown; body?: unknown } | null;
  if (!got || !Array.isArray(got.facts)) return no("it names no facts");
  const facts = [...new Set(got.facts)].filter((id): id is number => typeof id === "number" && allowed.has(id)).map((id) => town.fact(id)).filter((f): f is Fact => !!f).slice(0, 4);
  const head = tidy(got.head, 80)?.replace(/[.]$/, "");
  const body = tidy(got.body, 520);
  if (!facts.length) return no("the facts it names aren't yesterday's");
  if (!head || !body || body.length < 30) return no("a head or a body missing, or not plain text");
  const ground = groundOf(facts);
  const there = new Set([...facts.flatMap((f) => f.who), ...namesIn(ground.text), "dervla"]);
  const text = `${head}. ${body}`;
  const other = namesIn(text).find((id) => !there.has(id));
  if (other) return no(`somebody the facts don't mention: ${town.short(other)}`);
  const odd = strangers(text)[0] ?? strangeStart(text, ground.text);
  if (odd) return no(unknown([odd]));
  const over = beyond(claimsOf(text), ground.claims);
  if (over) return no(over);
  if (/[“”"]/.test(body)) return no("a quotation");
  return { head, body, facts };
}

export function usePaper(town: Town, th: Thought, raw: unknown): void {
  const facts = (th.about.facts as number[]).map((id) => town.fact(id)).filter((f): f is Fact => !!f);
  const cut = th.about.cut as number;
  const got = raw as { stories?: unknown; signoff?: unknown } | null | undefined;
  const allowed = new Set(facts.map((f) => f.id));
  const stories: { head: string; body: string; facts: Fact[] }[] = [];
  const used = new Set<number>();
  if (got && Array.isArray(got.stories)) for (const one of got.stories.slice(0, 5)) {
    const no: Why = (reason) => { town.judge("story", "dropped", reason); return undefined; };
    const story = checkStory(town, one, allowed, no);
    if (story?.facts.some((f) => used.has(f.id))) { no("a fact told twice"); continue; }
    if (story) { town.judge("story", "kept"); stories.push(story); for (const f of story.facts) used.add(f.id); }
  }
  // The last line is about nothing in particular, so it names nobody, nowhere, no day and no number.
  const last = tidy(got?.signoff, 120);
  const fit = last && !strangers(last).length && !strangeStart(last) && !namesIn(last).length && claimsNothing(last);
  if (got) { if (fit) town.judge("last line", "kept"); else town.judge("last line", "dropped", last ? `it names something: ${last}` : "not plain text"); }
  print(town, facts, { stories, signoff: fit ? last : undefined }, cut);
}

/** One fact as the editor would set it with nobody to help. */
export function storyOf(town: Town, f: Fact): { head: string; body: string } {
  const kind = STORY[f.kind] ?? STORY.incident!;
  const slots = {
    a: town.short(f.who[0] ?? ""), b: town.short(f.who[1] ?? ""), place: f.place ? PLACE[f.place].name : "Little Neap",
    about: f.about, thing: f.thing ?? f.about, coins: f.coins ?? 0, said: f.said,
  };
  const nowhere = f.kind === "incident" && !f.place;
  const fit = (list: readonly string[], key: string) => {
    const n = list.length;
    const i = turn(town, key, n);
    // Never a template that needs someone who isn't in it.
    for (let j = 0; j < n; j++) { const text = list[(i + j) % n]!; if ((f.who[1] || !text.includes("{b}")) && (f.who[0] || !text.includes("{a}")) && !(nowhere && text.includes("{place}"))) return cap(fill(text, slots)); }
    return cap(fill(list[i]!, slots));
  };
  let head = fit(kind.heads, `${f.kind}.h`);
  const body = fit(kind.bodies, `${f.kind}.b`);
  if (head.length > 74) head = cap(f.about);
  return { head, body };
}

function print(town: Town, list: Fact[], written: { stories: { head: string; body: string; facts: Fact[] }[]; signoff?: string | undefined } | undefined, cut: number): void {
  const { s } = town;
  const stories: Story[] = (written?.stories ?? []).map((x) => ({ head: x.head, body: x.body, proof: x.facts.map((f) => proofOf(town, f)), by: "model" as const }));
  const told = new Set(stories.flatMap((x) => x.proof.map((p) => p.id)));
  for (const f of list) {
    if (stories.length >= 5) break;
    if (told.has(f.id) || (f.weight < 14)) continue;
    stories.push({ ...storyOf(town, f), proof: [proofOf(town, f)], by: "code" });
    told.add(f.id);
  }
  const top = Math.max(0, ...list.map((f) => f.weight));
  if (!stories.length || (top < 26 && !stories.some((x) => x.by === "model"))) {
    const quiet = QUIET[turn(town, "quiet", QUIET.length)]!;
    stories.unshift({ ...quiet, proof: [], by: "code" });
    if (stories.length > 5) stories.length = 5;
  }
  // A thin page has room for the editor herself.
  if (stories.length === 1 && stories[0]!.proof.length) stories.push({ ...QUIET[turn(town, "quiet", QUIET.length)]!, proof: [], by: "code" });
  for (const f of list) if (told.has(f.id)) s.used[`k.${f.kind}`] = town.day;
  const air = s.aim.name === "gale" ? "wind" : s.aim.name === "shower" ? "rain" : s.aim.name;
  const weather = WEATHER[(air in WEATHER ? air : "cloud") as keyof typeof WEATHER];
  const notices: Issue["notices"] = [];
  const feast = [1, 2].map((d) => [d, feastOn(town.day + d)] as const).find(([, f]) => f);
  if (feast) notices.push({ from: "joaquim", text: `${cap(feast[1]!.name)}, ${feast[0] === 1 ? "tomorrow" : "the day after tomorrow"} at ${PLACE[feast[1]!.place].name}. All welcome.` });
  const start = turn(town, "notice", NOTICES.length);
  const from = new Set<string>(["joaquim"]);
  for (let i = 0; notices.length < 3 && i < NOTICES.length; i++) {
    const n = NOTICES[(start + i * 17) % NOTICES.length]!;
    if (from.has(n.from) && i < 60) continue;
    from.add(n.from);
    notices.push(n);
  }
  s.issue++;
  s.used.cut = cut;
  const it: Issue = { no: s.issue, day: town.day, date: dateOf(town.day), weather: weather[turn(town, `w.${air}`, weather.length)]!, stories, notices, signoff: written?.signoff ?? SIGNOFF[turn(town, "signoff", SIGNOFF.length)]! };
  town.out.papers.push(it);
}

// ---------------------------------------------------------------- diaries

/** What a person's day held, the part that counts first. */
export function dayFor(town: Town, id: string, since = DAY): Fact[] {
  const mine = town.s.knows[id]!;
  const list: { f: Fact; w: number }[] = [];
  for (const key in mine) {
    const f = town.s.facts[key];
    const k = mine[key]!;
    if (!f || k.t < town.t - since || f.kind === "visitor") continue;
    list.push({ f, w: f.weight * (k.how === "did" ? 2.2 : k.how === "saw" ? 1.1 : 0.7) });
  }
  return list.sort((x, y) => y.w - x.w || x.f.id - y.f.id).map((x) => x.f);
}

export function diaries(town: Town): void {
  const { s } = town;
  const scored = IDS.map((id) => ({ id, w: dayFor(town, id).slice(0, 4).reduce((sum, f) => sum + f.weight, 0) + (town.day - (s.used[`d.${id}`] ?? -3)) * 25 })).sort((x, y) => y.w - x.w || (x.id < y.id ? -1 : 1));
  const asked = town.thinks ? scored.slice(0, BUDGET.diary).map((x) => x.id) : [];
  for (const id of IDS) {
    if (asked.includes(id)) { s.used[`d.${id}`] = town.day; s.thoughts.push({ id: s.next++, kind: "diary", who: [id], asked: town.t, due: town.t + 320, about: { day: town.day, facts: dayFor(town, id).slice(0, 7).map((f) => f.id) } }); }
    else write(town, id, town.day, undefined);
  }
}

/** What follows a name that something is done to; anything else is taken for what that person did. */
const AFTER_ME = new Set("to for from with in on at of by and or but over about after before up down out off into through a an the his her their its my your our that when as than so because if until back home again too instead some any two what how why where it him them away across round along straight alone half once twice yesterday today tonight then there here first last".split(" "));
const FIRST: Record<string, string> = { is: "am", has: "have", "doesn't": "don't", "isn't": "am not" };

/** Their own name out of their own mouth sounds odd. */
export const own = (town: Town, id: string, text: string): string => {
  const me = town.short(id);
  return text.replaceAll(`${me}'s`, "my").replace(new RegExp(`\\b${me}\\b(?: ([\\w']+))?`, "g"), (hit, next: string | undefined, at: number) => {
    const before = text.replaceAll(`${me}'s`, "my").slice(0, at);
    const rest = hit.slice(me.length + 1);
    if (next && /.{2}ing$/.test(next)) return `me ${rest}`;
    if (/(?:^|[.!?] )$/.test(before) || /\b(?:what|that|which|who|when|because|way) $/.test(before) || (next && !AFTER_ME.has(next.toLowerCase()))) return `I${next ? ` ${FIRST[next] ?? rest}` : ""}`;
    return `me${next ? ` ${rest}` : ""}`;
  });
};

/** A thing they were after, told of themselves: "find the letter he lost" is "find the letter I lost". */
export const asMine = (id: string, text: string): string => (CAST[id]!.they === "she"
  ? text.replace(/\bshe\b/g, "I").replace(/\bher\b/g, "my") : text.replace(/\bhe\b/g, "I").replace(/\bhis\b/g, "my").replace(/\bhim\b/g, "me"));

const burden = (town: Town, id: string): Fact | undefined => Object.keys(town.s.knows[id]!).map((key) => town.s.facts[key]).find((f): f is Fact => !!f?.secret && f.who[0] === id && f.weight > 40);

export function diaryThought(town: Town, th: Thought): Ask {
  const id = th.who[0]!;
  const p = CAST[id]!;
  const l = town.live(id);
  const facts = (th.about.facts as number[]).map((x) => town.fact(x)).filter((f): f is Fact => !!f);
  const hid = burden(town, id);
  const close = IDS.filter((x) => x !== id && (town.tie(id, x).warm > 62 || town.tie(id, x).warm < -30 || facts.some((f) => f.who.includes(x)))).slice(0, 5);
  const user = [`${p.name}, ${p.age}, ${p.job}, is writing in ${p.they === "she" ? "her" : p.they === "he" ? "his" : "their"} diary at the end of ${dateOf(th.about.day as number)}. Nobody else will read it.`,
    `${p.portrait} ${cap(words.temper(id))}. Tonight: ${words.mood(l.mood)}.`, `Voice: ${p.voice}`, `For example: "${p.sample[0]}"`, "",
    ...close.map((x) => { const sore = town.fact(town.tie(id, x).sore); return `${p.short} ${words.warm(town.tie(id, x).warm)} ${town.short(x)}.${sore ? ` Holds this against ${town.short(x)}: ${sore.said}` : ""}`; }), "",
    "TODAY, all of it true:", ...facts.map((f) => { const k = town.s.knows[id]![f.id]; return `- ${f.said}${k?.how === "heard" && k.from ? ` (${town.short(k.from)} told ${p.short})` : k?.how === "saw" ? ` (${p.short} saw it)` : ""}`; }), facts.length ? "" : "- Nothing out of the way.",
    hid ? `WHAT ${p.short.toUpperCase()} HASN'T TOLD ANYONE: ${hid.said}` : "",
    l.want.what ? `${p.short} wants to ${l.want.what}.` : "", "",
    `Write tonight's entry: {"entry": "…", "mind": "…"}. "entry" is two to five sentences, first person, under 420 characters, only about what's above. "mind" is the one thing left turning over, first person, under 90 characters, and not the secret itself.`].join("\n");
  return { system: systemFor(), user, tokens: 320, schema: { type: "object", additionalProperties: false, required: ["entry", "mind"], properties: { entry: { type: "string", maxLength: 520 }, mind: { type: "string", maxLength: 120 } } } };
}

export function useDiary(town: Town, th: Thought, raw: unknown): void {
  const got = raw as { entry?: unknown; mind?: unknown } | null | undefined;
  const entry = tidy(got?.entry, 520);
  const near = (th.about.facts as number[]).map((id) => town.fact(id)?.said ?? "").join(" ");
  const odd = entry ? strangers(entry)[0] ?? strangeStart(entry, near) : undefined;
  const good = entry && entry.length > 30 && !odd ? entry : undefined;
  if (got) { if (good) town.judge("diary", "kept"); else town.judge("diary", "dropped", odd ? unknown([odd]) : "too short, or not plain text"); }
  write(town, th.who[0]!, th.about.day as number, good);
  const mindful = tidy(got?.mind, 120);
  const off = mindful ? strangers(mindful)[0] ?? strangeStart(mindful, near) : undefined;
  if (good) { if (mindful && !off) town.judge("thought", "kept"); else town.judge("thought", "dropped", off ? unknown([off]) : "not plain text"); }
  if (good && mindful && !off) { town.live(th.who[0]!).mind = mindful; town.live(th.who[0]!).last.mind = town.t; }
}

function write(town: Town, id: string, day: number, text: string | undefined): void {
  const mood = Math.round(town.live(id).mood);
  town.out.diaries.push({ who: id, day, text: text ?? diaryByHeart(town, id), mood, by: text ? "model" : "code" });
}

function diaryByHeart(town: Town, id: string): string {
  const { rng } = town;
  const l = town.live(id);
  const out = [line(town, id, l.mood > 14 ? "diary_good" : l.mood < -10 ? "diary_bad" : "diary_plain")];
  let n = 0;
  const done = new Set<string>();
  for (const f of dayFor(town, id)) {
    if (n >= 3) break;
    const k = town.s.knows[id]![f.id]!;
    // Once is enough for a thing that happened twice.
    const same = `${f.kind}.${f.who.join()}`;
    if (done.has(same)) continue;
    done.add(same);
    const part = f.who.indexOf(id);
    const slots = { a: town.short(f.who[0] ?? ""), b: town.short(f.who[1] ?? ""), place: f.place ? PLACE[f.place].name : "", about: f.about, thing: f.kind === "got" ? asMine(id, f.thing ?? "") : f.thing ?? "", coins: f.coins ?? 0 };
    if (f.kind === "decided") { out.push(`Have made up my mind to ${f.about}.`); n++; continue; }
    if (part >= 0 && part < 2) {
      const mine = MINE[f.kind]?.[part];
      out.push(mine ? fill(mine, slots) : f.kind === "incident" || f.kind === "out" ? `${rng.pick(["That business over", "Can't stop thinking about", "Still on my mind:"])} ${f.about}.` : f.said);
    } else if (f.weight > 18 && f.said.length < 170) out.push(k.how === "heard" && k.from && f.who.includes(k.from) ? `${town.short(k.from)} told me all about ${f.about.replaceAll(`${town.short(k.from)}'s`, "the")}.` : fill(rng.pick(HEARD_WORDS[k.how === "heard" && k.from ? "heard" : "saw"]), { said: f.said, b: town.short(k.from ?? "") }));
    else continue;
    n++;
  }
  const hid = burden(town, id);
  if (hid && rng.chance(0.22)) out.push(rng.pick([`Nobody knows about ${hid.about}.`, `I've still not said a word about ${hid.about}.`, `I could tell someone about ${hid.about}. I could.`]));
  const next = l.plans.find((p) => p.who && (p.do === "meet" || p.do === "help" || p.do === "apologise" || p.do === "confront"));
  if (next) out.push(next.do === "meet" ? `Tomorrow, ${next.thing} with ${town.short(next.who!)}.` : next.do === "help" ? (next.mine ? `${cap(town.short(next.who!))} is coming to help with ${next.thing}.` : `Promised ${town.short(next.who!)} a hand with ${next.thing}.`) : next.do === "apologise" ? `I shall have to go and find ${town.short(next.who!)}.` : `${town.short(next.who!)} will hear from me.`);
  else if (rng.chance(0.7)) out.push(line(town, id, "diary_end"));
  return cap(own(town, id, out.join(" ")));
}

// ---------------------------------------------------------------- history, and coming back to it

export function dayRow(town: Town, day: number): DayRow {
  const { s } = town;
  return {
    day, sky: s.aim.name, mood: IDS.map((id) => Math.round(town.live(id).mood)), purse: IDS.map((id) => Math.round(town.live(id).purse)),
    warm: IDS.flatMap((a) => IDS.map((b) => (a === b ? 0 : Math.round(town.tie(a, b).warm)))),
    couples: s.couples.map((c) => `${c.a}+${c.b}:${c.stage}`), works: s.works.map((w) => `${w.kind}:${Math.round(w.done * 100)}`), issue: s.issue,
  };
}

export interface Digest { days: number; lines: { text: string; who: string[]; day?: number }[]; issues: { no: number; date: string; head: string }[] }

/** What someone away since `then` ought to be told first. `facts` are the weightiest since, from the archive. */
export function digest(town: Town, then: DayRow, facts: readonly Fact[], issues: Digest["issues"]): Digest {
  const now = dayRow(town, town.day);
  const days = town.day - then.day;
  const lines: Digest["lines"] = [];
  let n = then.day;
  const say = (key: keyof typeof DIGEST, slots: Parameters<typeof fill>[1], who: string[], day?: number) => {
    const list = DIGEST[key];
    lines.push({ text: cap(fill(list[n++ % list.length]!, { days, ...slots })), who, ...(day !== undefined ? { day } : {}) });
  };
  const pairs = (list: string[], stage: string) => list.filter((c) => c.endsWith(`:${stage}`)).map((c) => c.split(":")[0]!);
  for (const stage of ["wed", "courting"] as const) for (const pair of pairs(now.couples, stage)) if (!pairs(then.couples, stage).includes(pair)) { const [a, b] = pair.split("+") as [string, string]; say(stage, { a: town.short(a), b: town.short(b) }, [a, b]); }
  for (const c of then.couples) { const pair = c.split(":")[0]!; if (!now.couples.some((x) => x.startsWith(`${pair}:`))) { const [a, b] = pair.split("+") as [string, string]; say("parted", { a: town.short(a), b: town.short(b) }, [a, b]); } }
  for (const f of facts.filter((x) => x.kind === "out").slice(0, 3)) say("out", { said: cap(f.said.replace(/^It came out that /, "")) }, f.who, dayOf(f.t));
  for (const w of now.works) { const [kind, done] = w.split(":"); if (done === "100" && !then.works.includes(w)) { say("built", { thing: WORKS[kind as keyof typeof WORKS].name }, []); } }
  // Two are friends when each likes the other, and at odds when neither does.
  const swings: { a: string; b: string; by: number }[] = [];
  IDS.forEach((a, i) => IDS.forEach((b, j) => {
    if (i >= j) return;
    const was = Math.min(then.warm[i * 16 + j]!, then.warm[j * 16 + i]!);
    const is = Math.min(now.warm[i * 16 + j]!, now.warm[j * 16 + i]!);
    const best = Math.max(now.warm[i * 16 + j]!, now.warm[j * 16 + i]!);
    if ((was < 12 && is > 34) || (was > 0 && is < -22 && best < -10)) swings.push({ a, b, by: is - was });
  }));
  swings.sort((x, y) => Math.abs(y.by) - Math.abs(x.by));
  for (const { a, b, by } of swings.slice(0, 3)) say(by > 0 ? "friends" : "foes", { a: town.short(a), b: town.short(b) }, [a, b]);
  const told = new Set(lines.flatMap((l) => l.text));
  for (const f of facts) {
    if (lines.length >= 7) break;
    if (["out", "built", "courting", "wed", "parted", "gale", "snow"].includes(f.kind) || told.has(f.said) || f.secret) continue;
    lines.push({ text: f.said, who: f.who, day: dayOf(f.t) });
    told.add(f.said);
  }
  return { days, lines: lines.slice(0, 7), issues };
}
