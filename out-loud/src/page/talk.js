// The conversation, on this side of the line: puts the turns, the mouth and the server together. No page in here.
import { LINES } from './lines.js';
import { createMouth } from './mouth.js';
import { createTurns } from './turns.js';

const BEFORE = 20;                                // frames sent from before a turn was noticed: 640 ms
const SOON = 1500;                                // quiet after which a small sound says "I heard you"
const DOZE = 60_000;                              // this long with nobody speaking, and only its name wakes it

export function createTalk({ audio, link, clips, doze = DOZE }) {
  const turns = createTurns(), ring = [], log = [], timings = [];
  let count = 0, sent = 0, sending = false;       // frames of sound: made, sent, and whether they're wanted
  let typed = '', pending = '', missed = false;   // typed words; a question with no line to send it on; one whose words were lost with it
  let leaving = 0, blipped = true;                // the answer after which it sleeps; whether the wait has been filled
  let trying = 0, leaks = 0, echoes = 0;          // while it says hello: is this a device that hears itself?
  let voiceAt = 0, activeAt = performance.now(), level = 0, needs = null, online = false, deaf = true, timing = null;
  // Turns gone on with, until the server says it knows: what comes for them before that is about the older words.
  const awaited = new Map();

  const mouth = createMouth(audio, {
    onStart(id, t) {
      if (timing?.id === id && !timing.gap) { timing.gap = Math.round(performance.now() - timing.spoke + (t - audio.currentTime) * 1000); timings.push(timing); }
      perform(turns.sounding());
    },
    onDone(id, text) {
      active(); entry(id).answer ||= text;
      perform(turns.silent());
      if (trying === id) { trying = 0; if (leaks >= 5) does.leak(); }
      if (leaving === id) { leaving = 0; talk.sleep(); }
    },
  });
  const active = () => { activeAt = performance.now(); };
  // What was asked and what was heard of the answer, by turn. It lives as long as the page does.
  const entry = id => { let it = log.find(each => each.id === id); if (!it) log.push(it = { id, asked: '', answer: '' }); return it; };
  const strike = id => { const n = log.findIndex(each => each.id === id); if (n >= 0) log.splice(n, 1); };
  const unhear = id => { if (talk.heard.id === id) talk.heard = { id: 0, text: '' }; };
  const send = () => { for (const frame of ring) if (frame.n > sent) { link.sound(frame.pcm); sent = frame.n; } };

  const does = {
    open({ id, over, asleep }) {
      active();
      const held = Boolean(turns.state.turn?.held);
      // Over Jarvis: had it asked something by then? Held, whatever they say is meant for it.
      link.message({ t: 'open', id, over, asleep, held, asked: held || Boolean(mouth.said?.parts.some(part => part.done > 0 && /\?$/.test(part.text))) });
      if (held) sent = Math.max(sent, count - 3);  // what was said before the button isn't
      sending = true; send(); timing = { id };
      if (!over && !asleep) talk.heard = { id: 0, text: '' };
    },
    pause({ id }) { link.message({ t: 'pause', id }); if (timing) timing.spoke = voiceAt; },
    resume({ id }) {
      link.message({ t: 'resume', id }); awaited.set(id, (awaited.get(id) ?? 0) + 1);
      sending = true; send(); mouth.forget(id); strike(id); blipped = true;
      if (leaving === id) leaving = 0;
    },
    commit({ id }) {
      active(); link.message({ t: 'commit', id }); sending = false; blipped = false; echoes = 0;
      if (timing) timing.over = Math.round(performance.now() - (timing.spoke ??= voiceAt));
      entry(id).asked = talk.heard.id === id ? talk.heard.text : '';
      mouth.release(id);
    },
    drop({ id }) {
      link.message({ t: 'drop', id }); mouth.forget(id); strike(id); unhear(id);
      if (!turns.state.turn) sending = false;
      if (leaving === id) leaving = 0;
    },
    duck() { mouth.duck(true); }, unduck() { mouth.duck(false); },
    hold() { mouth.hold(); }, carryOn() { mouth.carryOn(); },
    stop() {
      const cut = mouth.stop();
      trying = 0; blipped = true;
      if (!cut) return;
      if (leaving === cut.id) leaving = 0;
      link.message({ t: 'stop', ...cut });
      entry(cut.id).answer = `${cut.text} —`.trim();
      if (turns.state.turn) unhear(cut.id);
    },
    leak() { does.stop(); turns.silent(); talk.mode('hold'); talk.say('echo'); },
    again() { talk.say('again'); },
    wake: active,
    say({ id }) {
      active(); voiceAt = performance.now(); blipped = false; timing = { id, spoke: voiceAt, typed: true };
      link.message({ t: 'say', id, text: typed }); entry(id).asked = typed; talk.heard = { id, text: typed };
      mouth.release(id);
    },
  };
  const perform = acts => { for (const act of acts) does[act.do](act); };

  // A soft double tap, like a knuckle on paper.
  function blip() {
    for (const [after, pitch, loud] of [[0, 330, 0.16], [0.11, 440, 0.12]]) {
      const t = audio.currentTime + 0.01 + after, tone = audio.createOscillator(), shape = audio.createGain();
      tone.frequency.setValueAtTime(pitch * 1.6, t); tone.frequency.exponentialRampToValueAtTime(pitch, t + 0.03);
      shape.gain.setValueAtTime(0, t); shape.gain.linearRampToValueAtTime(loud, t + 0.004); shape.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
      tone.connect(shape).connect(mouth.bus); tone.start(t); tone.stop(t + 0.16);
    }
  }

  const hears = {
    needs({ needs: now }) { needs = now; },
    resumed({ id }) { if (awaited.get(id) > 1) awaited.set(id, awaited.get(id) - 1); else awaited.delete(id); },
    heard(message) {
      const { id, text, kind, ms, sorry } = message, { turn, asleep } = turns.state, over = turn?.id === id && turn.over;
      if (timing?.id === id) timing.words = ms;
      // Its own words, back through the microphone? Someone may repeat them to ask ("Six minutes?"), so once isn't proof.
      const own = over && !text.endsWith('?') && isEcho(text, mouth.said);
      if (sorry || own) {
        perform(turns.words({ id, kind: 'nothing', wait: 0, quietly: true }));
        if (own) { if (++echoes > 1) does.leak(); } else if (!asleep && !over) talk.say(sorry);
        return;
      }
      if (kind === 'words') { active(); talk.heard = { id, text }; const known = log.find(each => each.id === id); if (known) known.asked = text; }
      perform(turns.words(message));
    },
    line({ id, name, bye }) { if (bye) leaving = id; mouth.add(id, LINES[name], clips[name] ?? null, ['look', 'still', 'novoice'].includes(name)); },
    piece({ id, text, rate, pcm }) {
      let buffer = null;
      if (pcm?.length) { buffer = audio.createBuffer(1, pcm.length, rate); const to = buffer.getChannelData(0); for (let i = 0; i < pcm.length; i++) to[i] = pcm[i] / 32768; }
      mouth.add(id, text, buffer);
    },
    timing({ id, first, piece, sound }) { if (timing?.id === id) Object.assign(timing, { first, piece, sound }); },
    end({ id }) { mouth.end(id); },
    // The model says it wasn't being spoken to: better asleep, until it is. Unless someone is speaking again already.
    pass({ id }) {
      mouth.forget(id); strike(id); unhear(id);
      const { turn } = turns.state;
      if (turn && turn.id !== id) { perform(turns.silent()); return; }
      perform(turns.silent()); talk.sleep();
    },
  };

  const talk = {
    log, timings, heard: { id: 0, text: '' }, silent: false, bus: mouth.bus,
    receive(message) { if (message.t !== 'resumed' && awaited.has(message.id)) return; hears[message.t]?.(message); },
    line(up) {
      if (online === up) return;
      online = up; awaited.clear();
      if (up) {
        const text = pending, lost = missed; pending = ''; missed = false;
        if (text) this.type(text); else if (lost) this.say('again');
        return;
      }
      // A question that no answer has been heard for yet is asked again when the line is back.
      const last = log.at(-1), waiting = turns.state.floor !== 'free' && last && !last.answer && !mouth.said?.parts.some(part => part.done > 0 && !part.filler);
      if (waiting) { pending = last.asked; missed = !pending; }
      perform(turns.hush());
      if (waiting) strike(last.id);
    },
    frame({ p, echo, level: loud, pcm }) {
      if (p > 0.5 && !echo) voiceAt = performance.now();
      level = loud;
      ring.push({ n: ++count, pcm }); if (ring.length > BEFORE) ring.shift();
      if (trying) { if (p > 0.5 && echo) leaks++; } else if (online && (!deaf || turns.state.turn?.held)) perform(turns.frame({ p, echo }));
      if (sending) send();
      this.tick();
    },
    // Called often: with every frame of sound, and by the page.
    tick() {
      mouth.tick();
      const { floor, turn, asleep, mode } = turns.state, now = performance.now();
      if (!blipped && floor === 'asked' && now - voiceAt > SOON) { blipped = true; blip(); }
      if (floor !== 'free' || (turn && !turn.asleep)) active();
      else if (!asleep && mode === 'open' && !deaf && now - Math.max(activeAt, voiceAt) > doze) this.sleep();
    },
    // What the server needs to know when the line comes back: it keeps nothing.
    greeting: () => ({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, quiet: talk.silent, history: exchanges(log) }),
    type(text) { if (!online) { pending += (pending && ' ') + text; return; } typed = text; perform(turns.typed()); },
    press() { if (!deaf && online) perform(turns.press()); }, release() { perform(turns.release()); },
    hush() { pending = ''; perform(turns.hush()); },
    mode(how) { perform(turns.listen(how)); },
    deafen(yes) { deaf = yes; if (yes) perform(turns.listen(turns.state.mode)); },
    sleep() { pending = ''; missed = false; perform(turns.sleep(true)); }, wake() { active(); perform(turns.sleep(false)); },
    quieten(yes) { talk.silent = yes; mouth.out.gain.value = yes ? 0 : 1; link.message({ t: 'quiet', on: yes }); },
    // One of the recorded lines, unprompted. Never in the middle of someone's sentence, or of the night.
    say(name) {
      if (turns.state.turn || turns.state.asleep) return 0;
      does.stop();
      const id = turns.announce();
      mouth.add(id, LINES[name], clips[name] ?? null); mouth.end(id); mouth.release(id);
      return id;
    },
    // The first thing it says is also a test: an open microphone is no use if it hears the speaker. For that second
    // it can't be talked over.
    hello() { trying = this.say('hello'); },
    get said() { return mouth.said; },
    get waiting() { return pending; },
    // What the figure shows.
    get now() {
      const { floor, turn, asleep, mode } = turns.state, well = online && (!needs || needs.model === 'ok');
      const state = turn && !turn.asleep ? 'hearing' : mouth.talking ? 'speaking' : floor !== 'free' ? 'thinking' : asleep ? 'asleep' : well ? 'ready' : 'trouble';
      return { state, asleep, mode, floor, online, needs, deaf, user: Math.max(0, Math.min(1, (20 * Math.log10(level + 1e-5) + 52) / 34)), voice: mouth.level };
    },
  };
  return talk;
}

// Two words or more, nearly all of them words Jarvis has just said, in that order.
export function isEcho(text, said) {
  const words = list => list.toLowerCase().replace(/['\u2019]s\b/g, ' is').replace(/[^\p{L}\p{N}' ]/gu, '').split(/\s+/).filter(Boolean);
  const heard = words(text), own = words((said?.parts ?? []).filter(part => part.done > 0).map(part => part.text).join(' '));
  let at = 0, same = 0;
  for (const word of heard) { const found = own.indexOf(word, at); if (found >= 0) { same++; at = found + 1; } }
  return heard.length >= 2 && same >= heard.length * 0.8;
}

export function exchanges(log) {
  return log.filter(({ asked }) => asked).slice(-8).map(({ asked, answer }) => ({ user: asked, assistant: answer }));
}
