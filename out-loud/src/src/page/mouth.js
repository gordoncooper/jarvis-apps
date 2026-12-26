// Jarvis's voice: plays the pieces of an answer without a gap, and can go quiet, hold mid-word, go on, set an answer
// aside for another and take it up again, or stop, always knowing which word it got to.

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

  const answer = id => {
    if (!answers.has(id)) answers.set(id, { id, parts: [], ended: false, released: false, next: 0, cursor: 0, started: false });
    return answers.get(id);
  };
  // Which part is sounding at time t, and how far into it.
  const place = (a, t) => {
    for (let k = 0; k < a.next; k++) { const p = a.parts[k]; if (t < p.start + p.seconds - p.from) return { k, at: Math.max(0, t - p.start) + p.from }; }
    return { k: a.next, at: 0 };
  };

  // How far an answer got, and the words that were heard of it.
  function heard(a, stopped) {
    const { k, at } = stopped ?? place(a, audio.currentTime), part = a.parts[k], words = part ? part.text.split(/\s+/) : [];
    return { id: a.id, k, at, text: [...a.parts.slice(0, k).map(each => each.text), ...words.slice(0, Math.floor(words.length * Math.min(1, at / (part?.seconds || 1))))].join(' ') };
  }

  const begun = (a, stopped) => {
    if (!a?.started) return false;
    const { k, at } = stopped ?? place(a, audio.currentTime);
    return a.parts.some((part, n) => !part.filler && (n < k || (n === k && at / part.seconds * part.text.split(/\s+/).length >= 1)));
  };

  function schedule() {
    if (!now || held || !now.released) return;
    for (; now.next < now.parts.length; now.next++) {
      const part = now.parts[now.next], t = Math.max(audio.currentTime + LOOK, now.cursor);
      if (!run) { run = audio.createGain(); run.connect(bus); }
      part.start = t;
      if (part.buffer) {
        const sound = part.source = audio.createBufferSource();
        sound.buffer = part.buffer; sound.connect(run); sound.start(t, part.from);
      }
      now.cursor = t + part.seconds - part.from + rest(part.text);
      // A filler isn't an answer yet: what was set aside for this one may still go on.
      if (!part.filler && aside) { end(aside.answer.id); aside = null; }
      if (!now.started || (!part.filler && !now.real)) { now.started = true; now.real = !part.filler; onStart(now.id, t, now.real); }
    }
  }
  function silenceRun() {
    if (!run) return;
    const t = audio.currentTime, last = run;
    last.gain.setValueAtTime(1, t); last.gain.linearRampToValueAtTime(0, t + FADE);
    for (const part of now?.parts ?? []) { try { part.source?.stop(t + FADE + 0.005); } catch { /* it had not begun */ } part.source = null; }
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

  return {
    bus, out,
    // `filler`: a recorded line that fills a wait, not the answer itself.
    add(id, text, buffer, filler = false) {
      if (gone.has(id)) return;
      answer(id).parts.push({ text, buffer, filler, seconds: buffer ? buffer.duration : silence(text), from: 0, start: 0, source: null });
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
      // From a little before, so that no word is lost.
      if (now.parts[k]) now.parts[k].from = Math.max(0, at - 0.3);
      now.next = k; now.cursor = 0;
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
    takeUp() {
      if (!aside) return;
      if (now) forget(now.id);
      ({ answer: now, held } = aside); aside = null;
      this.carryOn(); this.tick();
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
      if (now?.released && now.ended && !held && now.next >= now.parts.length && audio.currentTime >= now.cursor - (now.parts.length ? rest(now.parts.at(-1).text) : 0)) finish();
    },
    // For the words on screen: the parts so far, and how much of them has been said.
    get said() {
      if (!now) return null;
      const { k, at } = held ?? place(now, audio.currentTime - (audio.outputLatency || 0));
      return { id: now.id, parts: now.parts.map((part, n) => ({ text: part.text, filler: part.filler, sound: Boolean(part.buffer), done: n < k ? 1 : n > k ? 0 : at / part.seconds })) };
    },
    // How loud it is right now, 0 to 1. With no sound to measure, syllables at a reading pace.
    get level() {
      if (!now?.started || held) return 0;
      const { k } = place(now, audio.currentTime), part = now.parts[k];
      if (part && !part.buffer) return audio.currentTime < part.start ? 0 : 0.35 + 0.35 * Math.sin(audio.currentTime * 24) * Math.sin(audio.currentTime * 7);
      meter.getFloatTimeDomainData(wave);
      let sum = 0; for (const x of wave) sum += x * x;
      return Math.min(1, Math.sqrt(sum / wave.length) * 5);
    },
    // Whether a word of the answer has been heard. "Let me look." isn't one.
    get begun() { return begun(now, held); },
    // Whether all of it has come.
    get whole() { return Boolean(now?.ended); },
    // In the middle of saying something, breaths included; false once it has run out of words and waits for more.
    get talking() { return Boolean(now?.started && !held && audio.currentTime < now.cursor + 0.3); },
  };
}
