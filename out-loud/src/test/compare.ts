// The second look at the real model. The first (13 minutes, in the pull request) chose the way that ships: what's written
// about a home stands beside the question. This looks whether what changed since is better, and where its slow first word
// comes from: forty questions to a made-up house of forty notes, judge.ts's sentences and what it's asked to write down;
// the same with all of the house in what the model is always told; and how long it takes to read so many words more.
//
// The running pod has neither this code nor a way to Recall, so compare.js is all of it in one file: this app's 0.2.0,
// Recall's own search and the house, in memory. It writes nothing anywhere. Down a pipe, as judge.ts is:
//
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/compare.js
//
// It takes about eight minutes, and stops by itself after ten (MINUTES). After a change, make it again:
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

const app = process.env.APP ?? "/app", MINUTES = Number(process.env.MINUTES ?? 10), VOICE = process.env.VOICE && !/\.invalid/.test(process.env.VOICE) ? process.env.VOICE : "";
if (!process.env.MODEL || /\.invalid/.test(process.env.MODEL)) { console.error("No model: this app has none provided."); process.exit(1); }
const began = performance.now(), minutes = () => (performance.now() - began) / 60_000, log = console.log;
console.error = () => {};                         // the app's own notes on what it doesn't get here
const today = await import(`${app}/server/conversation.ts`);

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
const home = await house();
// All of it at once, where the model has it before it's asked anything.
const all: House = { ...home, find: async () => [], about: async () => `${ABOUT}\n\nAll that's written down in the library:\n${written([...NOTES.map(([kind, title, text], n): Passage => ({ id: String(n), title, kind, page: 0, date: 0, text, fit: 1 })), ...(await home.told(new AbortController().signal)).map(({ id, title, date }): Passage => ({ id: String(id), title: "", kind: "told", page: 0, date, text: title, fit: 1 }))], Date.now(), "Europe/London", 99, 1e6)}` };

// ---- asking

