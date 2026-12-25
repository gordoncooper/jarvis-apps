// Whose turn is it? Everything about taking turns is decided here, from 32 ms frames and a handful of events, with no
// clock, sound or network of its own, so a whole conversation can be replayed in a test (test/turns.test.ts).
//
// Each call returns what to do, in order:
//   open {id, over, asleep}   someone is speaking: send their sound, from a moment before they began
//   pause {id}                they went quiet: get the words so far, and start on an answer if they sound finished
//   resume {id}               they went on: whatever was started for that turn isn't wanted
//   commit {id}               the turn is over: the answer may be heard
//   drop {id}                 it wasn't a turn
//   duck, unduck              while Jarvis speaks: go quiet, come back
//   hold, carryOn             pause mid-word, go on from there
//   stop                      Jarvis's answer is dropped, with how far it got
//   leak                      this device hears its own speaker, so an open microphone can't work
//   again                     someone spoke at length and no words came of it
//   wake                      its name was said, or it was touched
//   say {id}                  typed words are a turn that's over

export const FRAME_MS = 32;

export const TUNING = {
  on: 0.5, off: 0.35,         // how sure the voice detector must be that speech starts, and that it has stopped
  onOver: 0.6,                // the same, while Jarvis itself is speaking
  gap: 160,                   // quiet inside a word that doesn't end it
  duck: 96,                   // speech over Jarvis before it goes quiet
  sure: 256,                  // speech before it counts as someone's turn; a cough is shorter
  more: 160,                  // the same for someone going on with a sentence that seemed finished
  certain: 992,               // speech over Jarvis that can only be someone taking the turn: longer than any "mm-hm"
  pause: 192,                 // quiet before the words so far are fetched
  noWords: 896,               // quiet that ends a turn when the words are slow to come
  noise: 480,                 // speech that fades into a hum or a television has stopped after this long
  forgotten: 6000,            // over Jarvis, or asleep, a turn is nothing without its words; this is how long they get
  goingOn: 2500,              // how long after a turn ends new speech still belongs to it, if no answer was heard
  tail: 160,                  // sound still taken in after the button is let go
};

