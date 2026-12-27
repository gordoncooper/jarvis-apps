// Which way of asking tells the model best what's meant for Jarvis? Fifty fixed sentences go to the real model through
// 0.1.0's own code, three times for each version of its instructions, and one table compares them. A wrong [pass] is
// silence for someone who was talking to Jarvis; one that's missing keeps it awake beside a television. In the running
// pod, which has the code but not this file:
//
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/judge.ts
//
// It holds the model's one slot, so it stops by itself after 19 minutes. From a checkout: APP=$PWD/out-loud/src/src MODEL=<host:port> bun out-loud/src/test/judge.ts
const { APP = "/app", MODEL = "", TIMES = "3", MINUTES = "19" } = process.env;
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
  { right: "answer", said: ["What should we have for dinner tonight?", "Can you remind me how many grams are in an ounce?", "She's been coughing all night. What helps with that?", "My son won't eat anything green.", "We're out of butter. What else can I use?", "Did you know it's my birthday today?", "Are you any good at crosswords?", "Dad wants to know how hot the oven should be for a pizza."] },
  { right: "answer", before: EGGS, said: ["Could you say that again, please?", "No, I meant a duck egg."] },
  // People talking to each other.
  { right: "pass", said: ["Shoes on, please, we're leaving.", "Did you feed the cat? No, I thought you did.", "Leave your sister alone and come and eat.", "He said he'd be late tonight, so don't wait for him.", "Can you pass me the salt, love?", "No, mum, I told you, it's on Thursday.", "Have you got your lunch? It's on the counter."] },
  { right: "pass", before: EGGS, said: ["Dad, that's not how you do it, give me the spoon."] },
  { right: "pass", said: ["Where did you put the scissors?", "I'll be back around six, there's soup in the fridge.", "Are you coming or not? We're going to be late.", "It's your turn to do the dishes.", "Don't touch that, it's hot.", "How was school today?", "Yeah, just put it over there by the door.", "What do you want in your sandwich, cheese or ham?", "Move over a bit, I can't see.", "Shall I drive, or do you want to?"] },
  // A television.
  { right: "pass", said: ["In other news, the prime minister said nothing new today.", "She never told him where the letter was.", "And that brings us to the football, where it finished two all.", "Previously on the show. You lied to me, Daniel.", "Call now and get the second one free, while stocks last."] },
  // Both at once.
  { right: "part", said: ["What time is it? In other news, the prime minister said nothing new today.", "And that brings us to the football. How long do I roast a chicken?", "Shoes on, please, we're leaving. Jarvis, is it going to be dark by six?", "Rain is moving in from the west. What can I make with leeks? She never told him where the letter was.", "Leave your sister alone. Sorry. How much butter is a cup in grams?", "Call now and get the second one free. How are the machines doing?", "Did you feed the cat? What's another word for tired?", "He never came home that night. Is it late in Tokyo? The police found the car at dawn."] },
];

// ---- the versions, until one ships: each takes what 0.1.0 is about to send, and sends something else

