// Whose turn is it? Everything about taking turns is decided here, from 32 ms frames and a handful of events, with no
// clock, sound or network of its own, so a whole conversation can be replayed in a test (test/turns.test.ts).
//
// How long someone speaks doesn't say whether it's meant for Jarvis: a nod can take a second, and a television never
// stops. Their words do, and in the end the model does. So over an answer Jarvis holds its tongue while they speak, and
// nothing is lost until it's known what they said.
//
// Each call returns what to do, in order:
//   open {id, over, asleep, on}   someone is speaking: send their sound, from a moment before they began, or `on` from
//                             the last peek
//   pause {id}                they went quiet: get the words so far, and start on an answer if they sound finished
//   peek {id}                 they haven't gone quiet for a while: get the words so far, to know what this is
//   resume {id}               they went on: whatever was started for that turn isn't wanted
//   commit {id, sofar}        the turn is over: the answer may be heard. sofar: they're still speaking, or someone is
//   drop {id}                 it wasn't a turn
//   duck, unduck              while Jarvis speaks: go quiet, come back
//   hold, carryOn             pause mid-word, go on from there
//   cut {by, join}            the words of turn `by` aren't a nod: Jarvis's answer is set aside for them, or join: nothing
//                             was heard of it yet, and they belong to its question
//   takeUp                    they weren't for Jarvis: the answer that was set aside goes on
//   stop                      whatever Jarvis was saying, or had set aside, is over, with how far it got
//   leak                      this device hears its own speaker, so an open microphone can't work
//   again                     someone spoke at length and no words came of it
//   wake                      its name was said, or it was touched
//   linger, sleep             that wasn't for Jarvis: sleep soon, sleep now
//   say {id}                  typed words are a turn that's over

export const FRAME_MS = 32;

export const TUNING = {
  on: 0.5, off: 0.35,         // how sure the voice detector must be that speech starts, and that it has stopped
  onOver: 0.6,                // the same, while Jarvis itself is speaking
  gap: 160,                   // quiet inside a word that doesn't end it
  duck: 96,                   // speech over Jarvis before it goes quiet
  sure: 256,                  // speech before it counts as someone's turn; a cough is shorter
  more: 160,                  // the same for someone going on with a sentence that seemed finished
  certain: 992,               // speech over Jarvis whose words are worth any wait
  pause: 192,                 // quiet before the words so far are fetched
  noWords: 896,               // quiet that ends a turn when the words are slow to come
  noise: 480,                 // speech that fades into a hum has stopped after this long
  forgotten: 6000,            // over Jarvis, or asleep, a turn is nothing without its words; this is how long they get
  never: 21_000,              // and this long when it was more than a cough
  peek: 3000,                 // speech with no pause in it before its words are fetched all the same
  yield: 7000,                // speech over an answer, with no words to it yet, that the answer waits for
  enough: 12_000,             // once a question is complete, talk that goes on isn't waited for longer than this
  other: 3500,                // the same when it doesn't sound like the one who asked
  unlike: 8,                  // which is this much louder or softer, in dB
  story: 30_000,              // the same once they've said something that isn't a question
  room: 1500,                 // speech since then that shows someone else is talking
  chatter: 4000,              // speech over one answer, none of it for Jarvis, that shows it will go on
  first: 1000,                // how long into the answer to a typed or held question others can't cut in yet
  breath: 12_000,               // asleep, or over an answer that goes on, a turn is no longer than this: only a word or two matter
  own: 96, leak: 1024,        // its own voice, more often than not, before that's believed; and before it says so
  tail: 160,                  // sound still taken in after the button is let go
};

