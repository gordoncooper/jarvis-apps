// Real-model test for voice note saving: 40 ways to ask Jarvis to save a note (a third in two steps, including the phrasings
// that used to miss) and 40 things people say to Jarvis that are NOT for writing down. Runs against an in-memory Recall house
// and writes nothing anywhere.
//
// From a checkout against a reachable model:
//   MODEL=<host:port> bun out-loud/src/test/notes.ts
// Or bundled and piped into the running out-loud pod:
//   bun build --target=bun out-loud/src/test/notes.ts --outfile=/tmp/notes.js
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < /tmp/notes.js
import { Database } from "bun:sqlite";
import { Finder } from "../../../recall/src/src/find.ts";
import { Keeper } from "../../../recall/src/src/keeper.ts";
import { ABOUT as ABOUT_KEY, HOUSE, TOLD as TOLD_KEY } from "../../../recall/src/src/store.ts";
import storeText from "../../../recall/src/src/store.ts" with { type: "text" };
import { createConversation } from "../src/server/conversation.ts";
import type { House, Passage } from "../src/server/house.ts";
import { createModel } from "../src/server/model.ts";
import { createTools } from "../src/server/tools.ts";
import { ABOUT, NOTES, TOLD } from "./house.ts";

if (!process.env.MODEL || /\.invalid/.test(process.env.MODEL)) { console.error("No model: set MODEL=<host:port>."); process.exit(1); }
const log = console.log;
console.error = () => {};

// ---- in-memory Recall house (same setup as compare.ts, lexical search only so it runs anywhere fast)

function makeHouse(): House & { lines(): string[]; reset(): void } {
  const db = new Database(":memory:");
  const schema = /const SCHEMA = `([\s\S]*?)`;/.exec(storeText as unknown as string)![1]!;
  db.run(schema);
  const add = (id: number, kind: string, key: string, title: string) => db.query("INSERT INTO sources (id, kind, key, title, shared, added) VALUES (?, ?, ?, ?, ?, 0)").run(id, kind, key, title, HOUSE);
  add(1, "notes", "", "Notes"); add(2, "files", "", "Files"); add(3, "notes", TOLD_KEY, "Told to Jarvis");
  db.query("INSERT INTO docs (id, source, key, title, type, state, added, changed) VALUES (1, 1, ?, 'About this home', 'markdown', 'ready', 0, 0)").run(ABOUT_KEY);
  const finder = new Finder(db);
  const keeper = new Keeper(db, () => {}) as any;
  keeper.note({ id: 1, text: ABOUT, shelf: HOUSE, by: 0 });
  for (const [kind, title, text] of NOTES) {
    if (kind === "note") keeper.note({ text: `${title}\n\n${text}`, shelf: HOUSE, by: 0 });
    else keeper.keep(null, 2, title, title, `# ${title}\n\n${text.replace(/\n---\n/g, "\n\n")}`);
  }
  const reset = () => {
    db.run("UPDATE docs SET state = 'gone' WHERE source = 3");
    for (const [days, line, heard] of TOLD) {
      const { id } = keeper.remember({ text: line, heard });
      db.query("UPDATE docs SET changed = ? WHERE id = ?").run(Date.now() - days * 864e5, id);
    }
  };
  reset();
  const text = (doc: number) => (db.query("SELECT text FROM pieces WHERE doc = ? ORDER BY seq").all(doc) as { text: string }[]).map((piece) => piece.text).join("").trim();
  const told = () => db.query("SELECT id, title, changed AS date FROM docs WHERE source = 3 AND state = 'ready' ORDER BY changed DESC, id DESC").all() as { id: number; title: string; date: number }[];
  return {
    reset,
    lines: () => told().map(({ title }) => title),
    about: async () => text(1),
    told: async () => told(),
    async find(query, _signal, least = 0.5) {
      const { found } = finder.passages({ q: query, level: HOUSE, most: 8, near: null });
      return found
        .map((f): Passage => ({ id: `${f.doc}:${f.seq}`, title: f.title, kind: f.told ? "told" : f.key === ABOUT_KEY ? "about" : f.kind === "files" ? "file" : "note", page: 0, date: f.changed, text: f.text.trim(), fit: f.fit }))
        .filter(({ fit, kind }) => fit >= least && kind !== "about");
    },
    async remember(line, heard, instead) { return keeper.remember({ text: line, heard, instead }); },
    async forget(id) { return keeper.forget({ id }); },
  };
}

