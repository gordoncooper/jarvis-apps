/* say.js: reads a telling aloud, one line at a time, at the pace of the voice, and tells the server
   after each. The server may know that somebody has skipped ahead, or send more lines while we read
   (the storyteller writes as we go), so it is always given the newest telling and carries on.

     var r = Reader({ show, heard, out, line });  r.tell(v.telling);  r.hold(true);  r.stop();
     show(parts, i, line)    put these sentences up; later() brings in the next one
     heard(id, n)            line n is finished
     line(i, seconds)        line i has just begun and will take this long
     out(telling)            nothing left to read                                             */
(function (root) {
'use strict';
var PATIENCE = 1500;                       /* how long a clip may keep the room waiting */

/* A line is one or two sentences. They're shown as they're said, so that the eye doesn't get to the
   joke first. */
function sentences(text) {
  var bits = text.match(/[^.!?…]+[.!?…]+[”’")\]]*\s*|[^.!?…]+$/g) || [text], out = [];
  bits.forEach(function (b) { var last = out[out.length - 1]; if (last !== undefined && (/\b(Mr|Mrs|Dr|St)\.\s*$/.test(last) || last.split('“').length > last.split('”').length || last.trim().length < 4 || !/^[“‘"(]?[A-ZÀ-ÞА-Я\d]/.test(b))) out[out.length - 1] += b; else out.push(b); });
  return out;
}
function length(text) { return 1.2 + .36 * text.split(/\s+/).length; }

function Reader(o) {
  var id = -1, at = 0, t = null, busy = null, held = false, gap = 0, breath = false, timers = [];
  function later(f, ms) { timers.push(setTimeout(f, ms)); }
  function drop() { busy = null; timers.forEach(clearTimeout); timers = []; Sound.hushVoice(); }
  function go() {
    if (busy || held || breath || !t) return;
    var line = t.lines[at];
    if (!line) return o.out(t);
    var me = busy = { i: at }, started = false;
    [1, 2].forEach(function (n) { var next = t.lines[at + n]; if (next) Sound.clip(next.audio); });
    function begin(clip) {
      if (busy !== me || started) return; started = true;
      var parts = sentences(line.text), secs = clip ? clip.duration : length(line.text), all = line.text.length, said = 0;
      var shown = o.show(parts, me.i, line);
      parts.forEach(function (p, i) { if (i) later(function () { shown && shown(i); }, Math.max(0, said / all * secs * 1000 - 60)); said += p.length; });
      o.line && o.line(me.i, secs);
      if (clip) { Sound.speak(clip, end); later(end, secs * 1000 + 1500); } else later(end, secs * 1000);
    }
    function end() { if (busy !== me) return; drop(); at = me.i + 1; breath = true; gap = setTimeout(function () { breath = false; go(); }, clipped ? 280 : 60); o.heard(id, at); }
    var clipped = !!line.audio && Sound.ready();
    if (!clipped) return begin(null);
    Sound.clip(line.audio).then(function (b) { begin(b); });
    later(function () { begin(null); }, PATIENCE);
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
    once: function (url, done) { if (!url || !Sound.ready()) return; var me = {}; busy = busy || me; if (busy !== me) return; Sound.clip(url).then(function (b) { if (busy !== me) return; if (!b) { busy = null; return; } Sound.speak(b, function () { if (busy === me) busy = null; done && done(); }); }); }
  };
}
root.Reader = Reader; root.Reader.sentences = sentences;
})(window);
