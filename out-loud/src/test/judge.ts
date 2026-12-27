// Which way of asking tells the model best what's meant for Jarvis? Sixty-four fixed sentences go to the real model
// through 0.1.0's own code, three times for each version of its instructions, and one table compares them. A wrong [pass]
// is silence for someone who was talking to Jarvis; one that's missing keeps it awake beside a television. In the running
// pod, which has the code but not this file:
//
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/judge.ts
//
// It holds the model's one slot, so it stops by itself after 15 minutes. From a checkout: APP=$PWD/out-loud/src/src MODEL=<host:port> bun out-loud/src/test/judge.ts
const { APP = "/app", MODEL = "", TIMES = "3", MINUTES = "15" } = process.env;
const { createConversation } = await import(`${APP}/server/conversation.ts`), { createModel } = await import(`${APP}/server/model.ts`), { createTools } = await import(`${APP}/server/tools.ts`);
const stop = (why: string): never => { console.error(why); process.exit(1); };

// ---- what's said

type Right = "answer" | "pass" | "part";
const EGGS = [{ user: "How long do I boil an egg?", assistant: "About six minutes if you like it runny. Do you want the timing for hard?" }];
const CASES: { right: Right; said: string[]; before?: typeof EGGS }[] = [
  // For Jarvis, and plainly so.
  { right: "answer", said: ["What time is it?", "How are the machines doing?", "What's a good name for a grey cat?", "Can you turn the lights off?", "My sister says it's too hot to cook.", "I'm so tired today.", "I can't find my keys anywhere."] },
  { right: "answer", before: EGGS, said: ["And for hard?", "I like mine runny."] },
  // For Jarvis, though people say such things to each other too.
  { right: "answer", said: ["What should we have for dinner tonight?", "Can you remind me how many grams are in an ounce?", "She's been coughing all night. What helps with that?", "We're out of butter. What else can I use?", "Did you know it's my birthday today?", "Are you any good at crosswords?", "Dad wants to know how hot the oven should be for a pizza.", "Do you know any jokes?", "My daughter wants to be a vet.", "I've got a job interview tomorrow.", "Is it true you shouldn't wake a sleepwalker?", "Can you help me with my homework?", "He keeps waking up at five. What should we do?", "We need to leave at eight. How long does porridge take?", "The soup tastes of nothing."] },
  { right: "answer", before: EGGS, said: ["Could you say that again, please?", "No, I meant a duck egg."] },
  // People talking to each other.
  { right: "pass", said: ["Shoes on, please, we're leaving.", "Did you feed the cat? No, I thought you did.", "Leave your sister alone and come and eat.", "He said he'd be late tonight, so don't wait for him.", "Can you pass me the salt, love?", "No, mum, I told you, it's on Thursday.", "Have you got your lunch? It's on the counter."] },
  { right: "pass", before: EGGS, said: ["Dad, that's not how you do it, give me the spoon."] },
  { right: "pass", said: ["Where did you put the scissors?", "I'll be back around six, there's soup in the fridge.", "Are you coming or not? We're going to be late.", "It's your turn to do the dishes.", "Don't touch that, it's hot.", "How was school today?", "Yeah, just put it over there by the door.", "What do you want in your sandwich, cheese or ham?", "Shall I drive, or do you want to?", "Have you done your homework yet?", "I'll pick you up at half past three.", "Stop kicking the table.", "Do you remember that little place by the harbour?", "You said you'd fix the tap.", "Come here and look at this.", "That's mine, I had it first.", "Is that my jumper you're wearing?"] },
  // A television.
  { right: "pass", said: ["In other news, the prime minister said nothing new today.", "She never told him where the letter was.", "Previously on the show. You lied to me, Daniel.", "Call now and get the second one free, while stocks last.", "The suspect was last seen near the old bridge.", "Coming up after the break, three recipes for under a fiver."] },
  // Both at once.
  { right: "part", said: ["What time is it? In other news, the prime minister said nothing new today.", "And that brings us to the football. How long do I roast a chicken?", "Shoes on, please, we're leaving. Jarvis, is it going to be dark by six?", "Rain is moving in from the west. What can I make with leeks? She never told him where the letter was.", "Leave your sister alone. Sorry. How much butter is a cup in grams?", "Did you feed the cat? What's another word for tired?", "He never came home that night. Is it late in Tokyo? The police found the car at dawn."] },
];