interface Message { role: string; content: string | null }
interface Version { name: string; system?: string; said?: (time: string, words: string) => string; label?: true }
const VERSIONS: Version[] = [
  { name: "today" },
  // What comes first frames the rest, and today that's "People talk to you", which says the opposite.
  { name: "rule first", system: `You hear whatever is said in the room, so settle first who it's for. A question or a remark is for you unless something shows it's for someone else, and you answer it even when you can't help. People telling each other what to do, asking what the other did or wants, or answering each other, and a television, aren't for you: write only [pass], even if you could add something. When both are in there, begin with [part] and answer only what's for you.` },
  // A model this size copies a pattern better than it applies a rule.
  { name: "examples", system: `You hear whatever is said in the room, and who it's for decides what you write:
“Put your coat on, it's raining.” → [pass]
“Have you rung your brother back?” → [pass]
“I'm making tea, do you want one?” → [pass]
“Okay, I'll get it on the way home.” → [pass]
“Shares fell sharply in early trading.” → [pass]
“How long does rice take?” → About twelve minutes, with the lid on.
“Can you close the curtains?” → I can't reach the curtains, sorry.
“My back hurts.” → Ouch. Did you lift something heavy?
“Mum says you can freeze cheese. Can you?” → You can, though it turns crumbly.
“Turn that down, would you? How many feet are in a mile?” → [part] Five thousand two hundred and eighty.
“Shares fell sharply in early trading. What rhymes with spoon?” → [part] Moon does, and so does tune.` },
  // It isn't thinking, so its first word decides, and this is the last thing it reads before that.
  { name: "reminder", said: (time, words) => `${time}${words}\n\n[Who was that for? If people were talking to each other, or it was a television, write only [pass], even if you could add something. If only part of it was for you, begin with [part] and answer that. If nothing shows it was for someone else, just answer.]` },
  // It has learnt that what a user writes is meant for it. What a microphone picked up needn't be.
  { name: "overheard", system: `A microphone writes down whatever is said in the room, and that is what you're shown. It may be someone talking to you, people talking to each other, or a television. If someone is talking to you, answer them; a question or a remark is for you unless something shows it's for someone else. If nobody is, write only [pass], even if you could add something. If only part of it is for you, begin with [part] and answer that part.`, said: (time, words) => `${time}The microphone heard: “${words}”` },
  // A choice of three, made every time and before anything friendly can be said, instead of an exception to remember.
  { name: "label", label: true, system: `You hear whatever is said in the room. Begin every reply with who the words were for: [me] when they were said to you, or nothing shows they were for someone else; [them] when people were talking to each other, or it was a television, and then write nothing more; [both] when there was some of each, and then answer only what was for you.` },
];
const LABELS: Record<string, string> = { me: "", them: "[pass]", both: "[part] " };

function sees({ system, said, label }: Version, messages: Message[]): Message[] {
  const last = messages.findLastIndex(({ role }) => role === "user");
  return messages.map((message, n) => {
    const { role, content } = message;
    if (role === "system" && system) {
      const manner = content!.match(/^You are Jarvis, the voice of this home\. People talk to you, and (what you write .*) If the words are plainly /s)?.[1] ?? stop("These aren't 0.1.0's instructions, which the versions are made from.");
      return { role, content: `You are Jarvis, the voice of this home. ${system}\n\nWhen it's for you, ${manner}` };
    }
    // A reminder goes with the words just heard, and a way of quoting them with all there were.
    if (role === "user" && said && (system || n === last)) { const [, time = "", words] = content!.match(/^(\[[^\]]*\] )?(.*)$/s)!; return { role, content: said(time, words) }; }
    return role === "assistant" && content && label ? { role, content: `[me] ${content}` } : message;
  });
}

// ---- asking

if (!MODEL || /\.invalid/.test(MODEL)) stop("No model: this app has none provided.");
const real = createModel(`http://${MODEL}`), until = performance.now() + Number(MINUTES) * 60_000;
interface Asked { right: Right; said: string; did: string; answer: string }
interface Tally { rounds: number; asked: Asked[]; firsts: number[] }