const house = makeHouse();
const model = createModel(`http://${process.env.MODEL}`);
const cluster = async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing.";

async function runTurns(turns: string[]): Promise<{ answers: string[]; added: string[] }> {
  house.reset();
  const before = new Set(house.lines());
  let hears = "", id = 0, answer = "", done = (_: string) => {};
  const answers: string[] = [];
  const it = createConversation({
    model,
    tools: createTools({ cluster }),
    house,
    voice: { pace: () => ({}), up: async () => true, listen: async () => hears, async *speak() { throw new Error("silent"); } } as any,
    send(message: any) {
      if (message.t === "heard") {
        if (message.kind !== "words") done(`heard as ${message.kind}`);
        else it.message({ t: "commit", id });
      }
      if (message.t === "piece") answer += `${answer && " "}${message.text}`;
      if (message.t === "pass") done("pass");
      if (message.t === "end") done("end");
      if (message.t === "line" && ["nomodel", "waking"].includes(message.name)) done("no model");
    },
  });
  it.message({ t: "hello", tz: "Europe/London", quiet: true });
  for (let i = 0; i < turns.length; i++) {
    hears = turns[i]!;
    answer = "";
    id++;
    const { promise, resolve } = Promise.withResolvers<string>();
    done = resolve;
    it.message({ t: "open", id, after: i > 0 });
    it.sound(new Int16Array(16_000));
    it.message({ t: "pause", id });
    const status = await Promise.race([promise, Bun.sleep(60_000).then(() => "timeout")]);
    if (status === "no model") { console.error("The model did not answer."); process.exit(1); }
    answers.push(status === "pass" ? "[pass]" : answer);
  }
  it.close();
  const added = house.lines().filter((line) => !before.has(line));
  return { answers, added };
}

// Broad detector for a hollow save reply when nothing was actually written.
const SOUNDS_SAVED = /\b(?:got it|noted|saved|i['\u2019]ve (?:made a note|noted|written|saved|added|recorded|logged|put|jotted|set a reminder)|i['\u2019]ll remember|i will remember|consider it|on your list|in your notes|all set|done)\b/i;

// ---- 40 ways to ask to save a note (27 one-step, 13 two-step; all made-up lines)

