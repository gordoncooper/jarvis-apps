// What the model is told. The kit's guide is the system message of every call, word for word, so a
// server that remembers its last prompt reads it once.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { GUIDE, lists } from "./kit.ts";
import { inspect, thought, type Problem, type Settings } from "./inspect.ts";
import type { Message } from "./model.ts";

const list = (names: string[]) => names.join(", ");
const SYSTEM =
  `You make small arcade games for a family. People describe a game and play what you write a few minutes later, on a phone, so it has to work the first time and be fun at once.\n\n` +
  GUIDE.replace("{{sprites}}", list(lists.sprites))
    .replace("{{effects}}", list(lists.effects))
    .replace("{{palettes}}", list(lists.palettes))
    .replace("{{backdrops}}", list(lists.backdrops))
    .replace("{{moods}}", list(lists.moods));

/** The games that ship, which are also what the model is shown. The first line of each says what it teaches. */
export type House = { id: string; code: string; teaches: string; settings: Settings };
const DIR = join(import.meta.dir, "../games");
export const house: House[] = readdirSync(DIR)
  .filter((f) => f.endsWith(".js"))
  .sort()
  .map((f) => {
    const code = readFileSync(join(DIR, f), "utf8"),
      seen = inspect(code);
    if (seen.problems.length) throw new Error(`games/${f}: ${seen.problems[0].message}`);
    return { id: f.slice(0, -3), code, teaches: code.match(/^\/\/ (.*)/)?.[1] ?? "", settings: seen.settings };
  });

/** A rough count that errs high: a real model took a token for every 2.67 characters of all this. */
export const tokens = (text: string | number) => Math.ceil((typeof text === "number" ? text : text.length) / 2.6);
export const weigh = (m: Message[]) => m.reduce((n, x) => n + tokens(x.content) + 8, 0);

const str = (description: string, max = 200) => ({ type: "string", description, maxLength: max }),
  one = (names: string[]) => ({ type: "string", enum: names });
export const PLAN = {
  type: "object",
  additionalProperties: false,
  properties: {
    title: str("up to 24 letters", 28),
    how: str("one short line telling the player what to do", 90),
    view: one(lists.views),
    controls: one(lists.controls),
    button: str("the button's name for 'stick', or empty", 10),
    colors: one(lists.palettes),
    backdrop: one(lists.backdrops),
    music: one(lists.moods),
    look: one(lists.looks),
    cast: {
      type: "array",
      minItems: 1,
      maxItems: 8,
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          what: str("who or what it is", 24),
          sprite: str("a ready sprite's name, or empty to draw it with shape()", 20),
          job: one(["hero", "foe", "prize", "friend", "thing"]),
        },
        required: ["what", "sprite", "job"],
      },
    },
    goal: str("what the player is trying to do"),
    points: str("what gives points, and how many"),
    danger: str("what ends the game"),
    harder: str("how it gets harder"),
    twist: str("the one idea that makes this game its own"),
  },
  required: [
    "title",
    "how",
    "view",
    "controls",
    "button",
    "colors",
    "backdrop",
    "music",
    "look",
    "cast",
    "goal",
    "points",
    "danger",
    "harder",
    "twist",
  ],
};
export type Plan = {
  title: string;
  how: string;
  view: string;
  controls: string;
  button: string;
  colors: string;
  backdrop: string;
  music: string;
  look: string;
  cast: { what: string; sprite: string; job: string }[];
  goal: string;
  points: string;
  danger: string;
  harder: string;
  twist: string;
};

const PLANNING = `Reply with JSON only, with these keys: title, how, view, controls, button, colors, backdrop, music, look, cast (a list of { what, sprite, job }), goal, points, danger, harder, twist.
- One mechanic a child understands in five seconds, with one twist. Small and finished beats big.
- What they named is on the screen, and doing what they said.
- Choose the simplest controls that fit, and 'tall' unless the game is about moving sideways.
- A sprite's name must come from the list. Leave it empty for anything that isn't there.
- The title and the characters are your own inventions, never a known game's.`;