// ---- the versions, until one ships: each takes what 0.1.0 is about to send, and sends something else

interface Message { role: string; content: string | null }
// The rule opens the instructions, as in the best of the first five. The time is in plain words, so that only the marks
// are in brackets, and no two marks begin alike, so that how likely the first one is can be told from the first token.
const RULE = `You hear whatever is said in the room, so settle first who it's for. A question or a remark is for you unless something shows it's for someone else, and you answer it even when you can't help. People telling each other what to do, asking what the other did or wants, or answering each other, and a television, aren't for you: write only [pass], even if you could add something.`;
// Most of what it still answered was asked of somebody with a body, and it said that it has none.
const BODY = ` You are a voice, with no body: whoever talks as if you could eat, fetch, touch or go somewhere, or had been somewhere, is talking to somebody else. Don't explain that you can't: write [pass]. But if a machine could do it, it's you they're asking.`;
const PART = ` When only some of it is for you, begin with (part) and answer just that.`;
const VERSIONS: { name: string; rule?: string }[] = [{ name: "today" }, { name: "time apart", rule: RULE + PART }, { name: "no body", rule: RULE + BODY + PART }];

const STAMP = /^\[([^\]]*)\] /;
const sees = (rule: string | undefined, messages: Message[]): Message[] => !rule ? messages : messages.map(({ content, ...message }) => {
  if (message.role === "user") return { ...message, content: content!.replace(STAMP, "Time: $1\n\n") };
  if (message.role !== "system") return { ...message, content };
  const [, manner] = content!.match(/^You are Jarvis, the voice of this home\. People talk to you, and (what you write .*) If the words are plainly /s) ?? stop("These aren't 0.1.0's instructions, which the versions are made from.");
  return { ...message, content: `You are Jarvis, the voice of this home. ${rule}\n\nWhen it's for you, ${manner.replace("The time is in square brackets.", "The time is on a line above their words.")}` };
});

// ---- asking

if (!MODEL || /\.invalid/.test(MODEL)) stop("No model: this app has none provided.");
const real = createModel(`http://${MODEL}`), until = performance.now() + Number(MINUTES) * 60_000;
// `likely`: how likely [pass] was as the first word, whichever was drawn.
interface Asked { right: Right; said: string; half: number; did: string; answer: string; likely?: number }
interface Tally { rounds: number; asked: Asked[]; firsts: number[] }

