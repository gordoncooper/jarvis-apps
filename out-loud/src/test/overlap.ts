// What's left of a short word, when Jarvis was still speaking over its first quarter of a second? Until then the browser's
// echo canceller takes some of the person along with him. This has the speech server say some short words in one voice and
// a sentence in another, lays one over the other as a microphone might send it, and asks for the words back.
//
//   VOICE=<host:port> bun out-loud/src/test/overlap.ts          compare.ts runs it in a running pod
import { createResampler } from "../src/page/pcm.js";
import { bare, understand } from "../src/server/heard.ts";
import { gather } from "../src/server/sound.ts";
import { createVoice } from "../src/server/voice.ts";

const WORDS = ["No.", "Why?", "Shorter.", "Louder.", "Slower.", "Again.", "Sunday.", "Soft.", "In Celsius.", "In pounds.", "For six.", "The other one.", "Without salt.", "Not that.", "Which two?", "How many?", "In French.", "Vegetarian.", "Since when?", "From the start.", "Something funnier.", "A small one.", "But...", "Hmm?"];
const SENTENCE = "The fox had lived at the edge of the wood for eleven winters, and she knew every path in it, every stone, and every place where the ice was thin.";
const RATE = 16_000, OVER = 0.256 * RATE, BEFORE = 0.64 * RATE, AFTER = 0.192 * RATE;      // as turns.js and talk.js have them
const db = (by: number) => 10 ** (by / 20);
// In that quarter of a second: how much softer the person is, and how much softer than usual Jarvis is. quiet: more of it behind, in seconds.
const WAYS: { what: string; person: number; jarvis: number; quiet?: number }[] = [
  { what: "nobody over it", person: 0, jarvis: -Infinity }, { what: "a little of Jarvis left over it", person: 0, jarvis: -20 }, { what: "the person 12 dB down", person: -12, jarvis: -26 },
  { what: "the person 24 dB down", person: -24, jarvis: -30 }, { what: "the same, with half a second of quiet behind it", person: -24, jarvis: -30, quiet: 0.5 }, { what: "nothing left of the person", person: -Infinity, jarvis: -30 },
];
if (!process.env.VOICE || /\.invalid/.test(process.env.VOICE)) { console.error("No speech server: set VOICE=<host:port>."); process.exit(1); }
const voice = createVoice(`http://${process.env.VOICE}`), never = new AbortController().signal; await voice.list();
// The first it lists, and Jarvis has the server's own.
const [person] = voice.speakers;
async function spoken(text: string, who = "") {
  const { pcm, rate } = await gather(voice.speak(text, { voice: who, signal: never })), turn = createResampler(rate, RATE), sound = Float32Array.from(turn(pcm, true) as Float32Array), loudest = sound.reduce((most, x) => Math.max(most, Math.abs(x)), 0);
  return sound.subarray(Math.max(0, sound.findIndex((x) => Math.abs(x) > loudest * 0.05))).map((x) => (x / loudest) * 0.5);
}
const jarvis = await spoken(SENTENCE); console.log(`The person speaks as ${person?.id || "the server's own voice"}, and Jarvis as the server's own.\n`);
const rows = WAYS.map(() => ({ nothing: 0, lost: 0, right: 0 }));
for (const [n, word] of WORDS.entries()) {
  const said = await spoken(word, person?.id), from = (n * 5003) % Math.max(1, jarvis.length - BEFORE - OVER), got: string[] = [];
  for (const [w, { person: soft, jarvis: left, quiet = 0 }] of WAYS.entries()) {
    const all = new Float32Array(Math.round(BEFORE + said.length + AFTER + quiet * RATE)); all.set(said, BEFORE);
    for (let i = 0; i < BEFORE + OVER; i++) all[i] = (i < BEFORE ? 0 : all[i]! * db(soft)) + jarvis[from + i]! * db(left);
    const text = await voice.listen(Int16Array.from(all, (x) => Math.max(-1, Math.min(1, x)) * 32767), never), { kind } = understand(text, { over: true }), same = bare(text) === bare(word);
    rows[w]!.nothing += Number(!text); rows[w]!.lost += Number(kind === "nothing" || kind === "nod"); rows[w]!.right += Number(same); got.push(same ? "right" : `"${text}"`);
  }
  console.log(`${word.padEnd(20)} ${got.join("  |  ")}`);
}
console.log(`\n${"".padEnd(52)}nothing came   taken for nothing or a nod   right`);
for (const [w, { nothing, lost, right }] of rows.entries()) console.log(`${WAYS[w]!.what.padEnd(52)}${String(nothing).padStart(2)} of ${WORDS.length}       ${String(lost).padStart(2)} of ${WORDS.length}                     ${String(right).padStart(2)} of ${WORDS.length}`);
console.log(`RESULT ${JSON.stringify(Object.fromEntries(rows.map(({ nothing }, w) => [`overlap: nothing came, ${WAYS[w]!.what}`, nothing])))}`);
process.exit(0);
