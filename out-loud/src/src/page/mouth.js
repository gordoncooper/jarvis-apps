// Jarvis's voice: plays the pieces of an answer without a gap, each from its first sound on while the rest of it still
// comes, and can go quiet, hold mid-word, go on, set an answer aside for another and take it up again, or stop, always
// knowing which word it got to.
import { createResampler } from './pcm.js';

const FADE = 0.015, LOOK = 0.03;                  // seconds
const rest = text => (/[.!?…]["”’)]*$/.test(text) ? 0.26 : /[,;:]$/.test(text) ? 0.1 : 0.03);
const silence = text => Math.max(0.9, text.split(/\s+/).length * 0.36);    // reading time of a piece with no sound

export function createMouth(audio, { onStart, onDone }) {
  const bus = audio.createGain(), out = audio.createGain(), meter = audio.createAnalyser(), wave = new Float32Array(meter.fftSize = 512);
  bus.connect(out); bus.connect(meter); out.connect(audio.destination);
  const answers = new Map();                      // by turn: what has come for it, whether it may be heard yet
  let now = null, aside = null;                   // the answer being spoken; one that was cut into, and where
  let run = null, held = null;                    // the gain its sounds go through; where it paused
  const gone = new Set();                         // answers that are finished with: more may still come for them

  // ends, pause: when the last sound that was laid down is over, and the breath after it if that was the end of a piece.
  const answer = id => {
    if (!answers.has(id)) answers.set(id, { id, parts: [], ended: false, released: false, next: 0, ends: 0, pause: 0, started: false });
    return answers.get(id);
  };
  // Sound starts on a whole sample, or there'd be a click where two stretches meet.
  const onSample = t => Math.ceil(t * audio.sampleRate - 1e-3) / audio.sampleRate;
  // While a piece still comes, nobody knows how long it is, only about how long such a text takes that voice.
  const long = part => (part.whole ? part.seconds : Math.max(part.seconds, part.about)) || 1;

  // Which part is sounding at time t, and how far into it.
  const place = (a, t) => {
    for (let k = 0; k <= a.next && k < a.parts.length; k++) {
      const part = a.parts[k], last = part.bits[part.next - 1];
      if (!last || (k < a.next && t >= last.start + last.seconds)) continue;
      const bit = part.bits.slice(0, part.next).findLast(({ start }) => start <= t);
      return { k, at: bit ? Math.max(part.from, bit.at + Math.min(bit.seconds, t - bit.start)) : part.from };
    }
    return { k: a.next, at: 0 };
  };

  // How far an answer got, and the words that were heard of it.
  const words = (part, at) => { const all = part.text.split(/\s+/); return all.slice(0, Math.floor(all.length * Math.min(1, at / long(part)))); };
  function heard(a, stopped) {
    const { k, at } = stopped ?? place(a, audio.currentTime), part = a.parts[k];
    return { id: a.id, k, at, text: [...a.parts.slice(0, k).map(each => each.text), ...(part ? words(part, at) : [])].join(' ') };
  }

  const begun = (a, stopped) => {
    if (!a?.started) return false;
    const { k, at } = stopped ?? place(a, audio.currentTime);
    return a.parts.some((part, n) => !part.filler && (n < k || (n === k && words(part, at).length >= 1)));
  };

  // Lays down everything there is for the answer being spoken, each stretch right behind the last.
  function schedule() {
    if (!now || held || !now.released) return;
    for (; now.next < now.parts.length; now.next++) {
      const part = now.parts[now.next];
      while (part.next < part.bits.length && !(part.dry && part.bits.at(-1).open)) lay(part);
      if (!part.whole) return;
      now.pause = rest(part.text);
    }
  }
  function lay(part) {
    const t = audio.currentTime, last = part.bits[part.next - 1], before = last?.start > 0;
    if (before && last.open) {
      // It ran dry in the middle of a word, and has faded out: that word is said again, once all of it is there.
      if (now.ends - FADE < t + 0.01) { again(part, part.word); part.dry = true; return; }
      run.gain.cancelScheduledValues(now.ends - FADE);
    }
    const bit = part.bits[part.next++], into = onSample(Math.max(0, part.from - bit.at));
    if (into >= bit.seconds) { bit.start = -Infinity; return; }
    const at = before && now.ends > t + 0.005 ? now.ends : Math.max(onSample(t + LOOK), onSample(now.ends + now.pause));
    now.pause = 0; part.dry = false; bit.start = at - into; now.ends = bit.start + bit.seconds;
    if (!run) { run = audio.createGain(); run.connect(bus); }
    if (bit.buffer) {
      const sound = bit.source = audio.createBufferSource();
      sound.buffer = bit.buffer; sound.connect(run); sound.start(at, into);
    }
    // Unless more comes in time.
    if (bit.open) { run.gain.setValueAtTime(1, now.ends - FADE); run.gain.linearRampToValueAtTime(0, now.ends); }
    // A filler isn't an answer yet: what was set aside for this one may still go on.
    if (!part.filler && aside) { end(aside.answer.id); aside = null; }
    if (!now.started || (!part.filler && !now.real)) { now.started = true; now.real = !part.filler; onStart(now.id, at, now.real); }
  }
  // Goes back to there in this part, with nothing laid down from there on.
  function again(part, from) {
    part.from = Math.max(0, from); part.next = 0;
    silenceRun(); now.ends = now.pause = 0;
  }
  function silenceRun() {
    if (!run) return;
    const t = audio.currentTime, last = run;
    last.gain.cancelScheduledValues(t); last.gain.setValueAtTime(1, t); last.gain.linearRampToValueAtTime(0, t + FADE);
    for (const { bits } of now?.parts ?? []) for (const bit of bits) { try { bit.source?.stop(t + FADE + 0.005); } catch { /* it had not begun */ } bit.source = null; }
    setTimeout(() => last.disconnect(), 100);
    run = null;
  }
  function finish() {
    const { id, parts } = now;
    end(id); now = null; run?.disconnect(); run = null; held = null;
    onDone(id, parts.map(part => part.text).join(' '));
  }
  const end = id => { forget(id); gone.add(id); if (gone.size > 40) gone.delete(gone.values().next().value); };
  // What has come for this turn isn't wanted, though more may yet come for it.
  function forget(id) {
    if (now?.id === id) { silenceRun(); now = null; held = null; }
    if (aside?.answer.id === id) aside = null;
    answers.delete(id);
  }
  // More sound for a part, or the news that there's no more. open: it stops in the middle of a word.
  function grow(part, { pcm, rate, more = false, open = false }) {
    if (rate && part.rate !== rate) { part.rate = rate; part.turn = createResampler(rate, audio.sampleRate); }
    const sound = pcm?.length ? part.turn(pcm, !more) : [];
    if (sound.length) {
      const buffer = audio.createBuffer(1, sound.length, audio.sampleRate); buffer.getChannelData(0).set(sound);
      part.bits.push({ buffer, at: part.seconds, seconds: buffer.duration, start: Infinity, open, source: null });
      part.seconds += buffer.duration;
      if (!open) part.word = part.seconds;
    }
    part.whole = !more;
  }

  return {
    bus, out,
    // `sound`: { pcm, rate, more, open, about }, a recording, or nothing. about: the seconds it's likely to take in all.
    // `filler`: a recorded line that fills a wait, not the answer itself.
    add(id, text, sound, filler = false) {
      if (gone.has(id)) return;
      const part = { text, filler, bits: [], next: 0, seconds: 0, about: sound?.about ?? 0, from: 0, word: 0, done: 0, whole: true };
      if (sound?.pcm) grow(part, sound); else { part.seconds = sound ? sound.duration : silence(text); part.bits.push({ buffer: sound ?? null, at: 0, seconds: part.seconds, start: Infinity }); }
      answer(id).parts.push(part);
      schedule();
    },
    // More of the piece that came last.
    more(id, sound) {
      const part = answers.get(id)?.parts.find(({ whole }) => !whole);
      if (part) { grow(part, sound); schedule(); }
    },
    // The line is down: what has come is all there is.
    cutOff() {
      for (const { parts } of answers.values()) for (const part of parts) if (!part.whole) { part.text = words(part, part.seconds).join(' '); part.whole = true; }
      schedule();
    },
    end(id) { if (!gone.has(id)) answer(id).ended = true; this.tick(); },
    // The turn is over: its answer may be heard, from what has already come.
    release(id) { if (now?.id !== id) held = null; now = answer(id); now.released = true; schedule(); this.tick(); },
    forget,
    duck(yes) { const t = audio.currentTime; bus.gain.cancelScheduledValues(t); bus.gain.setTargetAtTime(yes ? 0.12 : 1, t, yes ? 0.02 : 0.08); },
    hold() {
      if (held) return;
      held = now ? place(now, audio.currentTime) : { k: 0, at: 0 };
      silenceRun();
      this.duck(false);
    },
    carryOn() {
      if (!held) return;
      const { k, at } = held; held = null;
      if (!now) return;
      for (const part of now.parts.slice(k)) again(part, 0);
      // From a little before, so that no word is lost.
      if (now.parts[k]) now.parts[k].from = Math.max(0, at - 0.3);
      now.next = k;
      schedule();
    },
    // Makes way for another answer, and may be taken up again until that one is heard, unless it's over for good. Returns
    // whose it was, and the words that were heard.
    setAside(over) {
      if (!now) return null;
      const cut = heard(now, held);
      if (!begun(now, held)) cut.text = '';
      if (!over) { const last = now, from = { k: cut.k, at: cut.at }; silenceRun(); aside = { answer: last, held: from, text: cut.text }; now = null; } else end(now.id);
      held = null; this.duck(false);
      return cut;
    },
    // `hold`: it waits where it was, until it's told to carry on.
    takeUp(hold) {
      if (!aside) return;
      if (now) forget(now.id);
      ({ answer: now, held } = aside); aside = null;
      if (!hold) this.carryOn();
      this.tick();
    },
    // Ends all of it for good. Returns whose answers they were, and the words that were heard of each.
    stop() {
      const cuts = [];
      if (aside) cuts.push({ id: aside.answer.id, text: aside.text });
      if (now) cuts.push(heard(now, held));
      aside = null;
      for (const { id } of cuts) end(id);
      if (cuts.length) this.duck(false);
      return cuts;
    },
    tick() {
      if (now?.released && now.ended && !held && now.next >= now.parts.length && audio.currentTime >= now.ends) finish();
    },
    // For the words on screen: the parts so far, and how much of them has been said. That never goes back, though a piece
    // may turn out longer than it seemed.
    get said() {
      if (!now) return null;
      const { k, at } = held ?? place(now, audio.currentTime - (audio.outputLatency || 0));
      return { id: now.id, parts: now.parts.map((part, n) => ({ text: part.text, filler: part.filler, sound: part.bits.some(({ buffer }) => buffer), done: n < k ? 1 : n > k ? 0 : (part.done = Math.max(part.done, at / long(part))) })) };
    },
    // How loud it is right now, 0 to 1. With no sound to measure, syllables at a reading pace.
    get level() {
      if (!now?.started || held) return 0;
      const { k } = place(now, audio.currentTime), bit = now.parts[k]?.bits[0];
      if (bit && !bit.buffer) return audio.currentTime < bit.start ? 0 : 0.35 + 0.35 * Math.sin(audio.currentTime * 24) * Math.sin(audio.currentTime * 7);
      meter.getFloatTimeDomainData(wave);
      let sum = 0; for (const x of wave) sum += x * x;
      return Math.min(1, Math.sqrt(sum / wave.length) * 5);
    },
    // Whether a word of the answer has been heard. "Let me look." isn't one.
    get begun() { return begun(now, held); },
    // Whether all of it has come.
    get whole() { return Boolean(now?.ended); },
    // In the middle of saying something, breaths included; false once it has run out of words and waits for more.
    get talking() { return Boolean(now?.started && !held && audio.currentTime < now.ends + now.pause + 0.3); },
  };
}