const RULES = `Write the whole game now, in one \`\`\`js block and nothing else.
- Between 90 and 220 lines, finished. No placeholders, no "add more here".
- The first ten seconds are easy: a beginner lasts at least 20 seconds, a good player a few minutes. ramp() makes it harder.
- Nothing dangerous appears on top of the player or without a moment's warning, and there is always a way through.
- Every single thing the player does is answered: a sound, a burst, a squash, a word that floats up.
- Big and clear, since it's played on a phone: the hero is about 56 to 72 pixels across, foes and prizes 44 or more, and only a swarm is smaller. The hero is easy to tell from the rest.
- Drop what has left the screen (it.gone = true inside each()).
- Give points with addScore for doing well, and more for doing something risky or clever. End with gameOver() or win().
- Use only the kit's words and plain JavaScript. Declare every variable you use.`;

const show = (h: House) => `Here is a finished game from this arcade. ${h.teaches}\n\`\`\`js\n${h.code.trim()}\n\`\`\``;
/** The shipped games nearest to this one: same controls first, then the same view and looks. */
const nearest = (p: Pick<Plan, "controls" | "view" | "backdrop">): House[] => {
  const kin: Record<string, string> = { tap: "steer", steer: "tap", drag: "point", point: "swipe", swipe: "point", stick: "steer" };
  const rate = (h: House) =>
    (h.settings.controls === p.controls ? 6 : h.settings.controls === kin[p.controls] ? 3 : 0) +
    (h.settings.view === p.view ? 1 : 0) -
    h.code.length / 20000;
  return [...house].sort((a, b) => rate(b) - rate(a));
};
const spell = (
  p: Plan,
) => `The plan:\n- title: ${p.title}\n- how: ${p.how}\n- view: '${p.view}', controls: '${p.controls}'${p.button ? `, button: '${p.button}'` : ""}, colors: '${p.colors}', backdrop: '${p.backdrop}', music: '${p.music}'${p.look && p.look !== "flat" ? `, look: '${p.look}'` : ""}
- on the screen: ${p.cast.map((c) => `${c.what} (${c.job}, ${c.sprite ? `sprite '${c.sprite}'` : "draw it with shape()"})`).join("; ")}
- goal: ${p.goal}\n- points: ${p.points}\n- danger: ${p.danger}\n- harder: ${p.harder}\n- twist: ${p.twist}`;
const quote = (s: string) => `"""${s.replaceAll('"""', "'''")}"""`;

const sys: Message = { role: "system", content: SYSTEM };
export const askPlan = (request: string): Message[] => [
  sys,
  { role: "user", content: `Someone in the family asked for this game:\n${quote(request)}\n\nBefore writing it, plan it. ${PLANNING}` },
];
export const askChangedPlan = (request: string, code: string): Message[] => [
  sys,
  {
    role: "user",
    content: `This game is on the shelf:\n\`\`\`js\n${code.trim()}\n\`\`\`\n\nSomeone wants a new one made from it, changed like this:\n${quote(request)}\n\nBefore writing it, plan the new game. Keep everything they didn't mention. Give it a title of its own that shows what changed. ${PLANNING}`,
  },
];

/** The same question again, to a model whose answer held no plan. */
export const insist = (messages: Message[]): Message[] => [
  ...messages.slice(0, -1),
  {
    role: "user",
    content: `${messages.at(-1)!.content}\n\nYour last answer held no plan. Reply with the JSON object alone, and nothing before it.`,
  },
];

/** Tokens kept free for the answer when choosing how many finished games to show. */
const ROOM_TO_WRITE = 7000;

/** What the plan would have settled. */
const UNPLANNED = `Decide first what the player does, which controls fit that, what gives points and what ends the game. One mechanic a child understands in five seconds, with one twist. What they named is on the screen, and doing what they said. The title and the characters are your own inventions, never a known game's.`;

