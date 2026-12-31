// How long a person waits, from their last sound to Jarvis's first word, against stand-ins with real delays:
//   node test/e2e/times.mjs                       takes about ten minutes; keep the machine quiet
import { home, launch, sleep, visit } from './harness.mjs';

// In this order: the length of a first piece follows how quick the voice has been lately.
const RUNS = [
  ['a question', {}, ['time', 'paris', 'time', 'paris', 'time', 'paris', 'time']],
  ['a twelve-second question', {}, ['long', 'long', 'long']],
  ['a question, with a voice twice as quick', { speak: 0.2 }, ['time', 'paris', 'time', 'paris', 'time', 'paris', 'time']],
  ['a question, with a voice that sends its speech while it makes it', { speak: 0.22, stream: 0.25 }, ['time', 'paris', 'time', 'paris', 'time', 'paris', 'time']],
  ['a twelve-second question, with that voice', { speak: 0.22, stream: 0.25 }, ['long', 'long', 'long']],
  ['a question, with everything behind it instant', { hear: 0, first: 0, words: 1000, speak: 0 }, ['time', 'paris', 'time', 'paris', 'time', 'paris', 'time']],
];
const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
const h = await home({ port: 8300 }), browser = await launch();
try {
  for (const [name, pace, questions] of RUNS) {
    const clips = [...new Set(questions)]; await h.pace(pace); await h.knows(clips);
    const v = await visit(browser, h.url, { clips }), waits = [], stages = []; await v.start(); await v.quiet(); await sleep(400);
    for (const question of questions) {
      const end = await v.say(question), spoke = (await v.mics()).filter(([t, loud]) => t <= end + 5 && loud > 0.01).at(-1)[0];
      waits.push(Math.round(await v.voice(spoke + 60) - spoke)); await v.quiet(); stages.push(await v.page.evaluate(() => jarvis.talk.timings.at(-1))); await sleep(500);
    }
    const [over, words, first, piece, sound] = ['over', 'words', 'first', 'piece', 'sound'].map(stage => middle(stages.map(each => each[stage] ?? 0)));
    console.log(`${name}: ${middle(waits)} ms (${Math.min(...waits)} to ${Math.max(...waits)}). Turn over ${over}, words ${words}; from there model ${first}, first piece ${piece}, spoken ${sound}`);
    await v.close();
  }
} finally { await browser.close(); h.close(); }
