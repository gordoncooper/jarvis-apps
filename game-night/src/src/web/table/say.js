/* say.js: reads a telling aloud, one line at a time, at the pace of the voice, and tells the server
   after each. The server may know that somebody has skipped ahead, or send more lines while we read
   (the storyteller writes as we go), so it is always given the newest telling and carries on.

     var r = Reader({ show, heard, out, line });  r.tell(v.telling);  r.hold(true);  r.stop();
     show(parts, i, line)    put these sentences up; later() brings in the next one
     heard(id, n)            line n is finished
     line(i, seconds)        line i has just begun and will take this long
     quick()                 whether the voice is one that gets round to every line
     out(telling)            nothing left to read                                             */
(function (root) {
'use strict';
var PATIENCE = 1500, QUICK = 4000;         /* how long a clip may keep the room waiting, and a quick voice's */

/* A line is one or two sentences. They're shown as they're said, so that the eye doesn't get to the
   joke first. */
function sentences(text) {
  var bits = text.match(/[^.!?…]+[.!?…]+[”’")\]]*\s*|[^.!?…]+$/g) || [text], out = [];
  bits.forEach(function (b) { var last = out[out.length - 1]; if (last !== undefined && (/\b(Mr|Mrs|Dr|St)\.\s*$/.test(last) || last.split('“').length > last.split('”').length || last.trim().length < 4 || !/^[“‘"(]?[A-ZÀ-ÞА-Я\d]/.test(b))) out[out.length - 1] += b; else out.push(b); });
  return out;
}
function length(text) { return 1.2 + .36 * text.split(/\s+/).length; }

function Reader(o) {
  var id = -1, at = 0, t = null, busy = null, held = false, gap = 0, breath = false, timers = [], letter = .065;      /* seconds a letter takes this voice */
  function later(f, ms) { timers.push(setTimeout(f, ms)); }
  function drop() { busy = null; timers.forEach(clearTimeout); timers = []; Sound.hushVoice(); }
  function go() {
    if (busy || held || breath || !t) return;
    var line = t.lines[at];
    if (!line) return o.out(t);
    var me = busy = { i: at }, started = false, clipped = !!line.audio && Sound.ready(), from = Date.now();
    [1, 2].forEach(function (n) { var next = t.lines[at + n]; if (next) Sound.clip(next.audio); });
    function begin(clip) {
      if (busy !== me || started) return; started = true;
      var parts = sentences(line.text), shown = o.show(parts, me.i, line);
      o.line && o.line(me.i, clip ? long(clip, line.text) : length(line.text));
      if (clip) Sound.speak(clip);
      follow(me, clip, line.text, parts, shown, end);
    }
    function end() { drop(); at = me.i + 1; breath = true; gap = setTimeout(function () { breath = false; go(); }, clipped ? 280 : 60); o.heard(id, at); }
    if (!clipped) return begin(null);
    Sound.clip(line.audio).then(begin);
    (function wait() { if (busy !== me || started) return; if (Date.now() - from >= (o.quick() ? QUICK : PATIENCE)) begin(null); else later(wait, 100); })();
  }
  /* How long a line will be: nobody knows until all of it has come, only how long such a line takes. */
  function long(clip, text) { return clip.whole ? clip.secs : Math.max(clip.secs, text.length * letter); }
  /* Where a sentence begins that should begin about there: after the longest pause nearby. Nobody knows yet
     when that part of the line hasn't come. */
  function start(clip, guess, last) {
    var best = clip.whole || clip.secs > guess + 1.2 ? guess : Infinity, most = 0;
    if (best === guess) clip.pauses.forEach(function (p) { var n = p[1] - p[0] - .25 * Math.abs((p[0] + p[1]) / 2 - guess); if (p[0] > last && Math.abs(p[0] - guess) < 1.2 && n > most) { most = n; best = p[1]; } });
    return best;
  }
  /* Keeps the words in step with what's heard, and sees the line out. When the sound gives out in the
     middle, the rest of it goes on as a line that never had any. */
  function follow(me, clip, text, parts, shown, done) {
    var n = 1, before = parts[0].length, last = 0, from = Date.now(), got = 0, moved = from, whole = length(text);
    (function look() {
      if (busy !== me) return;
      var now = Date.now(), secs = clip ? long(clip, text) : whole, is = clip ? Sound.said() : (now - from) / 1000, next;
      if (is > got) { got = is; moved = now; }
      if (clip && !(clip.whole && is >= secs - .01) && now - moved > PATIENCE) { Sound.hushVoice(); from = now - is / secs * whole * 1000; clip = null; return look(); }
      for (; n < parts.length; n++) {
        next = before / text.length * secs; if (clip) next = start(clip, next, last);
        if (is < next - .06) break;
        last = next; before += parts[n].length; shown && shown(n);
      }
      if (is < secs - .01 || clip && !clip.whole) return later(look, Math.max(15, Math.min(100, (secs - is) * 1000)));
      if (clip) letter += .5 * (secs / text.length - letter);
      done();
    })();
  }
  return {
    tell: function (now) {
      if (now.id !== id) { drop(); id = now.id; at = now.heard; }
      else if (now.heard > at) { drop(); at = now.heard; }     /* somebody on the sofa has heard enough */
      t = now; go();
    },
    hold: function (yes) { if (held === yes) return; held = yes; if (yes) drop(); else go(); },
    stop: function () { drop(); clearTimeout(gap); breath = false; t = null; id = -1; },
    idle: function () { return !busy; },
    /* one sentence outside any telling: a question, said once */
    once: function (url, text) { if (!url || !Sound.ready() || busy) return; var me = busy = {}; Sound.clip(url).then(function (clip) { if (busy !== me) return; if (!clip) return drop(); Sound.speak(clip); follow(me, clip, text, [text], null, drop); }); }
  };
}
root.Reader = Reader; root.Reader.sentences = sentences;
})(window);
