/* main.js: what the TV does with a view. The server holds the whole game and sends all of it every
   time; nothing here remembers anything that the next view wouldn't say again. Each kind of stage
   has a function that can be called as often as you like: it puts things as they should be, and
   only what's different moves.                                                                  */
(function (root) {
'use strict';
var H = root.House, L = H.L, el = H.el, T = root.Theatre, P = root.Paper, CALM = H.calm;
var v = null, built = false, was = '', card, tale, plaque, lastTurn = -1, lastChange = 0;
var NUM = ['', 'one', 'two', 'three', 'four', 'five', 'six'];
function lit(cast) { return cast.filter(function (p) { return p.lit; })[0]; }
/* Somebody's phone has just told them something. Only that: what it was is theirs to say. */
function noticed(list) { return !list.length ? '' : list.length === v.cast.length && list.length > 1 ? 'You’ve all noticed something' : list.length === 1 || and(list).length < 18 ? and(list) + (list.length > 1 ? ' have' : ' has') + ' noticed something' : NUM[list.length].charAt(0).toUpperCase() + NUM[list.length].slice(1) + ' of you have noticed something'; }
function byName(n) { return v.cast.filter(function (p) { return p.name === n; })[0]; }
function and(list) { return list.length < 2 ? list[0] || '' : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1]; }
function key() { return v.turn + v.at; }

/* ---------- the board ---------- a narrator's line, or a playbill, never both */
function words() {
  tale = el('tale', L.words); tale.p = el('', tale, '', 'p');
  card = el('card', L.words); H.later(function () { var s = T.playbill(40, 812, 1460, 252, { seed: 105, ambient: '#b3a08f', rig: new T.Rig({ candles: H.ALL, y: 790 }) }).el; s.style.left = s.style.top = '-34px'; card.insertBefore(s, card.firstChild); });
  card.who = el('who', card); card.foot = el('foot', card); card.ask = el('ask', card); card.ask.p = el('', card.ask, '', 'p'); card.hand = el('hand', card); card.with = el('with', card);
  plaque = el('plaque none', L.words); plaque.appendChild(T.small(470, 54, function (p) { p.cut('M6 5 L464 4 L465 48 L5 49 Z', { fill: '#c9963c', lift: 3, over: 1 }); p.pin(18, 27, 4); p.pin(452, 27, 4); })); plaque.say = el('print', plaque);
}
/* sentences come in one by one, as they're said; the whole line is already laid out, so nothing jumps */
function speak(parts) {
  playbill(null); H.clear(tale.p); if (!parts) return;
  var spans = parts.map(function (t, i) { return el(i ? 'wait' : '', tale.p, t, 'span'); }); tale.style.opacity = 1;
  tale.p.style.maxWidth = tale.p.style.wordWrap = ''; H.fit(tale.p, 58, 34, 1400, 222); H.balance(tale.p); H.move(tale.p, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 260);
  return function (i) { if (spans[i]) spans[i].className = ''; };
}
/* o: who, way, ask, more (a second, quieter line), foot, own, dice, with */
function playbill(o) {
  if (v.paused) o = null; if (!o) { card.classList.remove('up'); card.sig = ''; return; }
  var sig = JSON.stringify([o.who, o.way, o.ask, o.own]); H.clear(tale.p); tale.halt = false;
  if (sig !== card.sig) {
    card.sig = sig; card.classList.toggle('own', !!o.own || !!o.dice && (o.ask || '').length > 70); card.classList.toggle('dicey', !!o.dice);
    H.clear(card.who); card.who.appendChild(document.createTextNode(o.who || '')); if (o.way) el('', card.who, o.way, 'span'); card.who.style.width = (o.foot ? 900 : o.dice ? 740 : 1364) + 'px'; H.fit(card.who, 44, 26);
    card.ask.p.textContent = o.ask || ''; if (o.more) el('more', card.ask.p, o.more); H.fit(card.ask.p, o.dice ? 46 : 54, 28, 0, 132);
    if (!o.dice) H.clear(card.hand);
    if (card.classList.contains('up')) H.move(card, [{ transform: 'rotate(-.5deg) scale(.985)' }, { transform: 'none' }], 240); else Sound.play('paper');
  }
  card.foot.textContent = o.foot || ''; H.fit(card.foot, 38, 20);
  if (o.dice) Dice.hand(card.hand, o.dice);
  if (card.with.textContent !== (o.with || '')) { card.with.textContent = o.with || ''; H.fit(card.with, 38, 18); if (o.with) H.move(card.with, [{ transform: 'translateX(40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], 300); }
  card.classList.add('up');
}

/* ---------- what has happened to whom, in time with the words ---------- */
var marks = { id: -1, list: [], done: 0 }, markTimers = [];
/* Which line a mark belongs to: "out cold" and "the end of" say so themselves; the rest are spread
   through the telling in the order they happened. */
function lineOf(m, i, t) {
  var n = t.lines.length, k; if (m.what === 'out' || m.what === 'gone') for (k = 0; k < n; k++) if (t.lines[k].text.indexOf(m.who) >= 0 && /out cold|the end of/.test(t.lines[k].text)) return k;
  return Math.min(n - 1, Math.round((i + 1) / (t.marks.length + 1) * (n - 1)));
}
function happen(m) { if (m.what === 'clock') tick(true); else Boxes.mark(m); }
function newMarks(t) {
  if (marks.id !== t.id) { flush(); marks = { id: t.id, list: [], done: 0 }; }
  if (t.marks && !marks.list.length) marks.list = t.marks.map(function (m, i) { var x = { m: m, at: lineOf(m, i, t) }; if (x.at < t.heard) x.done = true; return x; });
}
function pending() { return marks.list.some(function (x) { return !x.done; }); }
function play(i, secs) { marks.list.filter(function (x) { return !x.done && x.at <= i; }).forEach(function (x, k, all) { x.done = true; markTimers.push(setTimeout(function () { happen(x.m); }, secs * 1000 * (.35 + .5 * k / all.length))); }); }
function flush() { marks.list.forEach(function (x) { x.done = true; }); markTimers.forEach(clearTimeout); markTimers = []; if (built && v) { Boxes.settle(); tick(false); } }

/* ---------- the clock ---------- */
var clockAt = null;
function tick(event) {
  var c = v.clock; plaque.classList.toggle('none', !c); if (!c) { clockAt = null; H.clock(0, 0, true); return; }
  var first = clockAt === null; H.clock(c.size, c.at, first); if (!first && c.at === clockAt && plaque.say.textContent) return;
  clockAt = c.at; plaque.say.textContent = c.label.indexOf(c.name.split(' ').pop().replace(/s$/, '').toLowerCase()) >= 0 ? c.label.charAt(0).toUpperCase() + c.label.slice(1) : c.name + ': ' + c.label; H.fit(plaque.say, 32, 22);
  if (!first && !CALM) H.move(plaque, [{ transform: 'none' }, { transform: 'translate(-150px,-34px) scale(1.5)', offset: .18 }, { transform: 'translate(-150px,-34px) scale(1.5)', offset: .8 }, { transform: 'none' }], { duration: 3600, easing: 'ease-in-out' });
}

/* ---------- telling ---------- */
var show = { id: -1, opened: 0 }, waitTimer = 0, reader = Reader({
  show: function (parts, i, line) {
    endWait(); H.mention(line.text);
    if (show.quiet === i) return speak(null);      /* "Act One. The Rota." is on the curtain already */
    if (show.titled && i > 0 || show.titled && show.quiet !== 0) { show.titled = false; H.title(null); H.curtain('title', false); }
    return speak(parts);
  },
  line: function (i, secs) { play(i, secs); },
  heard: function (id, n) { Net.heard(id, n); },
  quick: function () { return v.extras.voice === 'quick'; },
  out: function (t) { if (t.waiting && !waitTimer && !Wait.on()) waitTimer = setTimeout(function () { waitTimer = 0; if (v && v.telling && v.telling.waiting) beginWait(); }, 1000); }
});
/* Whose idea it is and what they said goes up; under it, what the shadows are up to. */
function idea(caption) { var w = (v.telling && v.telling.waiting) || { name: '', text: '' }; playbill({ who: w.name + ' said', ask: /^[“"]/.test(w.text) ? w.text : '“' + w.text + '”', own: true, foot: caption || '' }); }
function beginWait() { idea(''); Wait.start({ cast: v.cast, goat: v.goat, say: function (c) { if (v.telling && v.telling.waiting) idea(c); } }); }
function endWait() { clearTimeout(waitTimer); waitTimer = 0; Wait.stop(); }

function telling(age) {
  var t = v.telling; newMarks(t); Dice.open() && !leaving && leaveDice();
  if (show.id !== t.id) {
    reader.stop(); reader.hold(false); show = { id: t.id, quiet: -1, titled: false }; endWait();      /* a title skipped early mustn't leave the next telling on hold */
    H.light(false); H.actor('friend', null); playbill(null);
    var fresh = t.title && t.heard === 0;
    if (fresh) {
      var only = t.lines.length === 1 && t.lines[0].text.indexOf(t.title.title) >= 0; show.quiet = only ? 0 : -1; show.titled = true;
      H.bills(null); speak(null); H.title(t.title); H.curtain('title', true); if (/^The end/.test(t.title.over)) Sound.play('clap', 1.2, 4); else Sound.play('hush', .3);
      reader.hold(true); setTimeout(function go() { if (show.id !== t.id) return; if (iron) return setTimeout(go, 700); reader.hold(false); if (!only) setTimeout(function () { if (show.id === t.id && show.titled) { show.titled = false; H.curtain('title', false); H.title(null); } }, 50); }, only ? 1100 : 3600);
    } else { H.title(null); H.curtain('title', false); }
    if (t.waiting && !t.lines.length) idea('');
  }
  if (!show.titled) H.bills(t.cards || null); if (t.cards) H.actor('lead', null);
  if (v.paused) reader.hold(true);
  if (!leaving) reader.tell(t);
}

/* ---------- somebody's moment, a vote, a question for everybody ---------- */
var asked = '';
function choosing() {
  var a = v.ask, k = key() + (a.question || ''); H.bills(null); if (asked !== k) reader.stop();      /* not for every vote that comes in: the question is still being asked */
  if (a.kind === 'spot') {
    var p = v.cast.filter(function (q) { return q.id === a.who.id; })[0] || a.who; H.actor('lead', p); H.actor('friend', null); H.light(true);
    if (a.thinking) playbill({ who: a.who.name + ' has an idea', ask: '“' + a.thinking + '”', own: true });
    else playbill({ who: 'It’s ' + a.who.name + '’s moment', way: (p.roleName || '') + ', ' + a.who.way, ask: a.question, foot: noticed(a.whispered) });
  } else {
    H.light(false); H.actor('lead', null); H.actor('friend', null); var left = a.waiting, here = v.cast.length;
    playbill({ who: a.kind === 'vote' ? 'A secret vote' : a.kind === 'all' ? 'Everybody at once' : 'On your phones', ask: a.question, foot: !left.length ? 'That’s everybody.' : left.length === here ? noticed(a.whispered) : left.length < 3 && and(left).length < 24 ? 'Still thinking: ' + and(left) : NUM[left.length] ? NUM[left.length][0].toUpperCase() + NUM[left.length].slice(1) + ' still thinking' : '' });
  }
  if (asked !== k) { asked = k; if (a.audio && !a.thinking) setTimeout(function () { if (v && v.at === 'choosing' && asked === k && v.ask.audio) reader.once(v.ask.audio, v.ask.question); }, 450); }
}
function helping() {
  var h = v.helping, p = lit(v.cast) || v.ask.who, friend = h.helper && byName(h.helper); reader.stop(); H.bills(null);
  H.actor('lead', p); H.light(true); H.actor('friend', friend && friend.id !== p.id ? friend : null);
  playbill({ who: p.name, way: p.roleName, ask: h.deed, dice: h.dice, with: [h.prop && 'with ' + h.prop, h.helper && (h.prop ? 'and ' : 'with ') + h.helper + '’s help', h.next && (Math.abs(h.next) === 1 ? '(one die ' : '(two dice ') + (h.next < 0 ? 'fewer' : 'more') + ', after that)'].filter(Boolean).join(' ') });
}
var leaving = false;
function rolling(age) { reader.stop(); leaving = false; H.bills(null); Dice.show(v.rolling, v.rolling.landed ? 1e5 : age, {      /* once they've landed, age counts from then */
    key: v.turnKey, turn: v.turn }); }
function leaveDice() { leaving = true; Dice.leave(function () { leaving = false; H.clear(card.hand); if (v && v.telling) reader.tell(v.telling); }); }

/* ---------- one person, in the light ---------- */
var night = {};
function confessing() {
  var c = v.confessing, p = byName(c.name); if (!c.question || night.text !== c.question) reader.stop(); H.bills(null); playbill(null); speak(null);
  if (!night.el) { night.el = true; el('pool', L.night); night.soul = el('soul', L.night); night.tell = el('tell print', L.night); night.p = el('', night.tell, '', 'p'); }
  if (night.who !== p.id) { night.who = p.id; H.clear(night.soul); Sound.play('hush'); H.later(function () { if (night.who !== p.id) return; var s = H.puppet(p.role, 960, 720, 1.9, new T.Rig({ candles: [{ x: 960, on: 1 }], y: 760 }), { look: .1, light: { ambient: '#9a8890', back: 'rgba(255,214,160,.4)', shadow: null } }); night.soul.appendChild(s.el); }, true); }
  var text = c.question || c.name + ' has something to tell you.'; if (night.text !== text) { night.text = text; night.p.textContent = text; H.fit(night.p, 76, 44, 1600, 230); H.move(night.p, [{ opacity: 0 }, { opacity: 1 }], 700); if (c.question) { asked = text; setTimeout(function () { if (v && v.confessing && v.confessing.audio && asked === text) reader.once(v.confessing.audio, text); }, 500); } }
  L.night.classList.add('up'); H.curtain('bows', true);
}

/* ---------- the curtain call ---------- */
var bow = { i: -1, t: 0 };
function bows() {
  var b = v.bows, list = b.people.map(function (p) { var s = byName(p.name) || {}; return { id: s.id || p.name, role: p.role }; }); reader.stop(); H.bills(null); H.actor('lead', null); H.actor('friend', null); H.light(false);
  H.curtain('bows', true); H.title({ over: 'The end', title: b.ending }, true); L.drop.classList.add('high'); H.line(list, { bow: true });
  if (bow.on !== v.turn) { bow.on = v.turn; H.clock(0, 0, true); clockAt = null; plaque.classList.add('none'); bow.i = -1; clearTimeout(bow.t); Sound.play('clap', .5, 6, 1.2); step(); }
  function step() {
    if (!v || !v.bows) return; bow.i = (bow.i + 1) % v.bows.people.length; var p = v.bows.people[bow.i], row = H.line(list, { bow: true });
    row.forEach(function (r, k) { r.el.classList.toggle('back', k !== bow.i); r.el.classList.toggle('fore', k === bow.i); });
    var r = row[bow.i]; if (r) H.move(r.in, [{ transform: 'none' }, { transform: 'scale(1.12)', offset: .3 }, { transform: 'scale(1.16,.96) rotate(' + (r.now < 770 ? 7 : -7) + 'deg)', offset: .5 }, { transform: 'scale(1.16,.96) rotate(' + (r.now < 770 ? 7 : -7) + 'deg)', offset: .68 }, { transform: 'scale(1.12)' }], 1700);
    playbill({ who: p.name, way: p.roleName, ask: p.title, more: p.line }); if (bow.i < v.bows.people.length) Sound.play('clap', .2, 2.6, .7);
    bow.t = setTimeout(step, 6500);
  }
}

/* ---------- before the show ---------- */
var foyer = {};
function lobby() {
  reader.stop(); H.bills(null); playbill(null); H.curtain('foyer', true); H.title(null); L.drop.classList.add('welcome'); H.actor('lead', null); H.light(false);
  if (foyer.code !== v.code) { foyer.code = v.code; sign(); }
  H.line(v.cast.filter(function (p) { return p.here; }));
  var n = v.cast.length, here = v.cast.filter(function (p) { return p.here; }).length, old = v.company && n;
  var first = v.cast.filter(function (p) { return p.here; })[0], picks = first ? first.name + ' picks the story.' : '', missing = v.cast.filter(function (p) { return !p.here; }).map(function (p) { return p.name; });
  var text = !n ? 'Take out your phone. There’s a part in it for you.' : !old && !here ? 'Everybody’s phone has wandered off. Open it again, and you’re back.' : old && !here ? 'Welcome back, ' + v.company + '. Take out your phones.' : old ? v.company + (missing.length ? ', all but ' + and(missing) + '. ' : '. All here. ') + picks : n === 1 ? v.cast[0].name + ' is here. Two is a company. Six is a crowd.' : n < 6 ? 'That’s ' + NUM[n] + ' of you. When everybody’s in, ' + picks : 'Six. That’s a full wagon. ' + picks;
  if (foyer.text !== text) { foyer.text = text; speak([text]); }
}
/* The house signs its own addresses, and a phone that has never been told so says something alarming. */
var WARN = location.protocol === 'https:' && 'Your phone may warn you about this address. It’s this house’s own, so carry on.';
function sign() {
  var d = H.drop().sign, c; H.clear(d); if (!v.code) return;
  if (!sign.art) { var o = { pins: true, nicks: false, ambient: '#eadbc6' }; o.seed = 77; sign.art = T.playbill(0, 0, 428, 476, o).el; o.seed = 78; sign.art2 = T.playbill(464, 0, 654, WARN ? 330 : 306, o).el; }
  d.appendChild(sign.art); d.appendChild(sign.art2);
  if (c = code()) d.appendChild(c);
  el('print point', d, 'Point your phone at this');
  el('print join', d, 'or type these four letters'); H.fit(el('show code', d, v.code), WARN ? 140 : 164, 90, 600); H.fit(el('print how', d, 'at ' + location.host + '/phone'), 38, 24, 590); if (WARN) { d.classList.add('wary'); el('print warn', d, WARN); } document.getElementById('early').textContent = v.code + '\n' + location.host;
}

function code() {
  var m; try { m = QR.encode(location.origin + '/' + v.code); } catch (e) { return null; }
  var n = m.length, px = Math.floor(720 / (n + 4)), c = P.canvas((n + 4) * px, (n + 4) * px), g = c.getContext('2d'), r, k; g.fillStyle = '#fbf0d6'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#240a12';
  for (r = 0; r < n; r++) for (k = 0; k < n; k++) if (m[r][k]) g.fillRect((k + 2) * px, (r + 2) * px, px, px);
  c.className = 'qr'; return c;
}
/* while everything's stopped, the way in hangs on the iron too */
function way() {
  if (way.code === v.code || !v.code) return; way.code = v.code;
  var d = way.el || (way.el = el('ironway', L.iron)), c = code(); H.clear(d); if (c) d.appendChild(c);
  el('print', d, 'Somebody new, or back?'); H.fit(el('show', d, v.code), 104, 60, 420); H.fit(el('print', d, 'at ' + location.host + '/phone'), 34, 22, 420);
}

/* ---------- a view ---------- */
var turnKey = 0, prevAt = '', heardAt = 0;      /* when this stage began, by our own clock */
function render(age) {
  if (!built || !v) return;
  if (v.at !== 'rolling' || prevAt !== 'rolling') turnKey++; v.turnKey = turnKey; prevAt = v.at;
  if (lastTurn !== v.turn || v.at !== was) lastChange = Date.now(); lastTurn = v.turn;
  /* put away what the last stage had out */
  if (v.at !== 'telling') { endWait(); if (show.titled) { show.titled = false; H.title(null); } if (marks.list.length) flush(); show.id = -1; H.curtain('title', false); }
  if (v.at !== 'rolling' && v.at !== 'telling' && Dice.open() && !leaving) leaveDice();
  if (v.at !== 'confessing' && night.who) { night.who = null; night.text = ''; L.night.classList.remove('up'); }
  if (v.at !== 'bows' && v.at !== 'confessing') H.curtain('bows', false);
  document.body.classList.toggle('bowing', v.at === 'bows');
  if (v.at !== 'bows') { clearTimeout(bow.t); bow.on = null; L.drop.classList.remove('high'); }
  if (v.at !== 'foyer') { L.drop.classList.remove('welcome'); H.curtain('foyer', false); foyer.text = ''; }
  if (v.at !== 'foyer' && v.at !== 'bows') H.line([]);
  if (v.at === 'foyer') { H.scene(null); H.actor('lead', null); }
  else if (v.scene && !(v.telling && v.telling.title && v.telling.lines.length === 1)) H.scene({ id: v.scene.id, picture: v.scene.picture, place: v.act ? v.scene.place : '' });
  if (v.scene && v.scene.next) H.ahead(v.scene.next);
  crest(v.company || '');
  if (v.telling) newMarks(v.telling); Boxes.set(v.cast, { hold: pending(), whispered: v.ask && v.ask.whispered }); if (!pending() && v.at !== 'bows') tick(false);
  was = v.at; pause(v.paused);
  if (v.at === 'foyer') lobby(); else if (v.at === 'telling') telling(age); else if (v.at === 'choosing') choosing(); else if (v.at === 'helping') helping(); else if (v.at === 'rolling') rolling(age); else if (v.at === 'confessing') confessing(); else if (v.at === 'bows') bows();
  if (v.paused && !tale.halt) { tale.halt = true; speak([v.again ? 'Welcome back' + (v.company ? ', ' + v.company : '') + '. Take out your phones.' : 'We’ve stopped for a bit. Anybody’s phone can carry on.']); } else if (!v.paused) tale.halt = false; 
}
var crestEl; function crest(name) { if (!crestEl) crestEl = el('crest show', L.front); if (crestEl.textContent === name) return; crestEl.textContent = name; H.fit(crestEl, 21, 11); crestEl.style.opacity = crestEl.scrollWidth > crestEl.clientWidth + 1 ? 0 : 1; }   /* a ribbon that can't hold the name stays plain */
var iron = false;
function pause(on) { on = !!on; if (on) { H.iron(v.again ? 'WHERE WERE WE?' : 'SAFETY CURTAIN', v.again ? 'Everybody in? Any phone can carry on.' : 'Back in a moment.'); way(); } if (on !== iron) { iron = on; L.iron.classList.toggle('down', on); Sound.play('iron'); if (on) reader.hold(true); else foyer.text = ''; } if (!on && !(show.titled)) reader.hold(false); }

/* ---------- sound, a lost line, a long quiet ---------- */
var askSound, lost;
function askForSound() {
  if (!Sound.able() || Sound.ready()) return; askSound = el('sound print', L.notes, 'Click once, or press OK, for the sound'); setTimeout(function () { if (!Sound.ready()) askSound.classList.add('up'); }, 900);
  function off() { askSound.classList.remove('up'); } Sound.whenReady(function () { off(); document.body.classList.add('heard'); if (v && v.telling && v.at === 'telling') reader.tell(v.telling); }); setTimeout(function () { if (v && v.at !== 'foyer') off(); }, 14000);
}
setInterval(function () { if (!v || document.hidden || v.paused || v.at === 'rolling' || v.at === 'confessing' || Wait.on()) return; if (Date.now() - lastChange > (v.ask && v.ask.thinking ? 5000 : 16000)) { lastChange = Date.now() - 4000 - Math.random() * 5000; H.fidget(v.at === 'bows'); } }, 2000);

function awake() { try { if (navigator.wakeLock) navigator.wakeLock.request('screen').catch(function () {}); } catch (e) { /* most TVs don't sleep anyway */ } }
addEventListener('pointerdown', awake); document.addEventListener('visibilitychange', function () { if (!document.hidden) awake(); });

Net.open({
  view: function (now, age) { var first = !v; v = now; heardAt = Date.now() - age; if (first && v.at === 'foyer') document.getElementById('early').textContent = v.code + '\n' + location.host; render(age); },
  fx: function (m) { if (built) H.throwing(m.fx); },
  lost: function (yes) { if (!lost) { lost = el('lost', L.notes); el('print', lost, 'We’ve lost the thread for a moment. It comes back by itself.', 'p'); } void lost.offsetWidth; lost.classList.toggle('up', yes); }
});

var fonts = document.fonts ? Promise.all([document.fonts.load('900 20px Besley'), document.fonts.load('600 20px Caslon'), document.fonts.load('700 20px Caslon')]) : Promise.resolve();
function begin() {
  H.build(function () {
    words(); built = true; Dice.prepare(); if (v) render(Date.now() - heardAt);
    document.getElementById('house').classList.add('up'); document.getElementById('early').classList.add('off'); document.body.setAttribute('data-ready', '1'); askForSound();
    H.rest(); H.later(function () { Wait.ready(v ? v.cast : [], v && v.goat); });
  });
}
H.scale(); fonts.then(begin, begin);
root.Table = { view: function () { return v; }, set: function (now, age) { v = now; render(age || 0); } };      /* for whoever is looking in from the console */
})(window);
