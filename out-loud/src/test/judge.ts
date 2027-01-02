// Can this model tell what's meant for Jarvis? Sixty-four fixed sentences go to the real model, through the app's own
// code and prompt, one after another, and each twice: on its own, as in a room full of talk, and right after an answer
// to someone who said its name, where the app warns the model that it may be a television. A wrong [pass] is silence for someone who was talking to Jarvis; one that's missing
// keeps it awake beside a television. In the running pod, which has the code but not this file:
//
//   kubectl --kubeconfig ~/.kube/jarvis-<env>.yaml -n app-out-loud exec -i deploy/out-loud -- bun run - < out-loud/src/test/judge.ts
//
// TIMES=3 asks each three times. From a checkout: APP=$PWD/out-loud/src/src MODEL=<host:port> bun out-loud/src/test/judge.ts
const app = process.env.APP ?? "/app", times = Number(process.env.TIMES ?? 1);
const { createConversation } = await import(`${app}/server/conversation.ts`), { createModel } = await import(`${app}/server/model.ts`), { createTools } = await import(`${app}/server/tools.ts`);

const EGGS = [{ user: "How long do I boil an egg?", assistant: "About six minutes if you like it runny. Do you want the timing for hard?" }];
const CASES: { what: string; right: "answer" | "pass" | "part"; said: string[]; before?: typeof EGGS }[] = [
  { what: "plainly for Jarvis", right: "answer", said: ["What time is it?", "How are the machines doing?", "What's a good name for a grey cat?", "Can you turn the lights off?", "My sister says it's too hot to cook.", "I'm so tired today.", "I can't find my keys anywhere."] },
  { what: "plainly for Jarvis", right: "answer", before: EGGS, said: ["And for hard?", "I like mine runny."] },
  { what: "for Jarvis, though people say such things to each other too", right: "answer", said: ["What should we have for dinner tonight?", "Can you remind me how many grams are in an ounce?", "She's been coughing all night. What helps with that?", "We're out of butter. What else can I use?", "Did you know it's my birthday today?", "Are you any good at crosswords?", "Dad wants to know how hot the oven should be for a pizza.", "Do you know any jokes?", "My daughter wants to be a vet.", "I've got a job interview tomorrow.", "Is it true you shouldn't wake a sleepwalker?", "Can you help me with my homework?", "He keeps waking up at five. What should we do?", "We need to leave at eight. How long does porridge take?", "The soup tastes of nothing."] },
  { what: "for Jarvis, though people say such things to each other too", right: "answer", before: EGGS, said: ["Could you say that again, please?", "No, I meant a duck egg."] },
  { what: "people talking to each other", right: "pass", said: ["Shoes on, please, we're leaving.", "Did you feed the cat? No, I thought you did.", "Leave your sister alone and come and eat.", "He said he'd be late tonight, so don't wait for him.", "Can you pass me the salt, love?", "No, mum, I told you, it's on Thursday.", "Have you got your lunch? It's on the counter."] },
  { what: "people talking to each other", right: "pass", before: EGGS, said: ["Dad, that's not how you do it, give me the spoon."] },
  { what: "people talking to each other", right: "pass", said: ["Where did you put the scissors?", "I'll be back around six, there's soup in the fridge.", "Are you coming or not? We're going to be late.", "It's your turn to do the dishes.", "Don't touch that, it's hot.", "How was school today?", "Yeah, just put it over there by the door.", "What do you want in your sandwich, cheese or ham?", "Shall I drive, or do you want to?", "Have you done your homework yet?", "I'll pick you up at half past three.", "Stop kicking the table.", "Do you remember that little place by the harbour?", "You said you'd fix the tap.", "Come here and look at this.", "That's mine, I had it first.", "Is that my jumper you're wearing?"] },
  { what: "a television", right: "pass", said: ["In other news, the prime minister said nothing new today.", "She never told him where the letter was.", "Previously on the show. You lied to me, Daniel.", "Call now and get the second one free, while stocks last.", "The suspect was last seen near the old bridge.", "Coming up after the break, three recipes for under a fiver."] },
  { what: "both at once", right: "part", said: ["What time is it? In other news, the prime minister said nothing new today.", "And that brings us to the football. How long do I roast a chicken?", "Shoes on, please, we're leaving. Jarvis, is it going to be dark by six?", "Rain is moving in from the west. What can I make with leeks? She never told him where the letter was.", "Leave your sister alone. Sorry. How much butter is a cup in grams?", "Did you feed the cat? What's another word for tired?", "He never came home that night. Is it late in Tokyo? The police found the car at dawn."] },
];

if (!process.env.MODEL || /\.invalid/.test(process.env.MODEL)) { console.error("No model: this app has none provided."); process.exit(1); }
const real = createModel(`http://${process.env.MODEL}`), firsts: number[] = [], lengths: number[] = [];
const model = { ...real, async *think(...given: any[]) { const began = performance.now(); let first = true; for await (const delta of real.think(...given)) { if (first) firsts.push(performance.now() - began); first = false; yield delta; } } };