export function createTurns(tuning = {}) {
  const T = { ...TUNING, ...tuning };
  let ids = 0, now = 0;
  let floor = 'free';                  // free; asked: a turn is over and no answer heard yet; sounding: Jarvis speaks
  let askedAt = 0, soundAt = 0;        // when that began
  let last = null;                     // the turn an answer is being made for, or spoken to
  let turn = null;                     // the turn someone is taking
  let aside = null;                    // the turn whose answer was cut into, until it's clear that was meant for Jarvis
  let crowded = false, others = 0;     // others are talking, so this answer goes on over them; how long they have, in ms
  let passes = 0, sorry = false;       // turns in a row that weren't for Jarvis; whether it has asked again already
  let run = 0, gap = 0, ducked = false, leaks = 0;
  let mode = 'open', asleep = false;
  let out = [];
  const act = (what, more) => out.push({ do: what, ...more });
  const done = () => { const acts = out; out = []; return acts; };

  // How loud a turn began, over its first half second, and how loud it is by now: the same person, or another?
  const louder = (turn, loud) => { if (turn.n++ < 16) turn.first += (loud - turn.first) / turn.n; turn.lately += (loud - turn.lately) / Math.min(turn.n, 40); };
  const unlike = ({ n, first, lately }) => n >= 60 && Math.abs(first - lately) >= T.unlike;

  const calm = () => { run = gap = 0; if (ducked) { ducked = false; act('unduck'); } };
  // A turn is `over` an answer, and `faint` if that answer goes on regardless, unless it's told to stop or called.
  const open = more => {
    const over = floor !== 'free';
    turn = { id: ++ids, over, faint: over && (crowded || closed()), cut: false, joined: false, on: false, asleep, began: now, voiced: run, unread: run, quiet: 0, low: 0, again: 0, stage: 'talking', words: null, ripe: null, asks: false, n: 0, first: 0, lately: 0, held: false, tail: 0, ...more };
    if (over && !turn.faint) act('hold');
    act('open', { id: turn.id, over, asleep, on: turn.on });
    run = gap = 0; ducked = false;
  };
  const stop = () => { if (floor !== 'free' || aside) act('stop'); floor = 'free'; last = aside = null; crowded = false; };
  // The answer to a held or typed question is only waiting to be heard: nobody can add to it by talking.
  const closed = () => Boolean(last?.closed) && (floor === 'asked' || now - soundAt < T.first);
  const takeUp = () => { floor = 'sounding'; last = aside; aside = null; act('takeUp'); };
  const quit = () => { if (turn) { act('drop', { id: turn.id }); turn = null; } stop(); calm(); };
  const drop = () => {
    const { id, over, cut, faint } = turn;
    act('drop', { id }); turn = null;
    if (cut) { if (aside) takeUp(); } else if (over && !faint) act('carryOn');
  };
  // Their words are more than a nod. If any of the answer was heard, it's set aside; if none was, both are one question,
  // but only once: someone who talks into every answer isn't adding to it. What's set aside already stays there.
  const cut = begun => {
    const join = !begun && (Boolean(aside) || !last?.joined);
    if (!join) aside = last ?? {}; else Object.assign(turn, { joined: true, ripe: turn.ripe ?? last?.ripe ?? null, asks: turn.asks || Boolean(last?.asks), first: last?.first ?? turn.first });
    turn.cut = true; turn.faint = false; floor = 'free'; last = null;
    act('cut', { by: turn.id, join });
  };
  const commit = (more = {}) => {
    act('commit', { id: turn.id, ...more });
    // What joined a question that was complete may as well have been said by someone else.
    others = turn.joined ? others + turn.voiced : 0;
    floor = 'asked'; askedAt = now; last = turn; turn = null;
    if (more.sofar) last.closed = crowded = true;
  };

  // What they said so far is nothing, but they're still speaking.
  const anew = () => { drop(); run = T.sure; open({ on: true }); };

  // Someone spoke for a while, and it came to nothing.
  const missed = ({ over, asleep: dozing, voiced }, { kind, quietly }) => kind === 'nothing' && !quietly && !over && !dozing && voiced >= 900;

  // What the words change, whether or not they're still speaking.
  function weigh({ kind, complete, asks, called, stops, begun }) {
    // Whoever says "stop" wants no more of that answer, whatever else was said.
    if (kind === 'words' && stops && (turn.over || aside)) {
      if (turn.faint) { act('drop', { id: turn.id }); turn = null; stop(); return; }
      stop(); turn.over = turn.cut = false;
    }
    if (kind === 'words' && turn.over && !turn.cut && (!turn.faint || called)) { if (!begun && last?.closed && !called) turn.faint = true, act('carryOn'); else cut(begun); }
    // Talk that the answer goes on over ends with each sentence, so that a "stop" after it stands alone.
    if (turn.faint) { crowded ||= turn.voiced >= T.room; if (turn.stage === 'talking') anew(); return; }
    if (kind === 'words' && complete) { turn.ripe ??= now; turn.asks ||= asks; }
  }
  function decide() {
    if (turn?.stage !== 'paused') return;
    const { quiet, words } = turn;
    if (!words) {
      if (turn.asleep || (turn.over && !turn.cut)) { if (quiet > (turn.over && turn.voiced >= T.certain ? T.never : T.forgotten)) drop(); } else if (quiet >= T.noWords) commit();
      return;
    }
    if (words.kind === 'nothing' || words.kind === 'nod' || (turn.faint && words.kind === 'words')) {
      const again = missed(turn, words);
      drop();
      if (again) pardon();
    } else if (words.kind === 'hush') {
      act('drop', { id: turn.id }); turn = null; stop();
    } else {
      if (turn.asleep) { turn.asleep = asleep = false; act('wake'); weigh(words); }
      if (quiet >= words.wait) commit();
    }
  }
  const pardon = () => { if (!sorry) { sorry = true; act('again'); } };
  // Others may talk for as long as they like, but not hold up an answer by it.
  function lose(p, loud) {
    if (p >= T.on) { others += FRAME_MS; if (turn) { louder(turn, loud); turn.unread += FRAME_MS; } }
    const waited = floor === 'asked' && last && others >= T.room && (last.closed || now - (last.ripe ?? askedAt) > T.enough);
    if (waited) { crowded = true; if (turn?.over && !turn.cut && !turn.faint) { turn.faint = true; act('carryOn'); } }
    if (!turn || turn.stage !== 'talking') return;
    if (turn.unread >= T.peek) { turn.unread = 0; act('peek', { id: turn.id }); }
    if (turn.over && !turn.cut && !turn.faint && now - turn.began > T.yield) { turn.faint = crowded = true; act('carryOn'); }
    if (turn.asleep || turn.faint) { if (turn.voiced > T.breath) drop(); return; }
    const most = unlike(turn) ? T.other : turn.asks || turn.over || passes ? T.enough : T.story;
    if (turn.ripe !== null && now - turn.ripe > most) commit({ sofar: true });
  }

  return {
    // speech: someone is making a sound, whether or not it's a turn yet.
    get state() { return { floor, mode, asleep, speech: Boolean(turn || run), turn: turn && { ...turn } }; },

    // One frame: how likely it is speech, whether it's only Jarvis's own voice coming back, and how loud it is, in dB.
    frame({ p, echo = false, loud = 0 }) {
      now += FRAME_MS;
      if (floor !== 'free' && p >= T.on) leaks = Math.max(0, leaks + (echo ? FRAME_MS : -FRAME_MS));
      const own = echo && p >= T.on && leaks >= T.own;
      if (own && leaks >= T.leak && !turn?.held && mode === 'open') { leaks = 0; act('leak'); return done(); }
      if (turn?.held) {
        if (p >= T.on) turn.voiced += FRAME_MS;
        if (turn.tail > 0 && (turn.tail -= FRAME_MS) <= 0) {
          turn.held = false;
          if (turn.voiced < T.duck) drop(); else { turn.stage = 'paused'; act('pause', { id: turn.id }); commit(); last.closed = true; }
        }
        return done();
      }
      if (mode === 'hold') return done();
      if (!turn) {
        const speech = p >= (floor === 'sounding' ? T.onOver : T.on);
        if (speech && own) { calm(); return done(); }
        if (speech) { run += FRAME_MS; gap = 0; } else if (run && (gap += FRAME_MS) > T.gap) calm();
        if (floor === 'sounding' && run >= T.duck && !ducked && !crowded) { ducked = true; act('duck'); }
        lose(p, loud);
        // While its words are still being found there's no answer to lose, so it's simply the same turn.
        const goingOn = floor === 'asked' && last?.stage === 'paused' && !last.words && !last.closed;
        if (goingOn ? run >= T.more : run >= T.sure) {
          if (goingOn) {
            turn = { ...last, stage: 'talking', quiet: 0, again: 0, voiced: last.voiced + run };
            floor = 'free'; last = null; run = gap = 0;
            act('resume', { id: turn.id });
          } else open();
        }
        return done();
      }
      if (turn.over && !turn.cut && own) { drop(); return done(); }
      if (p >= T.on) {
        turn.voiced += FRAME_MS; turn.again += FRAME_MS; turn.low = 0;
        if (turn.stage === 'talking') turn.quiet = 0;
        else if (turn.again >= 2 * FRAME_MS) { turn.stage = 'talking'; turn.quiet = 0; turn.words = null; act('resume', { id: turn.id }); }
      } else {
        turn.again = 0; turn.low += FRAME_MS;
        if (p < T.off || turn.quiet || turn.low > T.noise) turn.quiet += FRAME_MS;
      }
      if (turn.stage === 'talking' && turn.quiet >= T.pause) { turn.stage = 'paused'; turn.unread = 0; act('pause', { id: turn.id }); }
      decide(); lose(p, loud);
      return done();
    },

    // What was said, for the last pause. kind: words, nod, hush or nothing; wait: how long a quiet ends the turn;
    // complete: something in it could stand alone; asks: a question is in it; called: by name. sofar: they've gone on since that pause.
    // stops: one of its sentences is only a "stop". begun: of the answer they're speaking over, a word has been heard.
    words({ id, kind, wait = 0, quietly = false, complete = true, asks = false, called = false, stops = false, sofar = false, begun = floor === 'sounding' }) {
      const words = { kind, wait, quietly, complete, asks, called, stops, begun };
      if (kind === 'words') sorry = false;
      if (turn?.id === id && !turn.held) {
        if (!sofar && turn.stage === 'paused') { turn.words = words; if (!turn.asleep) weigh(words); decide(); }
        else if (sofar) {
          if (kind === 'hush' && turn.over && !turn.cut) { stop(); turn.over = turn.faint = false; }
          else if (kind === 'words') { if (turn.asleep) { turn.asleep = asleep = false; act('wake'); } weigh(words); }
          // Seconds of sound without a word in them are no turn.
          else if (turn.asleep || turn.faint) anew(); else if (!turn.over) drop();
        }
      } else if (last?.id === id && !sofar) {
        // A turn that ended before its words came: they may still show that it wasn't one.
        if (kind === 'words') { last.words = words; if (complete) { last.ripe ??= now; last.asks ||= asks; } return done(); }
        const again = missed(last, words);
        act('drop', { id });
        if (last.cut && aside) takeUp(); else { floor = 'free'; last = null; }
        if (floor === 'free' && turn?.over) { if (!turn.faint && !turn.cut) act('carryOn'); turn.over = turn.faint = false; }
        if (again && !turn) pardon();
      }
      return done();
    },
    // The model says that turn wasn't for Jarvis.
    pass(id) {
      const mine = turn?.id === id ? turn : last?.id === id ? last : null;
      if (!mine) return done();
      if (mine === turn) turn = null; else { floor = 'free'; last = null; }
      if (aside) {
        aside.remarks = (aside.remarks ?? 0) + 1; aside.chatter = (aside.chatter ?? 0) + mine.voiced;
        crowded = aside.remarks > 1 || aside.chatter >= T.chatter;
        // What's being said by now may well be for Jarvis, so that's heard first.
        if (turn && !turn.faint && !crowded) turn.over = turn.cut = true; else { if (turn) turn.faint = true; takeUp(); }
        return done();
      }
      if (turn?.over && floor === 'free') { if (!turn.faint && !turn.cut) act('carryOn'); turn.over = turn.faint = false; }
      crowded = false;
      // Someone may just be turning to Jarvis, but not for ever.
      if (++passes > (turn ? 2 : 1)) act('sleep'); else act('linger');
      return done();
    },

    // The first sound of an answer. real: it's the answer itself, not something said to fill the wait.
    sounding(real = true) { if (floor === 'asked') { floor = 'sounding'; soundAt = now; leaks = 0; } if (real) { passes = 0; aside = null; } return done(); },
    silent() {
      floor = 'free'; last = null; crowded = false;
      if (turn?.over && !turn.cut) { if (!turn.faint) act('carryOn'); turn.over = turn.faint = false; }
      calm(); return done();
    },

    // The button, or the space bar.
    press() {
      if (turn?.held) { turn.tail = 0; return done(); }
      if (asleep) { asleep = false; act('wake'); }
      // What was being said goes on as theirs, unless it was somebody else's, or not sure to be a turn.
      if (turn && (turn.asleep || turn.over)) { act('drop', { id: turn.id }); turn = null; }
      stop(); calm();
      if (!turn) open({ held: true });
      else { if (turn.stage === 'paused') act('resume', { id: turn.id }); Object.assign(turn, { held: true, tail: 0, stage: 'talking', words: null }); }
      return done();
    },
    release() { if (turn?.held) turn.tail = T.tail; return done(); },

    // Typed words are a turn that is over at once.
    typed() {
      quit();
      if (asleep) { asleep = false; act('wake'); }
      last = { id: ++ids, closed: true, ripe: now }; floor = 'asked'; askedAt = now; others = 0;
      act('say', { id: ids });
      return done();
    },
    // Jarvis has something to say of its own accord. Its number, as an answer to nobody.
    announce() { last = null; floor = 'asked'; askedAt = now; return ++ids; },
    hush() { quit(); return done(); },
    listen(how) { mode = how; if (turn && !turn.held) drop(); calm(); return done(); },
    sleep(yes) { asleep = yes; passes = 0; if (yes ? !turn?.held : turn?.asleep) quit(); return done(); },
  };
}