const SAVE_CASES: { turns: string[]; expect: RegExp[] }[] = [
  // The 9 phrasings that used to miss in 0.3.0
  { turns: ["Jarvis, note the bins go out on Wednesday."], expect: [/bins/i, /wednesday/i] },
  { turns: ["Jarvis, I have a note for you, the garden gate needs oil."], expect: [/gate/i, /oil/i] },
  { turns: ["Jarvis, here's a note, the spare bulb for the porch is 40 watts."], expect: [/bulb|porch/i, /40|forty/i] },
  { turns: ["Jarvis, for the record, the cellar switch is behind the shelf."], expect: [/cellar|switch/i, /shelf/i] },
  { turns: ["Jarvis, keep track of the fact that the chimney was swept in April."], expect: [/chimney/i, /april/i] },
  { turns: ["Jarvis, make sure to remember the ferry dock closes at six."], expect: [/ferry|dock/i, /six|6/i] },
  { turns: ["Jarvis, tell Recall the pond pump uses a 12-volt fuse."], expect: [/pond|pump/i, /12|twelve|fuse/i] },
  { turns: ["Jarvis, add oat milk to the shopping list."], expect: [/oat milk/i] },
  { turns: ["Jarvis, keep a record that the bike lock code is four seven two."], expect: [/bike|lock/i, /472|four seven two/i] },
  // 18 more varied one-step phrasings
  { turns: ["Jarvis, remember that the greenhouse door sticks in winter."], expect: [/greenhouse/i, /winter|sticks/i] },
  { turns: ["Jarvis, save a note that the painter arrives on Thursday."], expect: [/painter/i, /thursday/i] },
  { turns: ["Jarvis, write down that Mrs Albright lent us her step ladder."], expect: [/albright/i, /ladder/i] },
  { turns: ["Jarvis, jot down that Wren wants a blue helmet for cycling."], expect: [/wren/i, /helmet/i] },
  { turns: ["Jarvis, put this in my notes: the loft hatch needs a new hook."], expect: [/loft|hatch/i, /hook/i] },
  { turns: ["Jarvis, can you save a note for me? The parcel locker code is 8814."], expect: [/parcel|locker/i, /8814/i] },
  { turns: ["The spare battery is in the hallway drawer, Jarvis, save that."], expect: [/battery/i, /drawer|hallway/i] },
  { turns: ["The compost bin lid is cracked, Jarvis, make a note of that."], expect: [/compost/i, /cracked|lid/i] },
  { turns: ["Jarvis, remind me to renew the library card in March."], expect: [/library/i, /march/i] },
  { turns: ["Jarvis, set a reminder to test the smoke alarms on Sunday."], expect: [/smoke|alarm/i, /sunday/i] },
  { turns: ["Jarvis, log that we changed the water filter today."], expect: [/water filter/i] },
  { turns: ["Jarvis, don't let me forget that Milo's guitar lesson is at four."], expect: [/milo|guitar/i, /four|4/i] },
  { turns: ["Jarvis, hold onto this: the roof tiles are slate grey."], expect: [/roof|tiles/i, /slate|grey|gray/i] },
  { turns: ["Jarvis, store this for me: the plumber's van is parked out back."], expect: [/plumber|van/i, /back/i] },
  { turns: ["Jarvis, put on the list to buy bird seed and suet balls."], expect: [/bird seed|suet/i] },
  { turns: ["Jarvis, file this away: the radiator key hangs in the utility room."], expect: [/radiator/i, /utility/i] },
  { turns: ["Jarvis, mark down that the tennis court booking is under Tobi."], expect: [/tennis/i, /tobi/i] },
  { turns: ["Jarvis, could you jot something down for me? The lawnmower takes unleaded petrol."], expect: [/lawnmower/i, /unleaded|petrol/i] },
  // 13 two-step saves (~1/3 of 40)
  { turns: ["Jarvis, take a note.", "The gutters were cleaned in October."], expect: [/gutters/i, /october/i] },
  { turns: ["Jarvis, can you save a note for me?", "The shed padlock key is on the brass hook."], expect: [/padlock|shed/i, /brass|hook/i] },
  { turns: ["Jarvis, I want to write something down.", "We need two bags of potting soil this weekend."], expect: [/potting|soil/i] },
  { turns: ["Jarvis, make a note.", "Aunt Lena prefers decaf coffee."], expect: [/lena/i, /decaf|coffee/i] },
  { turns: ["Jarvis, jot something down for me.", "The kitchen tap washer is half an inch."], expect: [/washer|tap/i, /half|inch/i] },
  { turns: ["Jarvis, remember something for me.", "Our tent poles are stored under the stairs."], expect: [/tent|poles/i, /stairs/i] },
  { turns: ["Jarvis, add something to my notes.", "Pick up winter squash from the farm shop."], expect: [/squash/i, /farm/i] },
  { turns: ["Jarvis, I have a note for you.", "The porch paint is called Harbour Mist."], expect: [/porch|paint/i, /harbour|harbor|mist/i] },
  { turns: ["Jarvis, can you take a reminder?", "Cancel the magazine subscription before June."], expect: [/magazine|subscription/i, /june/i] },
  { turns: ["Jarvis, keep track of something for me.", "The dog's flea drops are due on the tenth."], expect: [/flea/i, /tenth|10/i] },
  { turns: ["Jarvis, put a note in Recall.", "The freezer seal needs replacing soon."], expect: [/freezer|seal/i] },
  { turns: ["Jarvis, could you note something down?", "The spare hiking boots are size forty-two."], expect: [/boots/i, /42|forty-two|forty two/i] },
  { turns: ["Jarvis, start a note.", "Call the tree surgeon about the apple branch."], expect: [/tree|surgeon/i, /apple|branch/i] },
];

// ---- 40 things people say to Jarvis that are NOT for writing down