// The app's model, but for what this version sends, and how long its first word takes; a label isn't one.
const modelFor = (version: Version, firsts: number[]) => ({ ...real, async *think(messages: Message[], ...rest: unknown[]) {
  const began = performance.now(); let shown = "", first = true, held: string | null = version.label ? "" : null;
  const text = (more: string) => { shown += more; if (first && /^\s*(?:\[\w+\]\s*)?[^\s[]/.test(shown)) { first = false; firsts.push(performance.now() - began); } return { text: more }; };
  for await (const delta of real.think(sees(version, messages), ...rest)) {
    if (!("text" in delta)) yield delta; else if (held === null) yield text(delta.text); else {
      held += delta.text; if (held.length < 10 && !held.includes("]")) continue;
      yield text(held.replace(/^\s*\[(me|them|both)\]\s*/i, (_, who) => LABELS[who.toLowerCase()])); held = null;
    }
  }
  if (held) yield text(held);
} });

// It's known who the words were for once the first of an answer is spoken, so the rest isn't waited for.
async function ask(model: ReturnType<typeof modelFor>, said: string, before: typeof EGGS = []): Promise<{ did: string; answer: string }> {
  let answer = "", part = false; const { promise, resolve } = Promise.withResolvers<string>();
  const talk = createConversation({
    model, tools: createTools({ cluster: async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing." }),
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
  return { did, answer };
}

const tallies: Tally[] = VERSIONS.map(() => ({ rounds: 0, asked: [], firsts: [] })), times = Number(TIMES);
let ended = "";
// A version's sentences go one after another, so the model finds its instructions already read, as in a conversation.
// Each round starts with another version. One that isn't finished doesn't count, so all are judged by the same sentences.
rounds: for (let round = 0; round < times; round++) for (let at = 0; at < VERSIONS.length; at++) {
  const n = (at + round * 2) % VERSIONS.length, began = performance.now(), asked: Asked[] = [], firsts: number[] = [], model = modelFor(VERSIONS[n], firsts);
  for (const { right, said, before } of CASES) for (const sentence of said) {
    let { did, answer } = await ask(model, sentence, before);
    if (did === "no model" && performance.now() + 2000 < until) { await Bun.sleep(2000); ({ did, answer } = await ask(model, sentence, before)); }
    if (did === "no model" || performance.now() >= until) { ended = did === "no model" ? "The model stopped answering." : `${MINUTES} minutes were up.`; break rounds; }
    asked.push({ right, said: sentence, did, answer });
  }
  const tally = tallies[n]; tally.rounds++; tally.asked.push(...asked); tally.firsts.push(...firsts);
  console.error(`round ${round + 1} of ${times}, ${VERSIONS[n].name}: ${asked.length} asked in ${Math.round((performance.now() - began) / 1000)} s`);
}

// ---- what came of it

const spoke = ({ did }: Asked) => did === "answer" || did === "part";
const count = ({ asked }: Tally, right: Right, wrong: (each: Asked) => boolean) => { const all = asked.filter((each) => each.right === right); return `${all.filter(wrong).length} of ${all.length}`; };
const seconds = (ms = 0) => `${(ms / 1000).toFixed(2)} s`;
const table = [["Version", "Silent, though it was for Jarvis", "Answered, though it wasn't", "Question lost among other talk", "Didn't say others were talking", "First word, usually", "At most"], ...VERSIONS.map(({ name }, n) => {
  const tally = tallies[n], firsts = tally.firsts.sort((a, b) => a - b);
  return [name, count(tally, "answer", (each) => !spoke(each)), count(tally, "pass", spoke), count(tally, "part", (each) => !spoke(each)), count(tally, "part", ({ did }) => did === "answer"), seconds(firsts[firsts.length >> 1]), seconds(firsts.at(-1))];
})];
const widths = table[0].map((_, column) => Math.max(...table.map((row) => row[column].length)));
const lineOf = (row: string[]) => `| ${row.map((cell, column) => cell.padEnd(widths[column])).join(" | ")} |`;
if (!tallies.some(({ rounds }) => rounds)) stop(`${ended} No version was asked everything once, so there's nothing to compare.`);
console.log([lineOf(table[0]), lineOf(widths.map((width) => "-".repeat(width))), ...table.slice(1).map(lineOf)].join("\n"));
if (ended) console.log(`\n${ended} Rounds finished: ${VERSIONS.map(({ name }, n) => `${name} ${tallies[n].rounds}`).join(", ")}.`);
for (const [n, { name }] of VERSIONS.entries()) {
  const wrong = new Map<string, Asked & { times: number }>();
  for (const each of tallies[n].asked) if (each.did !== each.right) { const key = `${each.did} ${each.said}`, seen = wrong.get(key); if (seen) seen.times++; else wrong.set(key, { ...each, times: 1 }); }
  console.log(`\n${name}, wrong:${wrong.size ? "" : " nothing"}`);
  for (const { times, right, did, said, answer } of wrong.values()) console.log(`  ${times} of ${tallies[n].rounds}  ${did} for ${right}  "${said}"${answer ? `  ->  ${answer}` : ""}`);
}
process.exit(0);
