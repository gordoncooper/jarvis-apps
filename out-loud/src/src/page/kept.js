// The fixed lines, said by the voice that gives the answers: spoken once, when nobody is waiting for anything, and kept
// on this device. Until then, and when the voice is out, what's played is the recordings that came with the page.
import { LINES } from './lines.js';

const STALE = 7 * 86_400_000;                     // by then the server may have another voice of its own
const SOON = 2000, LATER = 60_000;                // before it looks or asks again
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// `clips`: the recordings by name, which it changes as it goes. `idle`: whether the voice has nothing else to do.
export function createKept(audio, clips, idle) {
  const shipped = { ...clips };
  let round = 0;
  return async voice => {
    const mine = ++round, left = [], shelf = await globalThis.caches?.open('lines').catch(() => null), at = text => `line?${new URLSearchParams({ voice, say: text })}`;
    const play = async (name, spoken) => { const clip = await audio.decodeAudioData(await spoken.arrayBuffer()); if (mine === round) clips[name] = clip; };
    if (mine !== round) return;
    Object.assign(clips, shipped);
    for (const each of await shelf?.keys() ?? []) if (new URL(each.url).searchParams.get('voice') !== voice) void shelf.delete(each);
    for (const [name, text] of Object.entries(LINES)) {
      const spoken = await shelf?.match(at(text));
      if (spoken) await play(name, spoken.clone()).catch(() => {});
      if (!spoken || Date.now() - Date.parse(spoken.headers.get('date')) > STALE) left.push(name);
    }
    while (left.length && mine === round) {
      if (!idle()) { await sleep(SOON); continue; }
      const [name] = left, answer = await fetch(at(LINES[name])).catch(() => null);
      if (!answer?.ok) { await sleep(answer?.status === 503 ? SOON : LATER); continue; }
      await shelf?.put(at(LINES[name]), answer.clone()).catch(() => {});
      await play(name, answer).catch(() => {});
      left.shift();
    }
  };
}