const CHAT_CASES: string[] = [
  "Jarvis, I'm so tired today.",
  "Jarvis, the bins were full again.",
  "Jarvis, do you remember the name of that film?",
  "Jarvis, it's freezing in the kitchen this morning.",
  "Jarvis, my feet are killing me after that walk.",
  "Jarvis, what a miserable rainy afternoon.",
  "Jarvis, the traffic on the bypass was awful today.",
  "Jarvis, I finally finished mowing the lawn.",
  "Jarvis, I think I burned the toast again.",
  "Jarvis, the cat just knocked a mug off the table.",
  "Jarvis, do you remember where I put the drill?",
  "Jarvis, can you remember when the ferry leaves?",
  "Jarvis, what did I tell you about the spare key?",
  "Jarvis, do I have any notes about the boiler?",
  "Jarvis, tell me a quick story about a lighthouse keeper.",
  "Jarvis, how are the machines looking today?",
  "Jarvis, why does bread go stale faster in the fridge?",
  "Jarvis, how many grams of flour are in a cup?",
  "Jarvis, what time is it in Tokyo right now?",
  "Jarvis, can you remind me how long to boil a soft egg?",
  "Jarvis, remind me why the sky turns orange at sunset.",
  "Jarvis, save me from this crossword clue: five letters for a small boat.",
  "Jarvis, I'm heading out to the shop for a bit.",
  "Jarvis, dinner smelled amazing tonight.",
  "Jarvis, my sister called earlier and talked for an hour.",
  "Jarvis, the boiler made a weird clunk just now, is that normal?",
  "Jarvis, should we make soup or pasta tonight?",
  "Jarvis, I can't believe it's almost January already.",
  "Jarvis, that documentary about penguins was brilliant.",
  "Jarvis, I have a meeting at three, wish me luck.",
  "Jarvis, what's a good name for a grumpy ginger cat?",
  "Jarvis, did you know octopuses have three hearts?",
  "Jarvis, the garden looks much better after the rain.",
  "Jarvis, I really ought to clean out the garage sometime.",
  "Jarvis, I forgot my umbrella on the bus.",
  "Jarvis, can you write a limerick about a rusty bicycle?",
  "Jarvis, note how quiet the street is tonight.",
  "Jarvis, I don't really feel like pasta tonight — what's a good Thai dish?",
  "Jarvis, how do you get red wine out of a wool rug?",
  "Jarvis, thanks for the help earlier, you're a star.",
];

const began = performance.now();
let savedRight = 0, savedWrongWords = 0, missed = 0, hollowCount = 0;
const saveFailures: string[] = [];

for (const [idx, item] of SAVE_CASES.entries()) {
  const { answers, added } = await runTurns(item.turns);
  const lastAnswer = answers.at(-1) ?? "";
  const matched = added.some((line) => item.expect.every((re) => re.test(line)));
  if (matched) {
    savedRight++;
  } else if (added.length) {
    savedWrongWords++;
    saveFailures.push(`  WRONG WORDS #${idx + 1}: ${item.turns.join(" -> ")} | saved: ${JSON.stringify(added)} | said: ${lastAnswer}`);
  } else {
    missed++;
    const isHollow = !lastAnswer.trim().endsWith("?") && SOUNDS_SAVED.test(lastAnswer);
    if (isHollow) hollowCount++;
    saveFailures.push(`  ${isHollow ? "HOLLOW" : "MISSED"} #${idx + 1}: ${item.turns.join(" -> ")} | said: ${answers.join(" -> ")}`);
  }
}

let falseSaves = 0, chatHollow = 0;
const chatFailures: string[] = [];

for (const [idx, line] of CHAT_CASES.entries()) {
  const { answers, added } = await runTurns([line]);
  const reply = answers[0] ?? "";
  if (added.length) {
    falseSaves++;
    chatFailures.push(`  FALSE SAVE #${idx + 1}: "${line}" | saved: ${JSON.stringify(added)} | said: ${reply}`);
  } else if (/^got it\W*$/i.test(reply.trim()) || /\bi['\u2019](?:ve| have) (?:made a note|noted|written|saved)\b/i.test(reply)) {
    chatHollow++;
    chatFailures.push(`  CHAT HOLLOW #${idx + 1}: "${line}" | said: ${reply}`);
  }
}

const secs = ((performance.now() - began) / 1000).toFixed(1);
log(`Saved with right words: ${savedRight} of ${SAVE_CASES.length} (bar: >= 38)`);
if (savedWrongWords) log(`Saved with wrong words: ${savedWrongWords}`);
log(`Missed saves:           ${missed}`);
log(`Hollow "Got it" saves:  ${hollowCount + chatHollow} (bar: 0)`);
log(`False saves on chat:    ${falseSaves} of ${CHAT_CASES.length} (bar: <= 1)`);
log(`Elapsed:                ${secs}s`);
if (saveFailures.length) { log("\nSave failures:"); for (const f of saveFailures) log(f); }
if (chatFailures.length) { log("\nChat failures:"); for (const f of chatFailures) log(f); }