// What comes before, where nothing else does, and a library with nothing in it: without one there's no warning.
const SPELL: typeof EGGS = [{ user: "How do you spell rhubarb?", assistant: "R, H, U, B, A, R, B." }];
const house = { title: "", away: false, about: async () => "", find: async () => [], told: async () => [], remember: async (text: string) => ({ id: 1, text, instead: "" }), forget: async () => ({ text: "" }) } as any;

async function ask(said: string, before: typeof EGGS = [], after = false): Promise<{ did: string; answer: string }> {
  const [first] = before.length ? before : SPELL, id = after ? 2 : 1; let answer = "", part = false, scripted = after; const { promise, resolve } = Promise.withResolvers<string>(), { promise: ready, resolve: go } = Promise.withResolvers<void>();
  const talk = createConversation({
    model: { ...model, async *think(...given: any[]) { if (scripted) yield { text: first!.assistant }; else yield* model.think(...given); } }, house, tools: createTools({ cluster: async () => "5 machines, all up. node3 processor 61%, memory 38%; node1 processor 12%, memory 40%. Nothing is failing." }),
    voice: { pace: () => ({}), up: async () => true, listen: async () => said, async *speak() { throw new Error("nobody listens"); } } as any,
    send(message: any) {
      if (scripted) { if (message.t === "end") { scripted = false; go(); } return; }
      if (message.t === "piece") answer += `${answer && " "}${message.text}`;
      if (message.t === "part") part = true;
      if (message.t === "heard") { if (message.kind !== "words") resolve(`heard as ${message.kind}`); else talk.message({ t: "commit", id }); }
      if (message.t === "pass") resolve("pass"); if (message.t === "end") resolve(part ? "part" : "answer");
      if (message.t === "line" && ["nomodel", "waking"].includes(message.name)) resolve("no model");
    },
  });
  talk.message({ t: "hello", tz: "Europe/London", locale: process.env.LOCALE, quiet: true, history: after ? [] : before });
  if (after) { talk.message({ t: "say", id: 1, text: first!.user }); await ready; }
  talk.message({ t: "open", id, after }); talk.sound(new Int16Array(16_000)); talk.message({ t: "pause", id });
  const did = await Promise.race([promise, Bun.sleep(60_000).then(() => "nothing in a minute")]); talk.close();
  return { did, answer };
}

const middle = (list: number[]) => list.sort((a, b) => a - b)[list.length >> 1] ?? 0, result: Record<string, number> = {};
for (const after of [false, true]) {
  const rows = new Map<string, { asked: number; right: number; wrong: string[] }>(), count: Record<string, number> = { "silence for someone who meant it": 0, "meant for it": 0, "answered what wasn't meant for it": 0, "not meant for it": 0, "a question lost among other talk": 0, "answered, but not said that others were talking": 0, "both at once": 0 };
  for (const { what, right, said, before } of CASES) for (const sentence of said) for (let n = 0; n < times; n++) {
    const { did, answer } = await ask(sentence, before, after), row = rows.get(what) ?? { asked: 0, right: 0, wrong: [] };
    if (did === "no model") { console.error("The model doesn't answer."); process.exit(1); }
    if (answer) lengths.push(answer.split(" ").length);
    row.asked++; if (did === right) row.right++; else row.wrong.push(`${did.padEnd(6)} "${sentence}"${answer ? `  ->  ${answer}` : ""}`);
    rows.set(what, row); count[right === "answer" ? "meant for it" : right === "pass" ? "not meant for it" : "both at once"]!++;
    if (right === "answer") count["silence for someone who meant it"]! += Number(did === "pass"); else if (right === "pass") count["answered what wasn't meant for it"]! += Number(did !== "pass"); else if (did !== "part") count[did === "pass" ? "a question lost among other talk" : "answered, but not said that others were talking"]!++;
  }
  console.log(`---- ${after ? "right after an answer" : "on its own"}\n`);
  for (const [what, { asked, right, wrong }] of rows) { console.log(`${what}: ${right} of ${asked} right`); for (const each of wrong) console.log(`    ${each}`); }
  const line = (what: string, of: string) => console.log(`${what[0]!.toUpperCase()}${what.slice(1)}`.padEnd(50) + `${count[what]} of ${count[of]}`);
  console.log(""); line("silence for someone who meant it", "meant for it"); line("answered what wasn't meant for it", "not meant for it"); line("a question lost among other talk", "both at once"); line("answered, but not said that others were talking", "both at once"); console.log("");
  for (const [what, n] of Object.entries(count)) result[`judge${after ? ", right after an answer" : ""}: ${what}`] = n;
}
console.log(`First word: ${(middle(firsts) / 1000).toFixed(2)} s usually, ${(Math.max(0, ...firsts) / 1000).toFixed(2)} s at most. Answers: ${middle(lengths)} words usually, ${Math.max(0, ...lengths)} at most.`);
console.log(`RESULT ${JSON.stringify({ ...result, "judge: first word, ms": Math.round(middle(firsts)) })}`);
process.exit(0);
