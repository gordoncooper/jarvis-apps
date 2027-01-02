// Whose turn is it? Everything about taking turns is decided here, from 32 ms frames and a handful of events, with no
// clock, sound or network of its own, so a whole conversation can be replayed in a test (test/turns.test.ts).
//
// How long someone speaks doesn't say whether it's meant for Jarvis: a nod can take a second, and a television never
// stops. Their words do, and in the end the model does. So over an answer Jarvis holds its tongue while they speak, and
// nothing is lost until it's known what they said.
//
// Nor does it say whether they're alone. Someone with a lot to explain is waited for, and Jarvis talks over nobody until
// something shows that others are there: talk that the model said wasn't for it, twice, or that it overheard asleep.
//
// Each call returns what to do, in order:
//   open {id, over, cut, asleep, on}   someone is speaking: send their sound, from a moment before they began, or `on`
//                             from when their words were last asked for
//   pause {id}                they went quiet: get the words so far, and start on an answer if they sound finished
//   peek {id}                 they haven't gone quiet for a while: get the words so far, to know what this is
//   resume {id}               they went on: whatever was started for that turn isn't wanted
//   commit {id, sofar}        the turn is over: the answer may be heard. sofar: they're still speaking, or someone is
//   drop {id}                 it wasn't a turn
//   duck, unduck              while Jarvis speaks: go quiet, come back
//   hold, carryOn             pause mid-word, go on from there
//   cut {by, join}            the words of turn `by` aren't a nod: Jarvis's answer is set aside for them, or join: nothing
//                             was heard of it yet, and they belong to its question
//   takeUp {hold}             they weren't for Jarvis: the answer that was set aside goes on. hold: not before `carryOn`
//   stop                      whatever Jarvis was saying, or had set aside, is over, with how far it got
//   hint {what}               for the page to show: `again`, no words came of what they said; `name`, this answer takes its name
//   leak                      this device hears its own speaker, so an open microphone can't work
//   again                     someone spoke at length and no words came of it
//   wake                      its name was said, or it was touched
//   linger {long}, sleep      that wasn't for Jarvis: sleep in a while, or in a moment; sleep now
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
  repeat: 2000,               // quiet after they cut in and it came to nothing, for them to say it again
  pause: 192,                 // quiet before the words so far are fetched
  noWords: 896,               // quiet that ends a turn when the words are slow to come
  noise: 480,                 // speech that fades into a hum has stopped after this long
  forgotten: 6000,            // over Jarvis, or asleep, a turn is nothing without its words; this is how long they get
  never: 21_000,              // and this long when it was more than a cough
  peek: 3000,                 // speech with no pause in it before its words are fetched all the same
  yield: 7000,                // speech over an answer, with no words to it yet, that the answer waits for
  enough: 20_000,             // after a complete sentence they may go on this long, in one turn or by adding to it
  others: 7000,               // the same where others are talking
  company: 60_000,            // how long it goes by that, since it last showed
  room: 1500,                 // speech over an answer that goes on, that shows the others will too
  chatter: 4000,              // speech over one answer, none of it for Jarvis, that shows it will go on
  first: 1000,                // how long into the answer to a typed or held question others can't cut in yet
  restarts: 3,                // times a question may grow before the model has begun to answer it
  quiz: 4,                    // questions over one such answer that it's interrupted for, to see whom they're for
  just: 96,                   // speech this close to when they typed was somebody else's
  remind: 30_000,             // over one answer that takes its name, how long after the page said so it says it again
  breath: 12_000,             // asleep, or over an answer that goes on, a turn is no longer than this: only a word or two matter
  own: 96, leak: 1024,        // its own voice, more often than not, before that's believed; and before it says so
  tail: 160,                  // sound still taken in after the button is let go
};

