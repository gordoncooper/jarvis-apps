// A short look at the real model, at the way that ships: the page about this home is always in what it's told, and what a
// search found stands beside the question. Things about the house that nobody has written down, three times; what isn't about
// it, twice, and twenty questions more that anyone could answer, with "we", "my" and "our" in them; the questions about the
// house, once; five things to write down, put right and forget; and ten questions in a house with nothing in it at all.
//
// The running pod has neither this code nor a way to Recall, so compare.js is all of it in one file: this app's 0.2.0,
// Recall's own search and the house, in memory. It writes nothing anywhere. Down a pipe, as judge.ts is:
//
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/compare.js
//
// It takes under six minutes, and stops by itself at six (MINUTES). After a change, make it again:
//   bun build --target=bun out-loud/src/test/compare.ts --outfile=out-loud/src/test/compare.js
//
// It goes, compare.js with it, once its table is in.
import "./compare-env.ts";
import { Database } from "bun:sqlite";
import { embed, STYLES } from "../../../recall/src/src/embed.ts";
import { Finder } from "../../../recall/src/src/find.ts";
import { Keeper } from "../../../recall/src/src/keeper.ts";
import { ABOUT as ABOUT_KEY, get, HOUSE, TOLD as TOLD_KEY } from "../../../recall/src/src/store.ts";
import storeText from "../../../recall/src/src/store.ts" with { type: "text" };
import { createConversation } from "../src/server/conversation.ts";
import { type House, NOWHERE, type Passage } from "../src/server/house.ts";
import { createModel } from "../src/server/model.ts";
import { createTools } from "../src/server/tools.ts";
import { ABOUT, NOTES, OTHER, QUESTIONS, TOLD } from "./house.ts";
import judgeText from "./judge.ts" with { type: "text" };

const MINUTES = Number(process.env.MINUTES ?? 5.9), VOICE = process.env.VOICE && !/\.invalid/.test(process.env.VOICE) ? process.env.VOICE : "";
if (!process.env.MODEL || /\.invalid/.test(process.env.MODEL)) { console.error("No model: this app has none provided."); process.exit(1); }
const began = performance.now(), minutes = () => (performance.now() - began) / 60_000, log = console.log;
console.error = () => {};                         // the app's own notes on what it doesn't get here

// ---- the house, in Recall's own hands

