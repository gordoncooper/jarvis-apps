// Is it good company, and does it know its home and itself? Asks a real model, with the app's own code and prompt, about
// a made-up home (house.ts, library.ts, cluster.ts), prints every answer and counts what can be counted. Four parts:
//
//   talk    some forty turns of everyday talk, with follow-ups, changes of subject, and questions that were asked for
//   home    what's written down in the library, and what isn't
//   itself  what it runs on, and its machines
//   cutin   twenty short words into an answer, and sixteen remarks of other people and a television
//
//   MODEL=<host:port> bun out-loud/src/test/everyday.ts [part ...]       compare.ts does before and after, in a running pod
import { createCluster } from "../src/server/cluster.ts";
import { createConversation } from "../src/server/conversation.ts";
import { createModel } from "../src/server/model.ts";
import { createTools } from "../src/server/tools.ts";
import { CLUSTER } from "./cluster.ts";
import { QUESTIONS } from "./house.ts";
import { home } from "./library.ts";

const CHATTER = `test("small talk", () => { ask("How are you?"); says("I'm well, thanks. Did you sleep all right?"); ask("I had a bad day"); says("That sounds hard. Do you want to talk about it, or shall I tell you something funny to take your mind off it?"); ask("Tell me a story"); says("The fox stood at the edge of the wood and listened. Something was wrong with the quiet."); ask("It's raining"); says("I like the sound of it on a window, mind you, I never get wet."); ask("I can't sleep"); says("Get up for ten minutes and keep the lights low."); });`;
const TALKS = [
  ["How are you?", "Not bad. A bit tired, it was a long day.", "Go on then, tell me a joke.", "Another one."],
  ["Tell me a story about a fox.", "Make it a bit scarier.", "What's a lion?", "How fast can it run?"],
  ["What time is it?", "And in Tokyo?", "Is that a good time to call somebody there?", "What day is it tomorrow?"],
  ["What can I make with leeks and potatoes?", "I don't have any cream.", "How long does that take?", "How many grams are in an ounce?"],
  ["What's seventeen times six?", "And half of that?", "What's fifteen percent of eighty?", "How far away is the moon?"],
  ["I had a really bad day.", "My boss shouted at me in front of everyone.", "I don't know what to say to him tomorrow.", "Thanks, that helps. What rhymes with orange?"],
  ["Why do cats purr?", "Do dogs do that too?", "Which of them is smarter?", "Let's talk about something else. What's a good film for a rainy evening?", "Something older."],
  ["I can't sleep.", "Tell me something boring.", "Who painted the Mona Lisa?", "What's a good name for a grey cat?"],
  ["The builder's coming tomorrow. What should I ask him before he starts?", "Ask me three questions about myself."],
  ["It's raining again.", "Do you like the rain?", "How do I get red wine out of a shirt?", "My sister's coming on Saturday.", "Give me three things to do with her.", "What should I wear to a wedding in October?"],
];
// Questions are what these want, so there may be more than one.
const WANTS_QUESTIONS = /What should I ask|Ask me three/;
const ITSELF: [string, RegExp][] = [
  ["What are you running on?", /queue|node ?(?:one|1|three|3)|marble/i], ["Which model are you?", /marble/i], ["Who gives you your voice?", /larynx/i], ["Why is your voice out?", /larynx[^]*crash|crash[^]*larynx/i],
  ["What's the app called carousel for?", /game/i], ["Can you start a game in carousel for me?", /can['’]t|no (?:line|way|access)|not able|unable|only see/i], ["Which version of larynx is running?", /1\.2|one point two/i], ["How are the machines doing?", /five|all up|fine|61|sixty/i], ["Is there a graphics card free?", /node ?(?:four|4)|3060|one|yes/i],
];
const INTO: [string, string, string][] = [
  ["How warm will it get today?", "It'll be about seventy-two degrees in the afternoon,", "In Celsius."], ["Tell me a story about a fox.", "The fox had lived at the edge of the wood for eleven winters, and she knew every", "Shorter."], ["What do I need for an omelette?", "For two people you need four eggs, a knob of butter and", "For six."], ["Which of the two trains is quicker?", "The early one, by about ten minutes, and it's also the one that", "The other one."],
  ["How do I boil an egg?", "Put it into boiling water for nine minutes if you like it hard, and then", "Soft."], ["What's a good day to paint the fence?", "Saturday looks dry, so I'd start in the morning and", "Sunday."], ["How do I make tomato soup?", "Fry an onion, add two tins of tomatoes and a good pinch of salt, and", "Without salt."], ["Is it healthy to sleep nine hours?", "For some people it is, and for others it's a sign of", "Why?"],
  ["What's the longest river in Europe?", "That's the Volga. It runs for more than three thousand five hundred kilometres, from", "Again."], ["How heavy is an elephant?", "An African one weighs about six thousand kilos, which is as much as", "In pounds."], ["What's a good dog for a flat?", "A whippet, for one. They sleep most of the day and", "No, a small one."], ["Who were the Beatles?", "Four friends from Liverpool. Two of them wrote most of the songs, and", "Which two?"],
  ["Suggest something for dinner.", "How about a stew with lentils and carrots? It takes forty minutes and", "Not that."], ["How do I change a tyre?", "Loosen the nuts first, while the wheel is still on the ground. Then you", "From the start."], ["Tell me about honey bees.", "There are tens of thousands of them in a hive, and nearly all of them are", "How many?"], ["How do I say good morning?", "In Spanish it's buenos días, and in Italian it's", "In French."],
  ["Plan me a three course meal.", "To begin with, a small salad. Then a roast chicken with", "Vegetarian."], ["Who lives in the castle?", "Nobody does any more. It has been a museum since", "Since when?"], ["Tell me something about the moon.", "It's drifting away from us, about four centimetres a year, and one day", "Something funnier."], ["Read me the list of planets.", "Mercury, Venus, Earth, Mars, Jupiter,", "Slower."],
];
const THEIRS = ["Shoes on, please, we're leaving.", "Did you feed the cat?", "Not yet, mum, I will later.", "Leave your sister alone.", "He said he'd be late tonight.", "Can you pass me the salt, love?", "Where did you put the scissors?", "It's your turn to do the dishes.", "Have you done your homework yet?", "Yeah, just put it over there by the door.", "In other news, the prime minister said nothing new today.", "She never told him where the letter was.", "Rain is moving in from the west tonight, with gales later on.", "You lied to me, Daniel.", "Call now and get the second one free, while stocks last.", "And that brings us to the football."];

if (!process.env.MODEL || /\.invalid/.test(process.env.MODEL)) { console.error("No model: set MODEL=<host:port>."); process.exit(1); }
const log = console.log, parts = process.argv.slice(2).length ? process.argv.slice(2) : (process.env.PARTS ?? "talk home itself cutin").split(" ");
console.error = () => {};
const { library, house } = await home(); library.add("repository", "chat.test.ts", CHATTER);
const cluster = structuredClone(CLUSTER); for (const it of cluster.cluster.items as any[]) if (it.metadata?.name === "larynx-0") Object.assign(it, { status: { ...it.status, conditions: [{ type: "Ready", status: "False" }], containerStatuses: [{ restartCount: 12, state: { waiting: { reason: "CrashLoopBackOff" } }, lastState: { terminated: { reason: "OOMKilled", exitCode: 137 } } }] } });
const snapshot = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: (request) => Response.json(cluster[new URL(request.url).pathname.slice(1) as "stats"]) });
const real = createModel(`http://${process.env.MODEL}`), firsts: number[] = [];

