// The conversation, on this side of the line: puts the turns, the mouth and the server together. No page in here.
import { invites, LINES } from './lines.js';
import { createMouth } from './mouth.js';
import { createTurns } from './turns.js';

const BEFORE = 20;                                // frames sent from before a turn was noticed: 640 ms
const SOON = 1500;                                // quiet after which a small sound says "I heard you"
const ECHO = 650;                                 // an echo is no longer than Jarvis took to go quiet, and a little
// This long since something wasn't said to it, or since several things weren't, and only its name wakes it. Without that, USUAL.doze.
const LINGER = 8000, MOMENT = 1500;
const FOLLOW = 6000;                              // by name, how long after an answer or a touch one can begin without it
// What each device can choose: the same after a question of its own; that quiet; and how much longer a pause may be. All in ms.
export const USUAL = { asked: 12_000, doze: 60_000, pause: 0 };
const HINT = 4000;

/** `chosen` may change at any time. */
export function createTalk({ audio, link, clips, chosen = USUAL }) {
  const turns = createTurns({}, chosen), ring = [], log = [], timings = [];
  let count = 0, sent = 0, seen = 0, sending = false;     // frames of sound: made, sent, sent when they last fell silent, and whether they're wanted
  let typed = '', pending = '', missed = false;   // typed words; a question with no line to send it on; one whose words were lost with it
  let again = false;                              // whether what's asked again was spoken, and so is no surer than it was
  let answeredAt = -Infinity, invited = false;    // when they had last heard an answer to its end, and whether that was a question
  let hint = { what: '', until: 0 };              // what the page shows for a moment
  let leaving = 0, blipped = true;                // the answer after which it sleeps; whether the wait has been filled
  let trying = 0, leaks = 0, echoes = 0;          // while it says hello: is this a device that hears itself?
  let choosing = null;                            // the voice somebody listens to, before they choose: its turn, and whom to tell
  let latest = { id: 0, text: '' };               // the last words that came, shown only once they're a turn
  let joined = { id: 0, text: '' };               // a question that nothing was heard of yet when this turn went on with it
  let voiceAt = 0, activeAt = performance.now(), level = 0, needs = null, online = false, deaf = true;
  const clocks = new Map();                       // by turn: when they fell silent, and what each stage took after that
  // Turns gone on with, until the server says it knows: what comes for them before that is about the older words.
  const awaited = new Map();

  const mouth = createMouth(audio, {
    onStart(id, t, real) {
      const clock = clocks.get(id);
      if (clock && !clock.gap) { clock.gap = Math.round(performance.now() - clock.spoke + (t - audio.currentTime) * 1000); timings.push(clock); clocks.clear(); clocks.set(id, clock); }
      perform(turns.sounding(real));
    },
    onDone(id, text) {
      active(); answeredAt = performance.now(); invited = invites(text);
      if (!chose(id, text)) entry(id).answer ||= text;
      const { speech } = turns.state;
      perform(turns.silent());
      if (trying === id) { trying = 0; if (leaks >= 12) does.leak(); }
      // Unless they've thought of something else.
      if (leaving === id) { leaving = 0; if (!speech) talk.sleep(); }
    },
  });
  const follow = () => (invited ? chosen.asked : FOLLOW), patience = () => (turns.state.mode === 'name' ? Math.min(chosen.doze, follow()) : chosen.doze);
  const active = () => { activeAt = performance.now(); invited = false; }, whole = (id, text) => (joined.id === id ? `${joined.text} ${text}` : text);
  // What was asked and what was heard of the answer, by turn. It lives as long as the page does.
  const entry = id => { let it = log.find(each => each.id === id); if (!it) log.push(it = { id, asked: '', answer: '' }); return it; };
  // A voice that said its line for somebody who's choosing: that's no part of the talk.
  const chose = (id, text = ' ') => { if (choosing?.id !== id) return false; choosing.done(Boolean(text)); choosing = null; return true; };
  const strike = id => { const n = log.findIndex(each => each.id === id); if (n >= 0) log.splice(n, 1); };
  const unhear = id => { if (talk.heard.id === id) talk.heard = { id: 0, text: '' }; };
  // Sound since they last fell silent, sent for a turn that came to nothing, may be the start of the next.
  const giveBack = () => { sent = Math.min(sent, seen); };
  const heardOf = (least = 0.4) => (mouth.said?.parts ?? []).filter(part => part.done > least).map(part => part.text).join(' ');
  const send = () => { for (const frame of ring) if (frame.n > sent) { link.sound(frame.pcm); sent = frame.n; } };

  const does = {
    open({ id, over, cut, asleep, on }) {
      const { turn, alone } = turns.state, held = Boolean(turn?.held);
      // Right after an answer, or into it, and nothing shows that others are there: that's said to Jarvis, name or no name.
      const after = alone && !asleep && (over ? Boolean(mouth.begun) : performance.now() - answeredAt < follow());
      // Over Jarvis: had it asked something by then? Held, whatever they say is meant for it.
      link.message({ t: 'open', id, over, cut, asleep, held, on, after, asked: held || (over && invites(heardOf())) });
      if (held) sent = Math.max(sent, count - 3);  // what was said before the button isn't
      sending = true; send(); clocks.set(id, { id });
      if (!over && !asleep) talk.heard = { id: 0, text: '' };
    },
    pause({ id }) { seen = sent; link.message({ t: 'pause', id }); const clock = clocks.get(id); if (clock) clock.spoke = voiceAt; },
    peek({ id }) { link.message({ t: 'peek', id }); },
    resume({ id }) {
      link.message({ t: 'resume', id }); awaited.set(id, (awaited.get(id) ?? 0) + 1);
      sending = true; send(); mouth.forget(id); strike(id); blipped = true;
      if (leaving === id) leaving = 0;
    },
    commit({ id, sofar }) {
      active(); link.message({ t: 'commit', id, sofar }); sending = false; blipped = false; echoes = 0;
      const clock = clocks.get(id);
      if (clock) clock.over = Math.round(performance.now() - (clock.spoke ??= voiceAt));
      entry(id).asked = talk.heard.id === id ? talk.heard.text : '';
      mouth.release(id);
    },
    drop({ id }) {
      link.message({ t: 'drop', id }); clocks.delete(id); mouth.forget(id); strike(id); unhear(id);
      if (!turns.state.turn) { sending = false; giveBack(); }
      if (leaving === id) leaving = 0;
    },
    duck() { mouth.duck(true); }, unduck() { mouth.duck(false); },
    hold() { mouth.hold(); }, carryOn() { mouth.carryOn(); },
    stop() {
      trying = 0; blipped = true;
      for (const { id, text } of mouth.stop()) {
        if (leaving === id) leaving = 0;
        link.message({ t: 'stop', id, text });
        if (!chose(id)) entry(id).answer = `${text} —`.trim();
        if (turns.state.turn) unhear(id);
      }
    },
    cut({ by, join }) {
      const cut = mouth.setAside(join);
      trying = 0; blipped = true;
      if (latest.id === by) talk.heard = latest;
      if (!cut) return;
      const { id, text } = cut;
      if (leaving === id) leaving = 0;
      link.message({ t: 'cut', id, by, text, join });
      if (chose(id)) return;
      if (!join) { entry(id).answer = `${text} —`.trim(); return; }
      const { asked } = entry(id);
      strike(id);
      if (asked) { joined = { id: by, text: asked }; if (talk.heard.id === by) talk.heard = { id: by, text: whole(by, talk.heard.text) }; }
    },
    // The server goes on with it only when it's told to: it can't know what else happened here meanwhile.
    takeUp({ hold }) { mouth.takeUp(hold); if (!mouth.said) return; const { id } = mouth.said; entry(id).answer = ''; link.message({ t: 'goOn', id }); },
    linger({ long }) { activeAt = performance.now() - patience() + Math.min(patience(), long ? LINGER : MOMENT); }, sleep() { talk.sleep(); },
    leak() { does.stop(); turns.silent(); talk.mode('hold'); talk.say('echo'); },
    again() { talk.say('again'); },
    hint({ what }) { hint = { what, until: performance.now() + HINT }; },
    wake() { active(); },
    say({ id }) {
      active(); voiceAt = performance.now(); blipped = false; clocks.set(id, { id, spoke: voiceAt, typed: true });
      link.message({ t: 'say', id, text: typed, again }); Object.assign(entry(id), { asked: typed, typed: !again }); talk.heard = { id, text: typed };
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
      const { id, text, kind, ms, sorry } = message, { turn, asleep } = turns.state, over = turn?.id === id && turn.over && !turn.cut;
      if (clocks.has(id)) clocks.get(id).words = ms;
      // Its own words, back through the microphone? Someone may use them too, so once isn't proof, and "go on" is what
      // one says to "shall I go on?".
      const own = over && !turn.faint && turn.voiced < ECHO && !invites(heardOf(0)) && !text.endsWith('?') && isEcho(text, mouth.said);
      if (sorry || own) {
        perform(turns.words({ id, kind: 'nothing', wait: 0, quietly: own || !over, begun: mouth.begun }));
        if (own) { if (++echoes > 1) does.leak(); } else if (!asleep && !over) talk.say(sorry);
        return;
      }
      if (kind === 'words') latest = { id, text };
      if (kind === 'words' && !(turn?.id === id && turn.faint)) { talk.heard = { id, text: whole(id, text) }; const known = log.find(each => each.id === id); if (known) known.asked = talk.heard.text; }
      perform(turns.words({ ...message, begun: mouth.begun }));
    },
    line({ id, name, bye }) { if (bye) leaving = id; if (name === 'yes') perform(turns.expect(id)); mouth.add(id, LINES[name], clips[name] ?? null, ['look', 'still', 'novoice'].includes(name)); },
    piece({ id, text, ...sound }) { mouth.add(id, text, sound.pcm?.length ? sound : null); perform(turns.ready(id)); },
    sound({ id, ...sound }) { mouth.more(id, sound); },
    timing({ id, first, piece, sound }) { Object.assign(clocks.get(id) ?? {}, { first, piece, sound }); },
    end({ id }) { mouth.end(id); perform(turns.ready(id)); },
    // Where the answer has it from.
    from({ id, text }) { const known = log.find(each => each.id === id); if (known) known.from = text; },
    // The model says it wasn't being spoken to.
    pass({ id }) { mouth.forget(id); strike(id); unhear(id); const { turn } = turns.state; if (turn?.id === id) { sending = false; if (turn.stage === 'paused' && turn.words) giveBack(); } perform(turns.pass(id)); },
    // It says that others are talking: of that turn only part was meant for it, or it heard them while someone spoke.
    part({ id }) { perform(turns.company(id)); }, others() { perform(turns.company()); },
  };

  const talk = {
    log, timings, heard: { id: 0, text: '' }, silent: false, voice: '', bus: mouth.bus,
    receive(message) {
      if (message.t !== 'resumed' && awaited.has(message.id)) {
        // Words are worth having all the same, and so is news of others.
        if (message.t === 'heard' && !message.sorry) hears.heard({ ...message, sofar: true }); else if (message.t === 'part') hears.others();
        return;
      }
      hears[message.t]?.(message);
    },
    line(up) {
      if (online === up) return;
      online = up; awaited.clear();
      if (up) {
        const text = pending, lost = missed; pending = ''; missed = false;
        if (text) this.type(text, again); else if (lost) this.say('again');
        return;
      }
      // An answer that's being heard is heard out, as far as it came.
      if (turns.state.floor === 'sounding' && mouth.begun && !turns.state.turn) {
        const { id } = mouth.said;
        mouth.cutOff();
        if (!mouth.whole) { mouth.add(id, LINES.broke, clips.broke ?? null); mouth.end(id); }
        entry(id).answer = mouth.said.parts.map(part => part.text).join(' ');
        return;
      }
      // A question that no answer has been heard for yet is asked again when the line is back.
      const { floor, turn } = turns.state, last = log.at(-1), waiting = floor !== 'free' && last && !last.answer && !mouth.said?.parts.some(part => part.done > 0 && !part.filler);
      if (waiting) { pending = last.asked; again = !last.typed; missed = !pending; }
      // So is one they had just finished, if its words came. If they hadn't, it has to say so.
      else if (turn && !turn.asleep && (!turn.over || turn.cut)) { pending = turn.ripe !== null && turn.stage === 'paused' && talk.heard.id === turn.id ? talk.heard.text : ''; again = true; missed = !pending; }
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
      // Speech alone doesn't keep it awake: that may be a television.
      if (floor !== 'free') active(); else if (!asleep && mode !== 'hold' && !deaf && !turn && now - activeAt > patience()) this.sleep();
    },
    // What the server needs to know when the line comes back: it keeps nothing.
    greeting: () => { const { timeZone: tz, locale } = Intl.DateTimeFormat().resolvedOptions(); return { tz, locale, quiet: talk.silent, voice: talk.voice, history: exchanges(log) }; },
    type(text, spoken = false) { if (!online) { again &&= Boolean(pending); pending += (pending && ' ') + text; return; } typed = text; again = spoken; perform(turns.typed()); },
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
      link.message({ t: 'says', name });            // for others in the same room
      mouth.add(id, LINES[name], clips[name] ?? null); mouth.end(id); mouth.release(id);
      return id;
    },
    // It answers in this voice from now on; '' is the server's own.
    speakAs(who) { talk.voice = who; link.message({ t: 'voice', who }); },
    // Says a line in one of the voices. Tells whether there was a sound, once it's over or cut short.
    hear(who) {
      if (!online) return Promise.resolve(false);
      talk.wake(); perform(turns.hush());
      return new Promise(done => { const id = turns.announce(); choosing = { id, done }; link.message({ t: 'hear', id, who }); mouth.release(id); });
    },
    // The first thing it says is also a test: an open microphone is no use if it hears the speaker. For that second
    // it can't be talked over.
    hello() { trying = this.say('hello'); },
    get said() { return mouth.said; },
    get waiting() { return pending; },
    // What the figure shows.
    get now() {
      const { floor, turn, asleep, mode, waits } = turns.state, well = online && (!needs || needs.model === 'ok');
      const state = waits || (turn && !turn.asleep && !turn.faint) ? 'hearing' : mouth.talking ? 'speaking' : floor !== 'free' ? 'thinking' : asleep ? 'asleep' : well ? 'ready' : 'trouble';
      return { state, hint: performance.now() < hint.until ? hint.what : '', asleep, mode, floor, online, needs, deaf, user: Math.max(0, Math.min(1, (20 * Math.log10(level + 1e-5) + 52) / 34)), voice: mouth.level };
    },
  };
  return talk;
}

// Its own words back through the microphone are the last few it got out before it went quiet, and no more of them than
// fit in that moment: "blue one", not "the blue one".
export function isEcho(text, said) {
  const words = list => list.toLowerCase().replace(/['\u2019]s\b/g, ' is').replace(/[^\p{L}\p{N}' ]/gu, '').split(/\s+/).filter(Boolean);
  const heard = words(text), own = (said?.parts ?? []).filter(part => part.done > 0).flatMap(part => { const all = words(part.text); return all.slice(0, Math.ceil(part.done * all.length) + 1); }).slice(-5);
  return heard.length >= 2 && heard.join('').length < 10 && own.some((_, at) => heard.every((word, n) => own[at + n] === word));
}

// What was said, for whoever reads it back: whose it is, and the words. Of an answer that nobody heard a word of there's nothing.
export const readBack = log => log.flatMap(({ asked, answer, from }) => [['asked', asked], ...(answer === '—' ? [] : [['answer', answer], ['from', from]])]).filter(([, text]) => text);

export function exchanges(log) {
  return log.filter(({ asked }) => asked).slice(-8).map(({ asked, answer }) => ({ user: asked, assistant: answer }));
}