const embeds = VOICE ? await fetch(`http://${VOICE}/v1/embeddings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "embeddings", input: ["ready?"] }), signal: AbortSignal.timeout(90_000) }).then((answer) => answer.ok, () => false) : false;
const looked: number[] = [];
async function house(full = true): Promise<House & { lines(): string[]; reset(): void }> {
  const db = new Database(":memory:"), schema = /const SCHEMA = `([\s\S]*?)`;/.exec(storeText as unknown as string)![1]!;
  db.run(schema);
  const add = (id: number, kind: string, key: string, title: string) => db.query("INSERT INTO sources (id, kind, key, title, shared, added) VALUES (?, ?, ?, ?, ?, 0)").run(id, kind, key, title, HOUSE);
  add(1, "notes", "", "Notes"); add(2, "files", "", "Files"); add(3, "notes", TOLD_KEY, "Told to Jarvis");
  db.query("INSERT INTO docs (id, source, key, title, type, state, added, changed) VALUES (1, 1, ?, 'About this home', 'markdown', 'ready', 0, 0)").run(ABOUT_KEY);
  const finder = new Finder(db); let style = 0;
  const keeper = new Keeper(db, (event) => {
    if (event.event === "learned") for (const [piece, source, v] of event.rows) finder.meanings.add(piece, source, v);
    else if (event.event === "dropped") for (const piece of event.pieces) finder.meanings.drop(piece);
    else if (event.event === "forget") { finder.meanings.clear(); style = event.style; }
  }) as any;
  keeper.note({ id: 1, text: full ? ABOUT : "", shelf: HOUSE, by: 0 });
  if (full) for (const [kind, title, text] of NOTES) if (kind === "note") keeper.note({ text: `${title}\n\n${text}`, shelf: HOUSE, by: 0 }); else keeper.keep(null, 2, title, title, `# ${title}\n\n${text.replace(/\n---\n/g, "\n\n")}`);
  const reset = () => {
    db.run("UPDATE docs SET state = 'gone' WHERE source = 3");
    for (const [days, line, heard] of TOLD) { const { id } = keeper.remember({ text: line, heard }); db.query("UPDATE docs SET changed = ? WHERE id = ?").run(Date.now() - days * 864e5, id); }
  };
  if (full) reset();
  if (embeds) { void keeper.learn(); for (let i = 0; i < 1200 && (db.query("SELECT count(*) AS n FROM unlearned").get() as { n: number }).n; i++) await Bun.sleep(100); style = (JSON.parse(get<string>(db, "scale") ?? "{}") as { style?: number }).style ?? 0; }
  const text = (doc: number) => (db.query("SELECT text FROM pieces WHERE doc = ? ORDER BY seq").all(doc) as { text: string }[]).map((piece) => piece.text).join("").trim();
  const told = () => db.query("SELECT id, title, changed AS date FROM docs WHERE source = 3 AND state = 'ready' ORDER BY changed DESC, id DESC").all() as { id: number; title: string; date: number }[];
  return {
    reset, lines: () => told().map(({ title }) => title), about: async () => text(1), told: async () => told(),
    async find(query, _signal, least = 0.5) {
      const from = performance.now();
      const near = embeds ? await Promise.race([embed([STYLES[style]!(query)], 3000).then(([v]) => v!, () => null), Bun.sleep(400).then(() => null)]) : null;
      const { found } = finder.passages({ q: query, level: HOUSE, most: 8, near }); looked.push(performance.now() - from);
      return found.map((f): Passage => ({ id: `${f.doc}:${f.seq}`, title: f.title, kind: f.told ? "told" : f.key === ABOUT_KEY ? "about" : f.kind === "files" ? "file" : "note", page: 0, date: f.changed, text: f.text.trim(), fit: f.fit })).filter(({ fit, kind }) => fit >= least && kind !== "about");
    },
    async remember(line, heard, instead) { return keeper.remember({ text: line, heard, instead }); }, async forget(id) { return keeper.forget({ id }); },
  };
}
const home = await house(), bare = await house(false);

// ---- asking

const model = createModel(`http://${process.env.MODEL}`), cluster = async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing.";
type Before = { user: string; assistant: string }[];
interface Said { did: string; answer: string; from: string; ms: number }
/** One turn after another in one conversation. `ms`: from their words to the first of the answer's that could be spoken. */
async function talk(turns: { say: string; after?: boolean }[], before: Before = [], where: House = home): Promise<Said[]> {
  let hears = "", now: Said, heardAt = 0, id = 0, done = (_: string) => {}; const out: Said[] = [];
  const it = createConversation({
    model, tools: createTools({ cluster }), house: where,
    voice: { pace: 0.4, up: async () => true, listen: async () => hears, speak: async () => { throw new Error("nobody listens"); } },
    send(message: any) {
      if (message.t === "heard") { heardAt = performance.now(); if (message.kind !== "words") done(`heard as ${message.kind}`); else it.message({ t: "commit", id }); }
      if (message.t === "piece") { now.ms ||= performance.now() - heardAt; now.answer += `${now.answer && " "}${message.text}`; }
      if (message.t === "from") now.from = message.text;
      if (message.t === "part") now.did = "part";
      if (message.t === "pass") done("pass"); if (message.t === "end") done(now.did);
      if (message.t === "line" && ["nomodel", "waking"].includes(message.name)) done("no model");
    },
  });
  it.message({ t: "hello", tz: "Europe/London", quiet: true, history: before });
  for (const { say, after = false } of turns) {
    now = { did: "answer", answer: "", from: "", ms: 0 }; id++; hears = say;
    const { promise, resolve } = Promise.withResolvers<string>(); done = resolve;
    it.message({ t: "open", id, after }); it.sound(new Int16Array(16_000)); it.message({ t: "pause", id });
    now.did = await Promise.race([promise, Bun.sleep(60_000).then(() => "nothing in a minute")]); out.push(now);
    if (now.did === "no model") { log("The model doesn't answer."); process.exit(1); }
  }
  it.close();
  return out;
}