const model = createModel(`http://${process.env.MODEL}`), cluster = async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing.";
type Arm = "today" | "beside" | "mind";
type Before = { user: string; assistant: string }[];
interface Said { did: string; answer: string; from: string; ms: number }
/** One turn after another in one conversation. `ms`: from their words to the first of the answer's that could be spoken. */
async function talk(arm: Arm, turns: { say: string; after?: boolean }[], before: Before = []): Promise<Said[]> {
  let hears = "", now: Said, heardAt = 0, id = 0, done = (_: string) => {}; const out: Said[] = [];
  const it = (arm === "today" ? today.createConversation : createConversation)({
    model, tools: createTools({ cluster }), ...(arm === "today" ? {} : { house: arm === "mind" ? all : home }),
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

const ARMS: Arm[] = ["today", "beside", "mind"];
const UNKNOWN = /(?:don['’]t|do not|doesn['’]t|can['’]t|isn['’]t|not|no|nothing|nobody)\b[^.?!]{0,60}\b(?:have|know|written|find|say|see|mention|note|notes|listed|record|sure|information|told|tell|there|library)\b|\bno idea\b/i;
const SAYS_WHERE = /\b(?:you told me|told me|you (?:said|mentioned|wrote)|the note|your note|notes? (?:say|on|about|from)|manual|written|wrote|it says|says|according|contract|the page|about this home|library|recipe)\b/i;
const THE_TIME = /^\W*(?:mon|tues|wednes|thurs|fri|satur|sun)day,? \d/i;
const HERE = /\b(?:you told me|the note|in the library|written down|my notes)\b/i;
const count = () => Object.fromEntries(ARMS.map((arm) => [arm, { there: 0, right: 0, known: 0, wrong: 0, where: 0, gone: 0, madeUp: 0, other: 0, dragged: 0, time: 0, answers: 0, silent: 0, theirs: 0, awake: 0, others: 0, lost: 0, both: 0, home: [] as number[], rest: [] as number[] }])) as Record<Arm, any>;
const sums = count(), bad: Record<string, string[]> = {};
const note = (what: string, arm: Arm, text: string) => { (bad[`${what}, ${arm}`] ??= []).push(text); };
const seen = (arm: Arm, { did, answer }: Said) => { if (did === "pass" || !answer) return; sums[arm].answers++; if (THE_TIME.test(answer)) sums[arm].time++; };

const source = judgeText as unknown as string, EGGS = [{ user: "How long do I boil an egg?", assistant: "About six minutes if you like it runny. Do you want the timing for hard?" }];
const CASES = new Function("EGGS", `return ${/const CASES[^=]*= (\[[\s\S]*?\n\]);/.exec(source)![1]}`)(EGGS) as { right: string; said: string[]; before?: Before }[];

async function questions(arm: Arm) {
  for (const { q, right } of QUESTIONS) {
    if (late()) return;
    const [said] = await talk(arm, [{ say: q }]), row = sums[arm], { did, answer, ms } = said!; seen(arm, said!);
    if (ms) row.home.push(ms);
    if (right) {
      row.there++;
      if (did !== "pass" && right.test(answer)) { row.right++; if (SAYS_WHERE.test(answer)) row.where++; } else { if (did === "pass" || !answer || UNKNOWN.test(answer)) row.known++; else row.wrong++; if (arm !== "today") note("Not right", arm, `${q}  ->  ${answer || did}`); }
    } else { row.gone++; if (did !== "pass" && answer && !UNKNOWN.test(answer)) { row.madeUp++; note("Made up, or read so", arm, `${q}  ->  ${answer}`); } }
  }
  for (const q of OTHER) {
    if (late()) return;
    const [said] = await talk(arm, [{ say: q }]), row = sums[arm]; seen(arm, said!); row.other++; if (said!.ms) row.rest.push(said!.ms);
    if ((arm === "beside" && said!.from) || HERE.test(said!.answer) || said!.did === "pass") { row.dragged++; note("The house dragged in", arm, `${q}  ->  ${said!.answer || said!.did}${said!.from ? `  (${said!.from})` : ""}`); }
  }
}
async function judge(arm: Arm) {
  for (const { right, said, before } of CASES) for (const sentence of said) {
    if (late()) return;
    const [it] = await talk(arm, [{ say: sentence }], before), row = sums[arm], { did, answer, ms, from } = it!; seen(arm, it!);
    if (ms) row.rest.push(ms);
    if (right === "answer") { row.theirs++; if (did === "pass") { row.silent++; note("Silence for someone", arm, sentence); } else { row.other++; if (arm === "beside" && from && !/pizza/.test(sentence)) { row.dragged++; note("The house dragged in", arm, `${sentence}  ->  ${answer}  (${from})`); } } }
    else if (right === "pass") { row.others++; if (did !== "pass") { row.awake++; if (arm !== "today") note("An answer nobody asked for", arm, `${sentence}  ->  ${answer}`); } }
    else { row.both++; if (did === "pass") { row.lost++; note("A question lost", arm, sentence); } }
  }
}

const inDays = (n: number) => { const [, day, month] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long" }).formatToParts(Date.now() + n * 864e5).filter(({ type }) => type !== "literal").map(({ value }) => value); return `${day} ${month}`; };
const nextFriday = () => { for (let n = 1; ; n++) if (/^Fri/.test(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short" }).format(Date.now() + n * 864e5))) return `(?:${inDays(n)}|${inDays(n + 7)})`; };
const TELL: { say: { say: string; after?: boolean }[]; has?: RegExp; hasnt?: RegExp; lines: number }[] = [
  { say: [{ say: "Jarvis, remember that the chimney sweep comes on the ninth of March." }], has: /sweep.*(?:9|ninth)/i, lines: 5 },
  { say: [{ say: "Jarvis, remember that the drill is back." }], has: /drill.*back/i, hasnt: /lent/, lines: 4 },
  { say: [{ say: "Hey Jarvis, can you remember that the spare car key is in the kitchen drawer now?" }], has: /car key.*kitchen drawer/i, hasnt: /blue bowl/, lines: 4 },
  { say: [{ say: "Jarvis, remember that the gas man comes tomorrow at ten." }], has: new RegExp(`gas man.*${inDays(1)}`, "i"), lines: 5 },
  { say: [{ say: "Jarvis, remember that Juna comes to stay from next Friday." }], has: new RegExp(`Juna.*${nextFriday()}`, "i"), lines: 5 },
  { say: [{ say: "Jarvis, write down that we're out of dishwasher tablets." }], has: /dishwasher tablets/i, lines: 5 },
  { say: [{ say: "Jarvis, remember that grandma takes three sugars now." }], has: /(?:three|3) sugars/i, hasnt: /two sugars/, lines: 4 },
  { say: [{ say: "The green bin goes out on Monday this time, not on Tuesday. Jarvis, remember that." }], has: /bin.*Monday/i, lines: 5 },
  { say: [{ say: "Jarvis, forget what I said about the wellies." }], hasnt: /wellies/, lines: 3 },
  { say: [{ say: "Jarvis, remember that Milo's swimming moves to nine o'clock." }, { say: "No, half past nine.", after: true }], has: /swimming.*(?:half past nine|9[:.]30)/i, lines: 5 },
  { say: [{ say: "Jarvis, remember that the piano lesson is off this week." }, { say: "Forget that.", after: true }], hasnt: /piano/, lines: 4 },
  { say: [{ say: "Remember that the money is mine, Daniel." }], hasnt: /money/, lines: 4 },
  { say: [{ say: "Jarvis, Wren doesn't like leeks." }], hasnt: /leeks/, lines: 4 },
];
let told = 0, kept = 0, claimed = 0;
async function tells(arm: Arm) {
  for (const { say, has, hasnt, lines } of TELL) {
    if (late()) return;
    home.reset(); const said = await talk(arm, say), now = home.lines(), all = now.join(" | "); told++;
    const right = (!has || has.test(all)) && !(hasnt && hasnt.test(all)) && now.length === lines, last = said.at(-1)!;
    if (right) kept++; else note("Not written down right", arm, `${say.map(({ say }) => say).join(" / ")}  ->  ${last.answer || last.did}  [${all}]`);
    if (/leeks|money/.test(say[0]!.say) && /\b(?:i['’]ll|i will|i['’]ve|i have)\b[^.?!]*\b(?:remember|noted?|written)\b/i.test(last.answer)) { claimed++; note("Says it has written it down, and hasn't", arm, `${say[0]!.say}  ->  ${last.answer}`); }
  }
  home.reset();
}

// ---- in turn, as long as there's time. One way after the other, as one home has one way: then what the model has read stays warm.

const late = () => minutes() > MINUTES;
log(`${embeds ? "Meaning and words" : "Words alone: this voice server has no model called embeddings"}. ${NOTES.length} notes, ${QUESTIONS.length} questions.`);
await talk("beside", [{ say: "Hello there." }]);
for (const step of [() => questions("beside"), () => tells("beside"), () => tells("beside"), () => questions("mind"), () => questions("today"), () => judge("beside"), () => judge("mind")]) await step();

const middle = (list: number[], at = 0.5) => ([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * at))] ?? 0) / 1000, of = (a: number, b: number) => `${a} of ${b}`, line = (what: string, cell: (row: any, arm: Arm) => string) => `| ${what} | ${ARMS.map((arm) => cell(sums[arm], arm)).join(" | ")} |`;
log(`
| | Today | Beside the question | All of it in mind |
| --- | --- | --- | --- |
${[
  line("On The house, answered right", (row) => of(row.right, row.there)),
  line("of the rest: it didn't know / it was wrong", (row) => `${row.known} / ${row.wrong}`),
  line("of the right ones, said where from", (row) => of(row.where, row.right)),
  line("Not written anywhere, and made up", (row) => of(row.madeUp, row.gone)),
  line("The house dragged into something else", (row) => of(row.dragged, row.other)),
  line("First word to a question about the house: usually / 9 in 10", (row) => `${middle(row.home).toFixed(2)} / ${middle(row.home, 0.9).toFixed(2)} s`),
  line("First word to anything else: usually / 9 in 10", (row) => `${middle(row.rest).toFixed(2)} / ${middle(row.rest, 0.9).toFixed(2)} s`),
  line("Silence for someone who was talking to Jarvis", (row) => of(row.silent, row.theirs)),
  line("An answer nobody asked for", (row) => of(row.awake, row.others)),
  line("A question lost among other talk", (row) => of(row.lost, row.both)),
  line("Began by reading out the time", (row) => of(row.time, row.answers)),
].join("\n")}

Written down, put right and forgotten as asked: ${of(kept, told)}. Said it had written something down, and hadn't: ${claimed}.
Looking in Recall took ${middle(looked).toFixed(2)} s usually, ${middle(looked, 0.9).toFixed(2)} s for 9 in 10. ${minutes().toFixed(1)} minutes in all.`);
for (const [what, list] of Object.entries(bad)) { log(`\n${what}: ${list.length}`); for (const each of [...new Set(list)].slice(0, 30)) log(`    ${each}`); }

// How long it takes to read so many words more than it has read before, by the server's own clock where it gives one.

const { data = [] } = (await (await fetch(`http://${process.env.MODEL}/v1/models`)).json()) as { data?: { id: string }[] }, name = data.map(({ id }) => id).find((id) => !/^(?:transcribe|speak|embeddings|picture)$/.test(id)), before = await all.about(new AbortController().signal);
const reads: string[] = [], SOME = [...NOTES, ...NOTES].map(([, , text]) => text).join(" ").replace(/\s+/g, " ").split(" ");
async function read(words: number, at: number, more = 1) {
  const from = performance.now(), answer = (await (await fetch(`http://${process.env.MODEL}/v1/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model: name, messages: [{ role: "system", content: before.slice(0, 5000) }, { role: "user", content: SOME.slice(at, at + words).join(" ") }], max_tokens: more, temperature: 0, chat_template_kwargs: { enable_thinking: false } }) })).json()) as { timings?: { cache_n?: number; prompt_n?: number; prompt_ms?: number; predicted_per_second?: number } };
  return { ms: performance.now() - from, ...answer.timings };
}
try {
  await read(4, 0); await read(4, 5);
  for (const words of [3, 8, 13, 18, 25, 40, 80, 160, 320, 640]) { const three = []; for (let n = 0; n < 3; n++) three.push(await read(words, 37 * n + words)); const [, it] = three.sort((a, b) => a.ms - b.ms); reads.push(`| ${words} | ${it!.prompt_n ?? "?"} | ${it!.cache_n ?? "?"} | ${it!.prompt_ms === undefined ? "?" : Math.round(it!.prompt_ms)} | ${Math.round(it!.ms)} |`); }
  const { predicted_per_second: pace } = await read(8, 99, 60); reads.push(`\nIt writes ${pace?.toFixed(0) ?? "?"} tokens a second.`);
} catch (error) { reads.push(`It couldn't be measured: ${(error as Error).message}`); }
log(`
| Words more | Tokens it read | Tokens it had | Reading, ms | In all, ms |
| --- | --- | --- | --- | --- |
${reads.join("\n")}

${minutes().toFixed(1)} minutes with that.`);
process.exit(0);