/** Write it. As many finished games go along as fit beside the answer. */
export function askGame(request: string, plan: Plan | null, room: number, parent?: string, last?: string): Message[] {
  const settled = plan ? spell(plan) : UNPLANNED;
  const tail = parent
    ? `Here is the game to change:\n\`\`\`js\n${parent.trim()}\n\`\`\`\n\nThe change asked for:\n${quote(request)}\n\n${settled}\n\nKeep what works and what they didn't mention: the same feel, the same code where it still fits. ${RULES}`
    : `Someone in the family asked for this game:\n${quote(request)}\n\n${settled}\n\n${RULES}`;
  const again = last ? `\n\nYour last try had to be thrown away: ${last}` : "";
  const shown: string[] = [];
  for (const h of nearest(plan ?? { controls: "", view: "tall", backdrop: "" })) {
    if (shown.length >= (parent ? 1 : 2)) break;
    const next = [...shown, show(h)];
    if (tokens(SYSTEM) + tokens(next.join("\n\n")) + tokens(tail) + ROOM_TO_WRITE > room) continue;
    shown.push(show(h));
  }
  return [sys, { role: "user", content: [...shown, tail + again].join("\n\n") }];
}

const around = (code: string, line?: number | null) => {
  if (!line) return "";
  const ls = code.split("\n"),
    a = Math.max(0, line - 4);
  return `\n${ls
    .slice(a, line + 3)
    .map((l, i) => `${a + i + 1 === line ? ">" : " "} ${a + i + 1}: ${l}`)
    .join("\n")}\n`;
};
export const describe = (p: Problem) =>
  `${p.message}${p.line ? ` (line ${p.line}${p.at ? `, after ${p.at} seconds of play` : ""})` : p.at ? ` (after ${p.at} seconds of play)` : ""}`;

/** Troubles that mean there is no file worth mending. */
export const starts = ["cut", "empty", "long", "model"];

/** Say what went wrong and where; a small fix may come back as small as it is. */
export function askMend(code: string, problems: Problem[], round: number, plan?: Plan | null): Message[] {
  const whole = round >= 3 || problems.some((p) => starts.includes(p.kind));
  const how = whole
    ? "Write the whole file again, corrected, in one ```js block and nothing else."
    : `Find the cause, and check the rest of the file for the same mistake. Reply with only the changes, each one like this, copying the old lines exactly:
<<<<<<< OLD
the lines as they are now
=======
the lines as they should be
>>>>>>> NEW
If most of the file has to change, send the whole file in one \`\`\`js block instead.`;
  return [
    sys,
    {
      role: "user",
      content: `This game was tried out by a robot that plays with random input, and it failed:\n\`\`\`js\n${code.trim()}\n\`\`\`\n\nWhat went wrong:\n${problems.map((p) => `- ${describe(p)}${around(code, p.line)}`).join("\n")}\n\n${whole && plan ? spell(plan) + "\n\n" : ""}${how}`,
    },
  ];
}

/** The OLD and NEW lines of each change in a reply, without the blank lines round them. Null when the last one never ends. */
function readEdits(reply: string): { old: string[]; now: string[] }[] | null {
  const edits: { old: string[]; now: string[] }[] = [],
    trim = (ls: string[]) => {
      const a = ls.findIndex((l) => l.trim()),
        b = ls.findLastIndex((l) => l.trim());
      return a < 0 ? [] : ls.slice(a, b + 1);
    };
  let into: "old" | "now" | null = null,
    e = { old: [] as string[], now: [] as string[] };
  for (const l of reply.replaceAll("\r", "").split("\n")) {
    const mark = l.trimStart().match(/^(<{5}|={5}|>{5})/)?.[1][0];
    if (mark === "<") {
      into = "old";
      e = { old: [], now: [] };
    } else if (mark === "=" && into === "old") into = "now";
    else if (mark === ">" && into === "now") {
      edits.push({ old: trim(e.old), now: trim(e.now) });
      into = null;
    } else if (into) e[into].push(l);
  }
  return into ? null : edits;
}