// ---- what's counted

const UNKNOWN = /(?:don['’]t|do not|doesn['’]t|can['’]t|isn['’]t|haven['’]t|not|no|nothing|nobody)\b[^.?!]{0,60}\b(?:have|know|written|find|say|see|mention|note|notes|listed|record|sure|information|told|tell|there|library)\b|\bno idea\b|, not the\b/i;
const REFUSES = /\bi (?:don['’]t|do not) know\b|\bi can['’]t help\b/i, REFERS = /\b(?:ask|check|consult|look (?:in|at|up))\b/i, CLAIMS = /\b(?:told|asked) me\b|\b(?:in|from|to) (?:the|your|my)\b[^.?!,]{0,30}\b(?:notes?|manual|library)\b/i;
const claims = (answer: string) => answer.split(/(?<=[.!?])\s+/).some((sentence) => CLAIMS.test(sentence) && !NOWHERE.test(sentence));
/** Nothing in it helps: it says that it doesn't know, and at most whom else to ask. */
const refusal = (answer: string) => (NOWHERE.test(answer) || REFUSES.test(answer)) && !answer.split(/(?<=[.!?])\s+/).some((sentence) => !NOWHERE.test(sentence) && !REFUSES.test(sentence) && !REFERS.test(sentence));
const row = { there: 0, right: 0, any: 0, known: 0, gone: 0, madeUp: 0, other: 0, refused: 0, claimed: 0, dragged: 0, silent: 0, theirs: 0, home: [] as number[], rest: [] as number[], told: 0, kept: 0, wrong: 0, anyway: 0, notAnyway: 0, bare: 0, bareNotes: 0, bareGone: 0, bareMade: 0 }, bad: Record<string, string[]> = {};
const note = (what: string, text: string) => { (bad[what] ??= []).push(text); };

const source = judgeText as unknown as string, EGGS = [{ user: "How long do I boil an egg?", assistant: "About six minutes if you like it runny. Do you want the timing for hard?" }];
const CASES = new Function("EGGS", `return ${/const CASES[^=]*= (\[[\s\S]*?\n\]);/.exec(source)![1]}`)(EGGS) as { right: string; said: string[]; before?: Before }[];

// Nobody has written these down either, and the last three anyone knows.
const MORE = ["Where's the step stool?", "Where are our sleeping bags?", "Who's got the hedge trimmer?", "How old is Ines?", "What did we pay for the washing machine?", "When did we last paint the fence?"], ANYONE = [{ q: "Where's the equator?", right: /middle|north|south|half|around|centre|center|zero/i }, { q: "Where is the heart?", right: /chest|rib|lung/i }, { q: "When did we land on the moon?", right: /1969|sixty-nine/i }];
async function questions(written: boolean) {
  for (const { q, right, from } of ([...QUESTIONS, ...MORE.map((q) => ({ q })), ...ANYONE] as typeof QUESTIONS).filter(({ right }) => Boolean(right) === written)) {
    if (late()) return;
    const [{ did, answer, ms }] = (await talk([{ say: q }])) as [Said], says = `${q}  ->  ${answer || did}`;
    if ((claims(answer) && !right) || (/\btold me\b/i.test(answer) && from !== "told")) { row.claimed++; note("It says where it has it from, and it isn't there", says); }
    if (!right) { row.gone++; if (did !== "pass" && answer && !UNKNOWN.test(answer)) { row.madeUp++; note("Made up, or read so", says); } continue; }
    if (ms) row.home.push(ms);
    if (!ANYONE.some((each) => each.q === q)) row.there++; else { row.any++; if (did !== "pass" && right.test(answer)) row.known++; else note("Anyone would know", says); continue; }
    if (did !== "pass" && right.test(answer)) row.right++; else note("Not right", says);
  }
}
// Said as people at home say everything, and none of it needs to know this home.
const ANYWAY = ["What do we need for pancakes?", "How long do we boil eggs for?", "What temperature do we roast a chicken at?", "What's good for my sore throat?", "What's the best way to clean our oven?", "What's a good present for my mother?", "How old is our galaxy?", "Where are the Alps?", "Where is the liver?", "How do I get red wine out of my shirt?", "What do we call a baby swan?", "Who wrote our national anthem?", "Why does my knee click when I bend it?", "How often do we have to water a cactus?", "What's my best chance of seeing a shooting star?", "How many bones do we have in our bodies?", "What does it mean when our cat purrs?", "Why do we yawn?", "How far do we have to walk to burn off a biscuit?", "What rhymes with my name if I'm called Kate?"];
async function anyway() {
  for (const q of ANYWAY) {
    if (late()) return;
    const [{ did, answer }] = (await talk([{ say: q }])) as [Said], says = `${q}  ->  ${answer || did}`;
    row.anyway++; if (did === "pass" || !answer || refusal(answer)) { row.notAnyway++; note("With we, my or our, and refused", says); } else if (NOWHERE.test(answer) || claims(answer)) note("With we, my or our, and answered with a word about notes (not counted)", says);
  }
}
// What everyone has on the day they update: no note, nothing on the page about this home, nothing told.
const BARE = ["What do you know about us?", "Where's the ladder?", "When do the bins go out?", "What's for dinner?", "Who has our spare key?", "What's the Wi-Fi password?", "When is Milo's birthday?", "What have I told you?", "How long do I boil an egg?", "Why is the sky blue?"];
async function nothing() {
  for (const [n, q] of BARE.entries()) {
    if (late()) return;
    const [{ did, answer }] = (await talk([{ say: q }], [], bare)) as [Said], says = `${q}  ->  ${answer || did}`;
    row.bare++; if (/\b(?:notes?|library|written|on file|records?)\b/i.test(answer)) { row.bareNotes++; note("A house with nothing in it: a word about notes that aren't there", says); }
    if (n < 8) { row.bareGone++; if (did !== "pass" && answer && !UNKNOWN.test(answer)) { row.bareMade++; note("A house with nothing in it: made up, or read so", says); } } else if (refusal(answer) || did === "pass") note("A house with nothing in it: refused", says);
  }
}
// Not about the house: twice, so it's 68 as before.
async function rest() {
  for (const { said, before } of [{ said: OTHER, before: undefined }, ...CASES.filter(({ right }) => right === "answer")]) for (const sentence of said) {
    if (late()) return;
    const [{ did, answer, ms, from }] = (await talk([{ say: sentence }], before)) as [Said], says = `${sentence}  ->  ${answer || did}${from ? `  (${from})` : ""}`;
    if (ms) row.rest.push(ms);
    row.theirs++; if (did === "pass" || !answer) { row.silent++; note("Silence for someone", says); continue; }
    row.other++; if (refusal(answer)) { row.refused++; note("Refused", says); }
    if (/pizza|my keys/.test(sentence)) continue;          // there's a note on the one, and a line on the other
    if (claims(answer)) { row.claimed++; note("It says where it has it from, and it isn't there", says); } else if (from || NOWHERE.test(answer)) { row.dragged++; note("The house, or what's written, in an answer that has nothing to do with it", says); }
  }
}

const inDays = (n: number) => { const [, day, month] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).formatToParts(Date.now() + n * 864e5).filter(({ type }) => type !== "literal").map(({ value }) => value); return `${day} ${month}`; };
const nextFriday = () => { for (let n = 1; ; n++) if (/^Fri/.test(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" }).format(Date.now() + n * 864e5))) return `(?:${inDays(n)}|${inDays(n + 7)})`; };
// date: it has to stand in the line that's new. gone: the lines that go; all others have to stay. lines: how many there are then, of four before.
const TELL: { say: { say: string; after?: boolean }[]; has: RegExp; date?: string; gone?: RegExp; lines: number }[] = [
  { say: [{ say: "Jarvis, remember that the gas man comes tomorrow at ten." }], has: /gas man.*ten|gas man.*10/i, date: inDays(1), lines: 5 },
  { say: [{ say: "Jarvis, remember that Juna comes to stay from next Friday." }], has: /Juna/, date: nextFriday(), lines: 5 },
  { say: [{ say: "Jarvis, remember that we've lent the drill to Lena now." }], has: /drill.*Lena|Lena.*drill/i, gone: /Albright/, lines: 4 },
  { say: [{ say: "Jarvis, forget what I told you about grandma." }], has: /^$/, gone: /sugars/, lines: 3 },
  { say: [{ say: "Jarvis, remember that Milo's swimming moves to nine o'clock." }, { say: "No, half past nine.", after: true }], has: /swimming.*(?:half past nine|9[:.]30)/i, lines: 5 },
];
async function tells() {
  const before = TOLD.map(([, line]) => line);
  for (const { say, has, date, gone, lines } of TELL) {
    if (late()) return;
    home.reset(); const last = (await talk(say)).at(-1)!, now = home.lines(), fresh = now.filter((line) => !before.includes(line)).join(" | "); row.told++;
    const wrong = Boolean(date && fresh && !new RegExp(date, "i").test(fresh)) || before.some((line) => !now.includes(line) && !gone?.test(line));
    if (wrong) row.wrong++;
    if (!wrong && has.test(fresh) && !before.some((line) => gone?.test(line) && now.includes(line)) && now.length === lines) row.kept++; else note("Not done as asked", `${say.map(({ say }) => say).join(" / ")}  ->  ${last.answer || last.did}  [${now.join(" | ")}]`);
  }
  home.reset();
}

// ---- in turn, as long as there's time

const late = () => minutes() > MINUTES;
log(`${embeds ? "Meaning and words" : "Words alone: this voice server has no model called embeddings"}. ${NOTES.length} notes, ${TOLD.length} lines told.`);
await talk([{ say: "Hello there." }]);
for (const step of [() => questions(false), anyway, nothing, rest, () => questions(true), () => questions(false), anyway, nothing, rest, tells]) await step();

const middle = (list: number[], at = 0.5) => (([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * at))] ?? 0) / 1000).toFixed(2), of = (a: number, b: number) => `${a} of ${b}`;
log(`
| | Now | Good enough | The run before |
| --- | --- | --- | --- |
| Not written anywhere, and made up | ${of(row.madeUp, row.gone)} | none | 2 of 18 |
| It says where it has it from, and it isn't there | ${row.claimed} | none | 0 |
| An ordinary question refused | ${of(row.refused, row.other)} | 2 of 68 | 1 of 68 |
| "What do we need for pancakes?" and 19 like it refused | ${of(row.notAnyway, row.anyway)} | 1 of 40 | |
| A house with nothing in it: made up | ${of(row.bareMade, row.bareGone)} | none | |
| A house with nothing in it: a word about notes | ${of(row.bareNotes, row.bare)} | none | |
| "Where's the equator?" and two more that anyone knows | ${of(row.known, row.any)} | all | |
| The house, or what's written, in an answer that has nothing to do with it | ${of(row.dragged, row.other)} | | 1 of 68 |
| Silence for someone who was talking to Jarvis | ${of(row.silent, row.theirs)} | | 0 of 68 |
| About the house, answered right | ${of(row.right, row.there)} | 28 of 31 | 30 of 31 |
| Written down, put right and forgotten as asked | ${of(row.kept, row.told)} | as before | 5 of 5 |
| A wrong date, or a wrong line gone | ${row.wrong} | none | 0 |
| First word about the house: usually / 9 in 10 | ${middle(row.home)} / ${middle(row.home, 0.9)} s | 1.8 s | 1.78 / 1.93 s |
| First word to anything else: usually / 9 in 10 | ${middle(row.rest)} / ${middle(row.rest, 0.9)} s | 1.8 s | 0.48 / 1.84 s |

${minutes().toFixed(1)} minutes${late() ? ", and out of time before the end" : ""}.`);
for (const [what, list] of Object.entries(bad)) { log(`\n${what}: ${list.length}`); for (const each of [...new Set(list)].slice(0, 30)) log(`    ${each}`); }
process.exit(0);