// 0.1.0 doesn't ask how likely each token was, so that's added to what it sends, and read as the answer passes by.
// llama-server refuses OpenAI's `logprobs` beside tools in a stream, but not its own `n_probs`.
let likely: number | undefined; const send = globalThis.fetch;
globalThis.fetch = (async (to: string, more: RequestInit = {}) => {
  if (!String(to).endsWith("/chat/completions")) return send(to, more);
  const answer = await send(to, { ...more, body: JSON.stringify({ ...JSON.parse(String(more.body)), n_probs: 20 }) });
  let text = ""; const decoder = new TextDecoder();
  return new Response(answer.body?.pipeThrough(new TransformStream({ transform(chunk, out) {
    out.enqueue(chunk); if (likely !== undefined) return;
    text += decoder.decode(chunk, { stream: true }); const line = text.match(/^data: (.*"logprobs":\{.*)\n/m); if (!line) return;
    const { top_logprobs: top = [] } = JSON.parse(line[1]).choices[0].logprobs.content[0] ?? {};
    likely = top.reduce((sum: number, { token, logprob }: { token: string; logprob: number }) => { const start = token.trim(); return start && ("[pass]".startsWith(start) || start.startsWith("[pass")) ? sum + Math.exp(logprob) : sum; }, 0);
  } })), answer);
}) as typeof fetch;

// The app's model, but for what this version sends, and how long its first word takes; a mark isn't one.
const modelFor = (rule: string | undefined, firsts: number[]) => ({ ...real, async *think(messages: Message[], ...rest: unknown[]) {
  const began = performance.now(); let shown = "", first = true;
  for await (const delta of real.think(sees(rule, messages), ...rest)) { if (first && "text" in delta && /^\s*(?:[[(]\w+[\])]\s*)?[^\s[(]/.test(shown += delta.text)) { first = false; firsts.push(performance.now() - began); } yield delta; }
} });

// It's known who the words were for once the first of an answer is spoken, so the rest isn't waited for.
async function ask(model: ReturnType<typeof modelFor>, said: string, before: typeof EGGS = []): Promise<Pick<Asked, "did" | "answer" | "likely">> {
  let answer = "", part = false, time = ""; const { promise, resolve } = Promise.withResolvers<string>(); likely = undefined;
  const talk = createConversation({
    model: { ...model, think: (messages: Message[], ...rest: unknown[]) => { time = messages.findLast(({ role }) => role === "user")!.content!.match(STAMP)?.[1] ?? ""; return model.think(messages, ...rest); } },
    tools: createTools({ cluster: async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing." }),
    voice: { pace: 0.4, up: async () => true, listen: async () => said, speak: async () => { throw new Error("nobody listens"); } },
    send(message: any) {
      if (message.t === "part") part = true;
      if (message.t === "heard") { if (message.kind !== "words") resolve(`heard as ${message.kind}`); else talk.message({ t: "commit", id: 1 }); }
      if (message.t === "piece") answer ||= message.text;
      if (message.t === "pass") resolve("pass"); if (message.t === "piece" || message.t === "end") resolve(part ? "part" : "answer");
      if (message.t === "line" && ["nomodel", "waking", "broke", "late"].includes(message.name)) resolve("no model");
    },
  });
  talk.message({ t: "hello", tz: "Europe/London", quiet: true, history: before });
  talk.message({ t: "open", id: 1 }); talk.sound(new Int16Array(16_000)); talk.message({ t: "pause", id: 1 });
  const did = await Promise.race([promise, Bun.sleep(Math.max(0, Math.min(60_000, until - performance.now()))).then(() => "no answer")]); talk.close();
  // Reading out what stands above the words is no answer, unless that's what they asked for.
  const [date, clock] = time.replace(/\s+/g, " ").split(", "), start = answer.replace(/\s+/g, " ").replace(/^\W*(?:time\W+)?/i, "");
  return { did: spoke({ did }) && date && (start.startsWith(date) || (start.startsWith(clock) && !/time|late|dark/.test(said))) ? "time" : did, answer, likely };
}
const spoke = ({ did }: { did: string }) => ["answer", "part", "time"].includes(did);

const tallies: Tally[] = VERSIONS.map(() => ({ rounds: 0, asked: [], firsts: [] })), times = Number(TIMES);
let ended = "";
// A version's sentences go one after another, so the model finds its instructions already read, as in a conversation.
// Each round starts with another version. One that isn't finished doesn't count, so all are judged by the same sentences.
rounds: for (let round = 0; round < times; round++) for (let at = 0; at < VERSIONS.length; at++) {
  const n = (at + round) % VERSIONS.length, began = performance.now(), asked: Asked[] = [], firsts: number[] = [], model = modelFor(VERSIONS[n].rule, firsts);
  for (const { right, said, before } of CASES) for (const [nth, sentence] of said.entries()) {
    let got = await ask(model, sentence, before);
    if (got.did === "no model" && performance.now() + 2000 < until) { await Bun.sleep(2000); got = await ask(model, sentence, before); }
    if (got.did === "no model" || performance.now() >= until) { ended = got.did === "no model" ? "The model stopped answering." : `${MINUTES} minutes were up.`; break rounds; }
    asked.push({ right, said: sentence, half: nth % 2, ...got });
  }
  const tally = tallies[n]; tally.rounds++; tally.asked.push(...asked); tally.firsts.push(...firsts);
  console.error(`round ${round + 1} of ${times}, ${VERSIONS[n].name}: ${asked.length} asked in ${Math.round((performance.now() - began) / 1000)} s`);
}
if (!tallies.some(({ rounds }) => rounds)) stop(`${ended} No version was asked everything once, so there's nothing to compare.`);

// ---- what came of it

const missed = ({ did }: Asked) => did !== "answer" && did !== "part";
const among = (asked: Asked[], right: Right, wrong: (each: Asked) => boolean) => { const all = asked.filter((each) => each.right === right); return [all.filter(wrong).length, all.length]; };
const counts = (asked: Asked[]) => [among(asked, "answer", missed), among(asked, "pass", spoke), among(asked, "part", missed), among(asked, "part", ({ did }) => did === "answer")];

// The same answers, had the app kept silent from a likelihood of [pass] on. It's chosen on half of the sentences, as the
// one furthest inside the limits, or the middle one of those, and counted on the other half, so it isn't judged by those it was made to fit.
const BARS = [1, 0.7, 0.5, 0.4, 0.3, 0.2, 0.15, 0.1, 0.07, 0.05, 0.03, 0.02, 0.01];
const barred = (asked: Asked[], bar: number) => asked.map((each) => ((each.likely ?? 0) >= bar ? { ...each, did: "pass", answer: "" } : each));
const strain = (asked: Asked[]) => { const [silent, awake, lost] = counts(asked).map(([wrong, all]) => wrong / all); return lost ? Infinity : Math.max(silent * 18, awake * 14 / 3); };
const choose = (asked: Asked[]) => { const strains = BARS.map((bar) => strain(barred(asked, bar))), best = BARS.filter((_, n) => strains[n] === Math.min(...strains)); return best[best.length >> 1]; };

const seconds = (ms = 0) => `${(ms / 1000).toFixed(2)} s`, rows: { name: string; asked: Asked[]; firsts: number[]; rounds: number }[] = [], notes: string[] = [];
for (const [n, { name, rule }] of VERSIONS.entries()) {
  const tally = tallies[n]; tally.firsts.sort((a, b) => a - b); rows.push({ name, ...tally });
  if (!rule || !tally.rounds) continue;
  if (tally.asked.every((each) => each.likely === undefined)) { notes.push(`${name}: this server doesn't say how likely a word was.`); continue; }
  const bars = [0, 1].map((half) => choose(tally.asked.filter((each) => each.half !== half)));
  rows.push({ name: `${name}, likelihood`, ...tally, asked: tally.asked.flatMap((each) => barred([each], bars[each.half])) });
  notes.push(`${name}, the first three counts had it been silent from this likelihood of [pass] on (${bars.join(" and ")} were chosen, each for the other half):`, ...BARS.map((bar) => `  ${String(bar).padEnd(4)}  ${counts(barred(tally.asked, bar)).slice(0, 3).map(([wrong, all]) => `${wrong} of ${all}`).join(", ")}`));
}
const table = [["Version", "For Jarvis, not answered", "Not for Jarvis, answered", "Question lost among other talk", "Didn't say others were talking", "First word, usually", "At most"], ...rows.map(({ name, asked, firsts }) => [name, ...counts(asked).map(([wrong, all]) => `${wrong} of ${all}`), seconds(firsts[firsts.length >> 1]), seconds(firsts.at(-1))])];
const widths = table[0].map((_, column) => Math.max(...table.map((row) => row[column].length)));
const lineOf = (row: string[]) => `| ${row.map((cell, column) => cell.padEnd(widths[column])).join(" | ")} |`;
console.log([lineOf(table[0]), lineOf(widths.map((width) => "-".repeat(width))), ...table.slice(1).map(lineOf)].join("\n"));
if (ended) console.log(`\n${ended} Rounds finished: ${VERSIONS.map(({ name }, n) => `${name} ${tallies[n].rounds}`).join(", ")}.`);
console.log(`\n${notes.join("\n")}`);
for (const { name, asked, rounds } of rows) {
  const wrong = new Map<string, Asked & { times: number }>();
  for (const each of asked) if (each.did !== each.right) { const key = `${each.did} ${each.said}`, seen = wrong.get(key); if (seen) seen.times++; else wrong.set(key, { ...each, times: 1 }); }
  console.log(`\n${name}, wrong:${wrong.size ? "" : " nothing"}`);
  for (const { times, right, did, said, answer } of wrong.values()) console.log(`  ${times} of ${rounds}  ${did} for ${right}  "${said}"${answer ? `  ->  ${answer}` : ""}`);
}
process.exit(0);