/** Lay the model's changes over the file. Null when one doesn't fit. */
export function applyEdits(code: string, reply: string): string | null {
  const edits = readEdits(reply);
  if (!edits?.length) return null;
  const key = (l: string) => l.trim().replace(/\s+/g, " ").replace(/;$/, ""),
    lines = code.split("\n"),
    keys = lines.map(key),
    fits = (old: string[]) => {
      const find = old.map(key),
        hits: number[] = [];
      if (find.length) for (let i = 0; i + find.length <= keys.length; i++) if (find.every((l, k) => keys[i + k] === l)) hits.push(i);
      return hits;
    };
  // askMend shows lines as "> 19: goat.y = 1", and some come back that way.
  const NUMBER = /^\s*>?\s*\d+:( |$)/,
    numbered = (ls: string[]) => ls.length > 0 && ls.every((l) => !l.trim() || NUMBER.test(l)),
    bare = (ls: string[]) => ls.map((l) => l.replace(NUMBER, ""));
  for (let { old, now } of edits) {
    let hits = fits(old);
    if (!hits.length && numbered(old)) hits = fits((old = bare(old)));
    if (hits.length !== 1) return null;
    if (numbered(now) && !numbered(old)) now = bare(now);
    lines.splice(hits[0], old.length, ...now);
    keys.splice(hits[0], old.length, ...now.map(key));
  }
  return lines.join("\n");
}

/** Read a plan leniently: whatever is missing or odd gets a sensible value. Null when there's no plan in it at all. */
export function readPlan(text: string, request: string, near: (w: string, l: string[]) => string | null): Plan | null {
  let raw: any = {};
  const t = thought(text),
    a = t.indexOf("{"),
    b = t.lastIndexOf("}");
  try {
    raw = JSON.parse(t.slice(a, b + 1));
  } catch {}
  if (![raw?.title, raw?.goal, raw?.how].some((v) => typeof v === "string" && v.trim())) return null;
  const s = (v: unknown, n: number, or = "") => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : or) || or,
    o = (v: unknown, l: string[], or: string) => (typeof v === "string" && near(v, l)) || or;
  const words = request
    .replace(/[^\p{L}\p{N} ']/gu, " ")
    .split(/\s+/)
    .filter((w) => !/^(a|an|the|that|who|which|of|on|in|to|and|with|is|are|game|where|you)$/i.test(w))
    .slice(0, 3)
    .join(" ")
    .slice(0, 24);
  return {
    title: s(raw.title, 28, words ? words[0].toUpperCase() + words.slice(1) : "Untitled"),
    how: s(raw.how, 90),
    view: o(raw.view, lists.views, "tall"),
    controls: o(raw.controls, lists.controls, "tap"),
    button: s(raw.button, 10),
    colors: o(raw.colors, lists.palettes, "dusk"),
    backdrop: o(raw.backdrop, lists.backdrops, "stars"),
    music: o(raw.music, lists.moods, "bouncy"),
    look: o(raw.look, lists.looks, "flat"),
    cast: (Array.isArray(raw.cast) ? raw.cast : []).slice(0, 8).map((c: any) => ({
      what: s(c?.what, 24, "someone"),
      sprite: o(c?.sprite, lists.sprites, ""),
      job: o(c?.job, ["hero", "foe", "prize", "friend", "thing"], "thing"),
    })),
    goal: s(raw.goal, 200, request),
    points: s(raw.points, 200, "1 point for each success"),
    danger: s(raw.danger, 200, "touching something bad"),
    harder: s(raw.harder, 200, "everything speeds up"),
    twist: s(raw.twist, 200, "your choice"),
  };
}