/** chosen.pause: how much longer a pause of theirs may be, in ms, for whoever thinks while they talk. */
export function createTurns(tuning = {}, chosen = { pause: 0 }) {
  const T = { ...TUNING, ...tuning };
  let ids = 0, now = 0;
  let floor = 'free';                  // free; asked: a turn is over and no answer heard yet; sounding: Jarvis speaks
  let askedAt = 0, soundAt = 0;        // when that began
  let last = null;                     // the turn an answer is being made for, or spoken to
  let turn = null;                     // the turn someone is taking
  let aside = null;                    // the turn whose answer was cut into, until it's clear that was meant for Jarvis
  let crowded = false, others = 0;     // others are talking, so this answer goes on over them; how long they have, in ms
  let company = -Infinity;             // when it last showed that others are there
  let hinted = -Infinity;              // when something last hinted at it
  let passes = 0, sorry = false;       // turns in a row that weren't for Jarvis; whether it has asked again already
  let run = 0, gap = 0, ducked = false, leaks = 0, spokeAt = -Infinity;
  let waits = false;                   // it holds its tongue, for them to say again what it took for somebody else's
  let mode = 'open', asleep = false;   // open; name: it answers only to its name, or right after an answer; hold
  let expected = true;                 // by name: it was touched, or only its name was said, so what comes next needs none
  let out = [];
  const act = (what, more) => out.push({ do: what, ...more });
  const done = () => { const acts = out; out = []; return acts; };

  // One thing that wasn't for Jarvis may be how somebody begins, or the model's mistake. Two within a minute are company.
  const maybe = () => now - hinted < T.company, hint = () => { if (maybe()) company = now; hinted = now; }, sure = () => { company = hinted = now; };
  const notAlone = () => now - company < T.company, most = () => (notAlone() ? T.others : T.enough);

  // Among others a longer pause would never come.
  const paused = ms => turn.quiet >= ms + (notAlone() || maybe() ? 0 : chosen.pause);

  // By name, a turn that nobody called it for is a follow-up, and only if all of it was meant for Jarvis.
  const loose = it => mode === 'name' && !it.named;

  const unduck = () => { if (ducked) { ducked = false; act('unduck'); } }, calm = () => { run = gap = 0; unduck(); };
  // A turn is `over` an answer, and `faint` if that answer goes on regardless, unless it's told to stop or called.
  const open = more => {
    const over = floor !== 'free';
    turn = { id: ++ids, over, faint: over && (crowded || closed() || (mode === 'name' && floor === 'sounding' && !last?.only)), named: expected, only: false, cut: false, joined: false, on: false, asleep, began: now, voiced: run, unread: run, quiet: 0, low: 0, again: 0, stage: 'talking', words: null, ripe: null, since: null, ready: false, rest: false, held: false, tail: 0, ...more };
    if (over && !turn.faint) act('hold');
    // Now and then, or a television would keep it there.
    if (turn.faint && floor === 'sounding' && last && !(now - last.hintedAt < T.remind)) { last.hintedAt = now; act('hint', { what: 'name' }); }
    waits = false;
    act('open', { id: turn.id, over: turn.over, cut: turn.cut, asleep, on: turn.on });
    run = gap = 0; ducked = false;
  };
  const stop = () => { if (floor !== 'free' || aside) act('stop'); floor = 'free'; last = aside = null; crowded = waits = false; };
  // The answer to a held or typed question is only waiting to be heard: others can't add to it by talking.
  const closed = () => Boolean(last?.closed) && maybe() && (floor === 'asked' || now - soundAt < T.first);
  const takeUp = (hold = false) => { floor = 'sounding'; last = aside; aside = null; waits = hold && Boolean(last.begun); act('takeUp', { hold: waits }); };
  const waited = () => { if (waits) { waits = false; act('carryOn'); } };
  const quit = () => { if (turn) { act('drop', { id: turn.id }); turn = null; } stop(); calm(); };
  const drop = () => {
    const { id, over, cut, faint } = turn;
    act('drop', { id }); turn = null;
    if (cut) { if (aside) takeUp(); } else if (over && !faint) act('carryOn');
  };
  // Their words are more than a nod. If any of the answer was heard, it's set aside; if none was, both are one question,
  // for a while: someone who talks into every answer isn't adding to it. What's set aside already stays there.
  const cut = begun => {
    const join = !begun && !last?.closed && (Boolean(aside) || (!last?.late && now - (notAlone() ? last?.ripe ?? askedAt : last?.since ?? askedAt) < most()));
    if (!join) { aside = last ?? {}; aside.begun = begun; } else Object.assign(turn, { joined: true, named: turn.named || last?.named, joins: (last?.joins ?? 0) + 1, ripe: last?.ripe ?? turn.ripe, since: last?.since ?? askedAt });
    turn.cut = true; turn.faint = crowded = false; floor = 'free'; last = null;
    act('cut', { by: turn.id, join });
  };
  // The model has been asked about more and more words, and is given time to answer before there are more still. A slow
  // one would start over at every sentence.
  const wait = () => floor === 'asked' && last?.joined && !last.ready && (last.joins >= T.restarts || (aside && now - last.since > most()));
  const commit = (more = {}) => {
    act('commit', { id: turn.id, ...more });
    // What joined a question that was complete may as well have been said by someone else.
    others = turn.joined ? others + turn.voiced : 0;
    floor = 'asked'; askedAt = now; last = turn; last.since ??= now; turn = null; expected = last.only;
  };
  // They've gone on for so long that it's answered as far as it got. Whoever is still speaking is heard all the same:
  // alone, the answer waits for them to finish; among others, it doesn't.
  const late = () => { const over = notAlone(); commit({ sofar: true }); last.late = true; crowded = over; run = T.sure; open({ on: true, rest: true }); };

  // What they said so far is nothing, but they're still speaking.
  const anew = () => { drop(); run = T.sure; open({ on: true }); };
  // By name, once others are talking it takes its name again, in what's being said just now too.
  const away = () => { asleep = true; passes = 0; if (turn) anew(); };

  // Someone spoke for a while, and it came to nothing.
  const missed = (it, { kind, quietly }) => kind === 'nothing' && !quietly && !it.over && !it.asleep && !loose(it) && it.voiced >= 900;

  // Over an answer that goes on regardless, a question may still be for Jarvis, though not every one in a quiz show is.
  const quizzed = () => mode !== 'name' && last && (last.quizzed = (last.quizzed ?? 0) + 1) <= T.quiz;
  // What the words change, whether or not they're still speaking.
  function weigh({ kind, complete, asks, called, stops, begun }) {
    // Whoever says "stop" wants no more of that answer, whatever else was said.
    if (kind === 'words' && stops && (turn.over || aside)) {
      if (turn.faint) { act('drop', { id: turn.id }); turn = null; stop(); return; }
      stop(); turn.over = turn.cut = false;
    }
    if (kind === 'words' && turn.over && !turn.cut && (!turn.faint || called || (asks && quizzed()))) { if (wait() && !called) return; cut(begun); }
    // Talk that the answer goes on over ends with each sentence, so that a "stop" after it stands alone.
    if (turn.faint) { crowded ||= turn.voiced >= T.room; if (turn.stage === 'talking' && !turn.rest) anew(); return; }
    if (kind === 'words' && complete) turn.ripe ??= now;
  }
  function decide() {
    if (turn?.stage !== 'paused') return;
    const { quiet, words } = turn;
    if (!words) {
      if (turn.asleep || (turn.over && !turn.cut)) { if (quiet > (turn.over && turn.voiced >= T.certain ? T.never : T.forgotten)) drop(); } else if (paused(T.noWords)) commit();
      return;
    }
    // Of a short word said into an answer little may be left, and "But…" is how one begins: it's given time.
    if (words.kind === 'nothing' && !words.quietly && words.begun && turn.over && !turn.cut && !turn.faint && !maybe() && quiet < T.repeat) {
      if (!turn.lost) { turn.lost = true; act('hint', { what: 'again' }); }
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
      if (paused(words.wait) && (!turn.over || turn.cut)) commit();
    }
  }
  const pardon = () => { if (!sorry) { sorry = true; act('again'); } };
  // Others may talk for as long as they like, but not hold up an answer by it.
  function lose(p) {
    if (p >= T.on) { others += FRAME_MS; spokeAt = now; if (turn) turn.unread += FRAME_MS; }
    const waited = floor === 'asked' && last && others >= T.room && (last.closed ? maybe() : notAlone() && now - (last.ripe ?? askedAt) > most());
    if (waited) { crowded = true; if (turn?.over && !turn.cut && !turn.faint) { turn.faint = true; act('carryOn'); } }
    if (!turn || turn.stage !== 'talking') return;
    if (turn.unread >= T.peek) { turn.unread = 0; act('peek', { id: turn.id }); }
    if (turn.over && !turn.cut && !turn.faint && now - turn.began > T.yield) { turn.faint = turn.rest = crowded = true; act('carryOn'); }
    if (turn.asleep || turn.faint) { if (turn.voiced > T.breath) drop(); return; }
    if (turn.ripe !== null && now - turn.ripe > most()) late();
  }

  return {
    // speech: someone is making a sound, whether or not it's a turn yet.
    // alone: nothing has shown for a while that others are there.
    // waits: it holds its tongue, for them to say something again.
    get state() { return { floor, mode, asleep, waits, alone: !notAlone() && !maybe(), speech: Boolean(turn || run), turn: turn && { ...turn } }; },

    // One frame: how likely it is speech, and whether it's only Jarvis's own voice coming back.
    frame({ p, echo = false }) {
      now += FRAME_MS;
      if (floor !== 'free' && p >= T.on) leaks = Math.max(0, leaks + (echo ? FRAME_MS : -FRAME_MS));
      const own = echo && p >= T.on && leaks >= T.own;
      if (own && leaks >= T.leak && !turn?.held && mode !== 'hold') { leaks = 0; act('leak'); return done(); }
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
        if (floor === 'sounding' && run >= T.duck && !ducked && !crowded && mode !== 'name') { ducked = true; act('duck'); }
        lose(p);
        if (!run && now - spokeAt >= T.repeat) waited();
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
      decide(); lose(p);
      return done();
    },

    // What was said, for the last pause. kind: words, nod, hush or nothing; wait: how long a quiet ends the turn;
    // complete: something in it could stand alone; asks: a question is in it; called: by name; stops: one of its sentences
    // is only a "stop"; others: asleep, it was talk; another: it was another Jarvis. sofar: they've gone on since that
    // pause. begun: of the answer they're speaking over, a word has been heard.
    words({ id, kind, wait = 0, quietly = false, complete = true, asks = false, called = false, stops = false, others: overheard = false, another = false, sofar = false, begun = floor === 'sounding' }) {
      const words = { kind, wait, quietly, complete, asks, called, stops, begun };
      if (kind === 'words') sorry = false;
      const it = turn?.id === id ? turn : last?.id === id ? last : null;
      if (it) { it.only = false; it.named ||= called; }
      if (overheard) sure();
      // Another Jarvis in the room is nobody to stop for, or to wait for.
      if (another && turn?.id === id && turn.over && !turn.cut) { crowded = true; if (!turn.faint) { turn.faint = true; act('carryOn'); } }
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
        if (kind === 'words') { last.words = words; if (complete) last.ripe ??= now; return done(); }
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
      // Nor was the one whose answer was set aside, so there's none to go back to.
      if (aside?.id === id) { aside = null; hint(); return done(); }
      const mine = turn?.id === id ? turn : last?.id === id ? last : null, alone = !maybe();
      if (!mine || (mine.over && !mine.cut)) return done();
      hint();
      // They may have gone on, and may even be done, and that may well be for Jarvis.
      const more = mine === turn && (turn.stage === 'talking' || !turn.words), goOn = as => { run = T.sure; open({ on: true, ...as }); };
      if (mine === turn) turn = null; else { floor = 'free'; last = null; }
      if (more && !aside) goOn();
      if (aside) {
        aside.remarks = (aside.remarks ?? 0) + 1; aside.chatter = (aside.chatter ?? 0) + mine.voiced;
        crowded = mode === 'name' || aside.remarks > 1 || aside.chatter >= T.chatter || Boolean(aside.late);
        if (more && !crowded) { goOn({ over: true, cut: true }); return done(); }
        if (turn && !turn.faint && !crowded) turn.over = turn.cut = true; else {
          if (turn) turn.faint = true;
          takeUp(alone && !crowded && !turn && !more);
          if (more) goOn();
        }
        return done();
      }
      if (turn?.over && floor === 'free') { if (!turn.faint && !turn.cut) act('carryOn'); turn.over = turn.faint = false; }
      crowded = false;
      if (loose(mine)) { away(); return done(); }
      // Someone may just be turning to Jarvis, or be speaking already, but not for ever.
      if (++passes > (turn || run ? 4 : 3)) act('sleep'); else act('linger', { long: passes < 2 });
      return done();
    },

    // The model says that others are talking too. Of that turn, given its id, only part was for Jarvis, and that's what it
    // answers: there's nothing more to wait for.
    company(id) {
      if (id === undefined) { hint(); if (turn && loose(turn) && !turn.asleep && floor === 'free' && !aside) away(); return done(); }
      sure();
      const mine = turn?.id === id ? turn : last?.id === id ? last : null;
      if (mine && loose(mine)) { act('drop', { id }); return this.pass(id); }
      if (turn?.id === id) { const { stage } = turn; commit({ sofar: stage === 'talking' }); crowded = true; if (stage === 'talking') { run = T.sure; open({ on: true, rest: true }); } }
      else if (last?.id === id) { crowded = true; if (turn?.over && !turn.cut && !turn.faint) { turn.faint = true; act('carryOn'); } }
      return done();
    },

    // Its answer has begun to come.
    ready(id) {
      if (last?.id !== id || last.ready) return done();
      last.ready = true;
      if (turn?.words && turn.over && !turn.cut) { weigh({ ...turn.words, begun: false }); decide(); }
      return done();
    },
    // The first sound of an answer. real: it's the answer itself, not something said to fill the wait.
    sounding(real = true) { if (floor === 'asked') { floor = 'sounding'; soundAt = now; leaks = 0; } if (real) { passes = 0; aside = null; } return done(); },
    silent() {
      floor = 'free'; last = null; crowded = waits = false;
      if (turn?.over && !turn.cut) { if (!turn.faint) act('carryOn'); turn.over = turn.faint = false; }
      unduck(); return done();          // what someone has begun to say goes on
    },

    // The button, or the space bar.
    press() {
      if (turn?.held) { turn.tail = 0; return done(); }
      if (asleep) { asleep = false; act('wake'); }
      // What was being said goes on as theirs, unless it was likely somebody else's.
      if (turn && (turn.asleep || turn.faint || (turn.over && maybe()))) { act('drop', { id: turn.id }); turn = null; }
      stop(); calm();
      if (turn) turn.over = turn.cut = false;
      if (!turn) open({ held: true });
      else { if (turn.stage === 'paused') act('resume', { id: turn.id }); Object.assign(turn, { held: true, tail: 0, stage: 'talking', words: null }); }
      return done();
    },
    release() { if (turn?.held) turn.tail = T.tail; return done(); },

    // Typed words are a turn that is over at once.
    typed() {
      if (now - spokeAt < T.just) sure();
      quit();
      if (asleep) { asleep = false; act('wake'); }
      last = { id: ++ids, closed: true, ripe: now }; floor = 'asked'; askedAt = now; others = 0;
      act('say', { id: ids });
      return done();
    },
    // Of that turn only its name was said, and the answer is "Yes?".
    expect(id) { if (turn?.id === id) turn.only = true; else if (last?.id === id) last.only = expected = true; return done(); },
    // Jarvis has something to say of its own accord. Its number, as an answer to nobody.
    announce() { last = null; waits = false; floor = 'asked'; askedAt = now; return ++ids; },
    hush() { quit(); return done(); },
    listen(how) { mode = how; if (turn && !turn.held) drop(); calm(); waited(); return done(); },
    sleep(yes) { asleep = yes; expected = !yes; passes = 0; if (yes ? !turn?.held : turn?.asleep) quit(); return done(); },
  };
}