export function createTurns(tuning = {}) {
  const T = { ...TUNING, ...tuning };
  let ids = 0, now = 0;
  let floor = 'free';                  // free; asked: a turn is over and no answer heard yet; sounding: Jarvis speaks
  let askedAt = 0, last = null;        // the turn an answer is being made for
  let turn = null;                     // the turn someone is taking
  let run = 0, gap = 0, ducked = false, leaks = 0;
  let mode = 'open', asleep = false;
  let out = [];
  const act = (what, more) => out.push({ do: what, ...more });
  const done = () => { const acts = out; out = []; return acts; };

  const calm = () => { run = gap = 0; if (ducked) { ducked = false; act('unduck'); } };
  const open = more => {
    turn = { id: ++ids, over: floor !== 'free', asleep, voiced: run, quiet: 0, low: 0, again: 0, stage: 'talking', certain: false, words: null, held: false, tail: 0, ...more };
    if (turn.over) act('hold');
    act('open', { id: turn.id, over: turn.over, asleep });
    run = gap = 0; ducked = false;
  };
  const leaked = () => { if (++leaks === 12) act('leak'); return done(); };
  const stop = () => { if (floor !== 'free') act('stop'); floor = 'free'; last = null; };
  const drop = () => { act('drop', { id: turn.id }); if (turn.over && !turn.certain) act('carryOn'); turn = null; };
  const commit = () => {
    if (turn.over && !turn.certain) stop();
    act('commit', { id: turn.id });
    floor = 'asked'; askedAt = now; last = turn; turn = null;
  };

  // Someone spoke for a while, and it came to nothing.
  const missed = ({ over, asleep: dozing, voiced }, { kind, quietly }) => kind === 'nothing' && !quietly && !over && !dozing && voiced >= 900;

  function decide() {
    const { quiet, words, over, certain } = turn;
    if (turn.stage !== 'paused') return;
    if (!words) {
      if (turn.asleep || (over && !certain)) { if (quiet > T.forgotten) drop(); } else if (quiet >= T.noWords) commit();
      return;
    }
    if (words.kind === 'nothing' || words.kind === 'nod') {
      const again = missed(turn, words);
      drop();
      if (again) act('again');
    } else if (words.kind === 'hush') {
      act('drop', { id: turn.id }); turn = null; stop();
    } else {
      if (over && !certain) { turn.certain = true; stop(); }
      if (turn.asleep) { turn.asleep = asleep = false; act('wake'); }
      if (quiet >= words.wait) commit();
    }
  }

  return {
    get state() { return { floor, mode, asleep, turn: turn && { ...turn } }; },

    // One frame: how likely it is speech, and whether it's only Jarvis's own voice coming back.
    frame({ p, echo = false }) {
      now += FRAME_MS;
      if (turn?.held) {
        if (p >= T.on) turn.voiced += FRAME_MS;
        if (turn.tail > 0 && (turn.tail -= FRAME_MS) <= 0) {
          turn.held = false;
          if (turn.voiced < T.duck) drop(); else { turn.stage = 'paused'; act('pause', { id: turn.id }); commit(); }
        }
        return done();
      }
      if (mode === 'hold') return done();
      if (!turn) {
        const speech = p >= (floor === 'sounding' ? T.onOver : T.on);
        if (speech && echo) { calm(); return leaked(); }
        if (speech) { run += FRAME_MS; gap = 0; } else if (run && (gap += FRAME_MS) > T.gap) calm();
        if (floor === 'sounding' && run >= T.duck && !ducked) { ducked = true; act('duck'); }
        const goingOn = floor === 'asked' && last && now - askedAt < T.goingOn;
        if (goingOn ? run >= T.more : run >= T.sure) {
          if (goingOn) {
            turn = { ...last, stage: 'talking', quiet: 0, again: 0, words: null, over: false, voiced: last.voiced + run };
            floor = 'free'; last = null; run = gap = 0;
            act('resume', { id: turn.id });
          } else open();
        }
        return done();
      }
      if (turn.over && !turn.certain && echo && p >= T.on) { drop(); return leaked(); }
      if (p >= T.on) {
        turn.voiced += FRAME_MS; turn.again += FRAME_MS; turn.low = 0;
        if (turn.stage === 'talking') turn.quiet = 0;
        else if (turn.again >= 2 * FRAME_MS) { turn.stage = 'talking'; turn.quiet = 0; turn.words = null; act('resume', { id: turn.id }); }
      } else {
        turn.again = 0; turn.low += FRAME_MS;
        if (p < T.off || turn.quiet || turn.low > T.noise) turn.quiet += FRAME_MS;
      }
      if (turn.over && !turn.certain && turn.voiced >= T.certain) { turn.certain = true; stop(); }
      if (turn.stage === 'talking' && turn.quiet >= T.pause) { turn.stage = 'paused'; act('pause', { id: turn.id }); }
      decide();
      return done();
    },

    // What was said, for the last pause. kind: words, nod, hush or nothing; wait: how long a quiet ends the turn.
    words({ id, kind, wait, quietly = false }) {
      if (turn?.id === id && turn.stage === 'paused') { turn.words = { kind, wait, quietly }; decide(); }
      // A turn that ended before its words came: they may still show that it wasn't one.
      else if (last?.id === id && kind !== 'words') {
        const again = missed(last, { kind, quietly });
        floor = 'free'; last = null; act('drop', { id });
        if (turn?.over) { if (!turn.certain) act('carryOn'); turn.over = false; }
        if (again && !turn) act('again');
      }
      return done();
    },

    sounding() { if (floor === 'asked' || floor === 'free') { floor = 'sounding'; leaks = 0; } return done(); },
    silent() {
      floor = 'free'; last = null;
      if (turn?.over) { if (!turn.certain) act('carryOn'); turn.over = false; }
      calm(); return done();
    },

    // The button, or the space bar.
    press() {
      if (turn?.held) { turn.tail = 0; return done(); }
      if (asleep) { asleep = false; act('wake'); }
      stop(); calm();
      // What was being said goes on as theirs, unless it was somebody else's, or not sure to be a turn.
      if (turn && (turn.asleep || turn.over)) { act('drop', { id: turn.id }); turn = null; }
      if (!turn) open({ held: true });
      else { if (turn.stage === 'paused') act('resume', { id: turn.id }); Object.assign(turn, { held: true, tail: 0, stage: 'talking', words: null }); }
      return done();
    },
    release() { if (turn?.held) turn.tail = T.tail; return done(); },

    // Typed words are a turn that is over at once.
    typed() {
      if (turn) { act('drop', { id: turn.id }); turn = null; }
      if (asleep) { asleep = false; act('wake'); }
      stop(); calm();
      last = { id: ++ids, voiced: 0 }; floor = 'asked'; askedAt = -Infinity;
      act('say', { id: ids });
      return done();
    },
    // Jarvis has something to say of its own accord. Its number, as an answer to nobody.
    announce() { last = null; floor = 'asked'; askedAt = -Infinity; return ++ids; },
    hush() { if (turn) { act('drop', { id: turn.id }); turn = null; } stop(); calm(); return done(); },
    listen(how) { mode = how; if (turn && !turn.held) drop(); calm(); return done(); },
    sleep(yes) { asleep = yes; if (turn && !turn.held) drop(); calm(); return done(); },
  };
}
