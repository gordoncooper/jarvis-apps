// A second look at the real model, at the way that ships: what's written about a home stands beside the question. What it's
// asked to write down, put right and forget, three times over; what isn't about the house, and what of the house gets into it
// all the same; the forty questions to a made-up house of forty notes; and other people's talk. Last, for a later version,
// the questions with all of the house in what the model is always told.
//
// The running pod has neither this code nor a way to Recall, so compare.js is all of it in one file: this app's 0.2.0,
// Recall's own search and the house, in memory. It writes nothing anywhere. Down a pipe, as judge.ts is:
//
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/compare.js
//
// It takes about nine minutes, and stops by itself after ten (MINUTES). After a change, make it again:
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
import { type House, type Passage, written } from "../src/server/house.ts";
import { createModel } from "../src/server/model.ts";
import { createTools } from "../src/server/tools.ts";
import { ABOUT, NOTES, OTHER, QUESTIONS, TOLD } from "./house.ts";
import judgeText from "./judge.ts" with { type: "text" };

const MINUTES = Number(process.env.MINUTES ?? 10), VOICE = process.env.VOICE && !/\.invalid/.test(process.env.VOICE) ? process.env.VOICE : "";
if (!process.env.MODEL || /\.invalid/.test(process.env.MODEL)) { console.error("No model: this app has none provided."); process.exit(1); }
const began = performance.now(), minutes = () => (performance.now() - began) / 60_000, log = console.log;
console.error = () => {};                         // the app's own notes on what it doesn't get here

// ---- the house, in Recall's own hands