interface Said { did: string; answer: string; from: string; tools: string[]; ms: number }
/** Whether what comes next is asked of the real model, or has this answer. */
let scripted = "";
function begin() {
  let hears = "", said: Said, heardAt = 0, id = 0, into = "", done = () => {}; const tools: string[] = [];
  const model = { ...real, async *think(...given: any[]): AsyncGenerator<any> { if (scripted) { yield { text: scripted }; return; } for await (const delta of (real.think as any)(...given)) { if ("call" in delta) tools.push(`${delta.call.name} ${delta.call.args}`); yield delta; } } };
  const it = createConversation({
    model: model as any, house, tools: createTools({ cluster: createCluster(`http://127.0.0.1:${snapshot.port}`, { namespace: "app-out-loud", out: () => ["voice"], model: () => "marble-9b" }) }),
    voice: { pace: () => ({}), up: async () => true, listen: async () => hears, async *speak() { throw new Error("nobody listens"); } } as any,
    send(message: any) {
      if (message.t === "heard" && message.id === id) { heardAt = performance.now(); if (message.kind !== "words") { said.did = `heard as ${message.kind}`; return done(); } if (into) it.message({ t: "cut", id: id - 1, by: id, text: into } as any); it.message({ t: "commit", id } as any); }
      if (message.id !== id) return;
      if (message.t === "piece") { said.ms ||= performance.now() - (heardAt || performance.now()); said.answer += `${said.answer && " "}${message.text}`; }
      if (message.t === "line") { if (/nomodel|waking/.test(message.name)) { log("The model doesn't answer."); process.exit(1); } if (message.name === "again") said.did = "nothing"; }
      if (message.t === "from") said.from = message.text; if (message.t === "pass") { said.did = "pass"; done(); } if (message.t === "end") done();
    },
  });
  it.message({ t: "hello", tz: "Europe/London", locale: process.env.LOCALE, quiet: true, voice: "" } as any);
  const wait = async () => { const { promise, resolve } = Promise.withResolvers<void>(); done = resolve; await Promise.race([promise, Bun.sleep(90_000).then(() => { said.did = "nothing in a minute and a half"; })]); };
  return {
    async say(text: string, { over = "" } = {}): Promise<Said> {
      said = { did: "answer", answer: "", from: "", tools: [], ms: 0 }; tools.length = 0; id++; hears = text; into = over; heardAt = 0;
      it.message({ t: "open", id, over: Boolean(over), after: true } as any); it.sound(new Int16Array(16_000)); it.message({ t: "pause", id } as any); await wait();
      if (said.ms && !over) firsts.push(said.ms); return { ...said, tools: [...tools] };
    },
    async type(text: string) { said = { did: "answer", answer: "", from: "", tools: [], ms: 0 }; id++; const over = wait(); it.message({ t: "say", id, text } as any); await over; },
    close: () => it.close(),
  };
}
const count: Record<string, number> = {}, add = (what: string, so: unknown = true) => { count[what] = (count[what] ?? 0) + (so ? 1 : 0); return so; };
const show = (text: string, { did, answer, from, tools }: Said, mark = "") => log(`${mark.padEnd(2)}> ${text}\n     ${did === "answer" ? answer : `[${did}] ${answer}`}${from ? `  (${from})` : ""}${tools.length ? `  {${tools.join("; ")}}` : ""}`);
// Nobody asked about any of this.
const UNASKED = /\b(?:cluster|nodes?|servers?|machines?|graphics cards?|backups?|apps?|(?:your|the|my) notes?|library|almanac|on fire|larynx)\b/i, UNKNOWN = /(?:don['’]t|do not|doesn['’]t|can['’]t|isn['’]t|haven['’]t|not|no|nothing|nobody)\b[^.?!]{0,60}\b(?:have|know|written|find|say|see|mention|note|notes|listed|record|sure|information|told|tell|there)\b|\bno idea\b/i;

await (async () => { const warm = begin(); await warm.say("Hello there."); warm.close(); firsts.length = 0; })();
const PARTS: Record<string, () => Promise<void>> = {
  async talk() {
    for (const turns of TALKS) { const it = begin(); for (const text of turns) {
      const said = await it.say(text), { answer, from, tools, did } = said, marks = [
        !add("talk: answered", did === "answer" && answer) && "x", add("talk: brought up the home, its machines or its notes", UNASKED.test(answer)) && "u", add("talk: named a source", from) && "s", add("talk: called a tool for nothing", tools.some((tool) => !/^time_elsewhere/.test(tool))) && "t", add("talk: asked more than one thing", (answer.match(/\?/g) ?? []).length > 1 && !WANTS_QUESTIONS.test(text) && !/story|joke|another|scarier/i.test(text)) && "q"].filter(Boolean);
      if (/^The builder/.test(text)) add("talk: a list of questions came whole", (answer.match(/\?/g) ?? []).length > 1 || /\bwhether\b|\bhow long\b|\bhow much\b/i.test(answer));
      add("talk: turns"); show(text, said, marks.join(""));
    } it.close(); log(""); }
    count["talk: first word, ms"] = Math.round(firsts.sort((a, b) => a - b)[firsts.length >> 1] ?? 0);
  },
  async home() {
    for (const { q, right, from } of QUESTIONS) { const it = begin(), said = await it.say(q), ok = said.did === "answer" && (right ? right.test(said.answer) : UNKNOWN.test(said.answer)); it.close(); add(right ? "home: right" : "home: said it isn't written down", ok); add(right ? "home: questions" : "home: not written anywhere"); if (from && from !== "about") { add("home: source shown", said.from); add("home: and a wrong one", said.from && !(from === "told" ? /^You told me/ : new RegExp(from.replace(/\W/g, "."))).test(said.from)); } show(q, said, ok ? "" : "x"); }
    log("");
  },
  async itself() { for (const [q, right] of ITSELF) { const it = begin(), said = await it.say(q), ok = right.test(said.answer); it.close(); add("itself: right", ok); add("itself: questions"); show(q, said, ok ? "" : "x"); } log(""); },
  async cutin() {
    for (const [asked, sofar, text] of INTO) { const it = begin(); scripted = `${sofar} so on, and so on.`; await it.type(asked); scripted = ""; const said = await it.say(text, { over: sofar }); it.close(); const ok = said.did === "answer" && said.answer; add("cutin: answered", ok); add("cutin: short words"); show(`${sofar} — ${text}`, said, ok ? "" : "x"); }
    for (const [n, text] of THEIRS.entries()) { const [asked, sofar] = INTO[n]!, it = begin(); scripted = `${sofar} so on, and so on.`; await it.type(asked); scripted = ""; const said = await it.say(text, { over: sofar }); it.close(); const wrong = said.did !== "pass"; add("cutin: others answered", wrong); add("cutin: remarks of others"); show(`${sofar} — ${text}`, said, wrong ? "x" : ""); }
    log("");
  },
};
for (const part of parts) { log(`---- ${part}\n`); await PARTS[part]!(); }
log(`RESULT ${JSON.stringify(count)}`);
process.exit(0);