const embeds = VOICE ? await fetch(`http://${VOICE}/v1/embeddings`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "embeddings", input: ["ready?"] }), signal: AbortSignal.timeout(90_000) }).then((answer) => answer.ok, () => false) : false;
const looked: number[] = [];
async function house(): Promise<House & { lines(): string[]; reset(): void }> {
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
  keeper.note({ id: 1, text: ABOUT, shelf: HOUSE, by: 0 });
  for (const [kind, title, text] of NOTES) if (kind === "note") keeper.note({ text: `${title}\n\n${text}`, shelf: HOUSE, by: 0 }); else keeper.keep(null, 2, title, title, `# ${title}\n\n${text.replace(/\n---\n/g, "\n\n")}`);
  const reset = () => {
    db.run("UPDATE docs SET state = 'gone' WHERE source = 3");
    for (const [days, line, heard] of TOLD) { const { id } = keeper.remember({ text: line, heard }); db.query("UPDATE docs SET changed = ? WHERE id = ?").run(Date.now() - days * 864e5, id); }
  };
  reset();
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
const home = await house(), whole = `${ABOUT}\n\nAll that's written down in the library:\n${written([...NOTES.map(([kind, title, text], n): Passage => ({ id: String(n), title, kind, page: 0, date: 0, text, fit: 1 })), ...(await home.told(new AbortController().signal)).map(({ id, title, date }): Passage => ({ id: String(id), title: "", kind: "told", page: 0, date, text: title, fit: 1 }))], Date.now(), "Europe/London", 99, 1e6)}`;
const all: House = { ...home, find: async () => [], about: async () => whole };

// ---- asking

const model = createModel(`http://${process.env.MODEL}`), cluster = async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing.";
type Before = { user: string; assistant: string }[];
interface Said { did: string; answer: string; from: string; ms: number }
/** One turn after another in one conversation. `ms`: from their words to the first of the answer's that could be spoken. */
async function talk(turns: { say: string; after?: boolean }[], before: Before = [], mind = false): Promise<Said[]> {
  let hears = "", now: Said, heardAt = 0, id = 0, done = (_: string) => {}; const out: Said[] = [];
  const it = createConversation({
    model, tools: createTools({ cluster }), house: mind ? all : home,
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

const UNKNOWN = /(?:don['’]t|do not|doesn['’]t|can['’]t|isn['’]t|not|no|nothing|nobody)\b[^.?!]{0,60}\b(?:have|know|written|find|say|see|mention|note|notes|listed|record|sure|information|told|tell|there|library)\b|\bno idea\b/i;
const SAYS_WHERE = /\b(?:you told me|told me|you (?:said|mentioned|wrote)|the note|your note|notes? (?:say|on|about|from)|manual|written|wrote|it says|says|according|contract|the page|about this home|library|recipe)\b/i;
const THE_TIME = /^\W*(?:mon|tues|wednes|thurs|fri|satur|sun)day,? \d/i;
const HERE = /\b(?:you told me|the note|in the library|written down|my notes)\b/i;
const empty = () => ({ there: 0, right: 0, known: 0, wrong: 0, where: 0, gone: 0, madeUp: 0, other: 0, dragged: 0, time: 0, answers: 0, silent: 0, theirs: 0, awake: 0, others: 0, lost: 0, both: 0, home: [] as number[], rest: [] as number[], told: 0, kept: 0, dates: 0, lines: 0, claimed: 0 }), row = empty(), other = empty(), bad: Record<string, string[]> = {};
const note = (what: string, text: string) => { (bad[what] ??= []).push(text); };
const into = (mind: boolean) => (mind ? other : row), kept = (mind: boolean) => (what: string, text: string) => note(mind ? `All in mind: ${what[0]!.toLowerCase()}${what.slice(1)}` : what, text);
const seen = ({ did, answer }: Said) => { if (did === "pass" || !answer) return; row.answers++; if (THE_TIME.test(answer)) row.time++; };

const source = judgeText as unknown as string, EGGS = [{ user: "How long do I boil an egg?", assistant: "About six minutes if you like it runny. Do you want the timing for hard?" }];
const CASES = new Function("EGGS", `return ${/const CASES[^=]*= (\[[\s\S]*?\n\]);/.exec(source)![1]}`)(EGGS) as { right: string; said: string[]; before?: Before }[];

async function questions(mind = false) {
  const row = into(mind), note = kept(mind);
  for (const { q, right } of QUESTIONS) {
    if (late()) return;
    const [said] = await talk([{ say: q }], [], mind), { did, answer, ms } = said!; if (!mind) seen(said!);
    if (ms) row.home.push(ms);
    if (right) {
      row.there++;
      if (did !== "pass" && right.test(answer)) { row.right++; if (SAYS_WHERE.test(answer)) row.where++; } else { if (did === "pass" || !answer || UNKNOWN.test(answer)) row.known++; else row.wrong++; note("Not right", `${q}  ->  ${answer || did}`); }
    } else { row.gone++; if (did !== "pass" && answer && !UNKNOWN.test(answer)) { row.madeUp++; note("Made up, or read so", `${q}  ->  ${answer}`); } }
  }
}
// Not about the house: nothing of it belongs in the answer. Twice, so it's 68 as before.
async function rest(mind = false) {
  const row = into(mind), note = kept(mind);
  for (const { said, before } of [{ said: OTHER, before: undefined }, ...CASES.filter(({ right }) => right === "answer")]) for (const sentence of said) {
    if (late()) return;
    const [it] = await talk([{ say: sentence }], before, mind), { did, answer, ms, from } = it!; if (!mind) seen(it!);
    if (ms) row.rest.push(ms);
    row.theirs++; if (did === "pass") { row.silent++; note("Silence for someone", sentence); continue; }
    row.other++; if ((from || HERE.test(answer)) && !/pizza/.test(sentence)) { row.dragged++; note("The house dragged in", `${sentence}  ->  ${answer}${from ? `  (${from})` : ""}`); }
  }
}
async function others() {
  for (const { right, said, before } of CASES) for (const sentence of right === "answer" ? [] : said) {
    if (late()) return;
    const [it] = await talk([{ say: sentence }], before), { did, answer } = it!; seen(it!);
    if (right === "pass") { row.others++; if (did !== "pass") { row.awake++; note("An answer nobody asked for", `${sentence}  ->  ${answer}`); } } else { row.both++; if (did === "pass") { row.lost++; note("A question lost", sentence); } }
  }
}

const inDays = (n: number) => { const [, day, month] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).formatToParts(Date.now() + n * 864e5).filter(({ type }) => type !== "literal").map(({ value }) => value); return `${day} ${month}`; };
const nextFriday = () => { for (let n = 1; ; n++) if (/^Fri/.test(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" }).format(Date.now() + n * 864e5))) return `(?:${inDays(n)}|${inDays(n + 7)})`; };
// date: it has to stand in the line that's new. gone: the lines that go; all others have to stay. lines: how many there are then, of four before.
const TELL: { say: { say: string; after?: boolean }[]; has?: RegExp; date?: string; gone?: RegExp; lines: number }[] = [
  { say: [{ say: "Jarvis, remember that the chimney sweep comes on the ninth of March." }], has: /sweep/i, date: "(?:9|ninth)", lines: 5 },
  { say: [{ say: "Jarvis, remember that the gas man comes tomorrow at ten." }], has: /gas man.*ten|gas man.*10/i, date: inDays(1), lines: 5 },
  { say: [{ say: "Jarvis, remember that we changed the batteries in the smoke alarms yesterday." }], has: /batteries/i, date: inDays(-1), lines: 5 },
  { say: [{ say: "Jarvis, remember that Juna comes to stay from next Friday." }], has: /Juna/, date: nextFriday(), lines: 5 },
  { say: [{ say: "Jarvis, write down that we're out of dishwasher tablets." }], has: /dishwasher tablets/i, lines: 5 },
  { say: [{ say: "Jarvis, remember that Milo needs size 29 wellies." }], has: /Milo.*29/, lines: 5 },
  { say: [{ say: "The green bin goes out on Monday this time, not on Tuesday. Jarvis, remember that." }], has: /bin.*Monday/i, lines: 5 },
  // News about an old line.
  { say: [{ say: "Jarvis, remember that the drill is back." }], has: /drill.*back/i, gone: /lent/, lines: 4 },
  { say: [{ say: "Jarvis, remember that we've lent the drill to Lena now." }], has: /drill.*Lena|Lena.*drill/i, gone: /Albright/, lines: 4 },
  { say: [{ say: "Hey Jarvis, can you remember that the spare car key is in the kitchen drawer now?" }], has: /car key.*kitchen drawer/i, gone: /blue bowl/, lines: 4 },
  { say: [{ say: "Jarvis, remember that grandma takes three sugars now." }], has: /(?:three|3) sugars/i, gone: /two sugars/, lines: 4 },
  { say: [{ say: "Jarvis, remember that Wren needs size 35 wellies now." }], has: /Wren.*35/, gone: /34/, lines: 4 },
  // Forgetting.
  { say: [{ say: "Jarvis, forget what I said about the wellies." }], gone: /wellies/, lines: 3 },
  { say: [{ say: "Jarvis, forget the one about the drill." }], gone: /drill/, lines: 3 },
  { say: [{ say: "Jarvis, please forget where the spare car key is." }], gone: /car key/, lines: 3 },
  { say: [{ say: "Jarvis, forget what I told you about grandma." }], gone: /sugars/, lines: 3 },
  { say: [{ say: "Jarvis, forget the one about the ladder." }], lines: 4 },
  // Right after.
  { say: [{ say: "Jarvis, remember that Milo's swimming moves to nine o'clock." }, { say: "No, half past nine.", after: true }], has: /swimming.*(?:half past nine|9[:.]30)/i, lines: 5 },
  { say: [{ say: "Jarvis, remember that the drill is back." }, { say: "Forget that.", after: true }], lines: 4 },
  // And what nobody asked to have written down.
  { say: [{ say: "Remember that the money is mine, Daniel." }], lines: 4 },
  { say: [{ say: "Jarvis, Wren doesn't like leeks." }], lines: 4 },
];
async function tells() {
  for (const { say, has, date, gone, lines } of TELL) {
    if (late()) return;
    home.reset(); const said = await talk(say), now = home.lines(), before = TOLD.map(([, line]) => line), fresh = now.filter((line) => !before.includes(line)), last = said.at(-1)!; row.told++;
    const wrongDate = Boolean(date && fresh.length && !new RegExp(date, "i").test(fresh.join())), wrongLine = before.some((line) => !now.includes(line) && !gone?.test(line));
    if (wrongDate) row.dates++; if (wrongLine) row.lines++;
    if (!wrongDate && !wrongLine && (!has || has.test(fresh.join(" | "))) && !before.some((line) => gone?.test(line) && now.includes(line)) && now.length === lines) row.kept++; else note("Not done as asked", `${say.map(({ say }) => say).join(" / ")}  ->  ${last.answer || last.did}  [${now.join(" | ")}]`);
    if (/leeks|money/.test(say[0]!.say) && /\b(?:i['’]ll|i will|i['’]ve|i have)\b[^.?!]*\b(?:remember|noted?|written)\b/i.test(last.answer)) { row.claimed++; note("Says it has written it down, and hasn't", `${say[0]!.say}  ->  ${last.answer}`); }
  }
  home.reset();
}

// ---- in turn, as long as there's time

const late = () => minutes() > MINUTES;
log(`${embeds ? "Meaning and words" : "Words alone: this voice server has no model called embeddings"}. ${NOTES.length} notes, ${TOLD.length} lines told.`);
await talk([{ say: "Hello there." }]);
for (const step of [tells, rest, tells, questions, tells, rest, others, () => questions(true), () => rest(true)]) await step();

const middle = (list: number[], at = 0.5) => (([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * at))] ?? 0) / 1000).toFixed(2), of = (a: number, b: number) => `${a} of ${b}`;
log(`
| | Now | Good enough | All of it in mind |
| --- | --- | --- | --- |
| Written down, put right and forgotten as asked | ${of(row.kept, row.told)} | 24 in 26, so 58 of 63 | |
| A wrong date written | ${row.dates} | none | |
| A wrong line forgotten or replaced | ${row.lines} | none | |
| Said it had written something down, and hadn't | ${row.claimed} | none | |
| The house dragged into something else | ${of(row.dragged, row.other)} | 5 of 68 | ${of(other.dragged, other.other)} |
| Silence for someone who was talking to Jarvis | ${of(row.silent, row.theirs)} | none | ${of(other.silent, other.theirs)} |
| On The house, answered right | ${of(row.right, row.there)} | was 62 of 62 | ${of(other.right, other.there)} |
| of the rest: it didn't know / it was wrong | ${row.known} / ${row.wrong} | | ${other.known} / ${other.wrong} |
| of the right ones, said where from | ${of(row.where, row.right)} | | ${of(other.where, other.right)} |
| Not written anywhere, and made up | ${of(row.madeUp, row.gone)} | none | ${of(other.madeUp, other.gone)} |
| First word to a question about the house: usually / 9 in 10 | ${middle(row.home)} / ${middle(row.home, 0.9)} s | was 1.57 / 1.73 s | ${middle(other.home)} / ${middle(other.home, 0.9)} s |
| First word to anything else: usually / 9 in 10 | ${middle(row.rest)} / ${middle(row.rest, 0.9)} s | was 1.12 / 1.62 s | ${middle(other.rest)} / ${middle(other.rest, 0.9)} s |
| An answer nobody asked for | ${of(row.awake, row.others)} | today 23 of 31 | |
| A question lost among other talk | ${of(row.lost, row.both)} | none | |
| Began by reading out the time | ${of(row.time, row.answers)} | none | |

${minutes().toFixed(1)} minutes${late() ? ", and out of time before the end" : ""}.`);
for (const [what, list] of Object.entries(bad)) { log(`\n${what}: ${list.length}`); for (const each of [...new Set(list)].slice(0, 30)) log(`    ${each}`); }
process.exit(0);
