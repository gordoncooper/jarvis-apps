/* main.js: holds what this phone knows, draws it, and does what a thumb asks. The server's view is
   the truth; everything in U is only this phone's own (which page is open, what's half typed). */
(() => {
'use strict'
const $ = id => document.getElementById(id)
const U = {
  view: null, door: null, shelf: null, lost: false, nowhere: '', away: false, code: Net.code,
  typing: false, draft: Keep.now('draft'), about: Keep.now('about'), last: '', sheet: null, envelope: null, reading: null,
  pick: {}, given: null, wants: null, sure: null, night: false, hint: '', wide: 0, landed: 0,
  since: () => Date.now() - U.landed,
  words(k, v) { if (v === undefined) return Keep.now(`w:${k}`); Keep.now(`w:${k}`, v) },
}
let shown = '', gap = -1, noteTimer = 0, moreTimer = 0

/* ---------------------------------------------------------------- drawing */

function paint() {
  U.wide = Math.min(520, document.documentElement.clientWidth)
  const p = Screens.page(U)
  document.body.className = p.light
  $('app').dataset.light = p.light
  View.draw($('top'), p.top ? [p.top] : [])
  View.draw($('body'), p.body)
  View.draw($('dock'), p.dock ? [p.dock] : [])
  View.draw($('sheet'), Screens.sheet(U))
  View.draw($('letters'), Screens.letters(U))
  set(p)
  fit()
  const key = `${p.kind || (U.door ? 'door' : U.away ? 'away' : 'code')}|${U.typing}|${U.view && U.view.prompt ? U.view.prompt.question : ''}`
  if (key !== shown) { shown = key; $('body').scrollTop = 0; $('dock').classList.remove('further'); settle() }
  /* Once everything that slides in has arrived. */
  clearTimeout(moreTimer); moreTimer = setTimeout(more, 450)
}
/* On a small phone the last choice can be below the edge. Say that there's more. */
function more() { const b = $('body'); $('dock').classList.toggle('further', b.scrollHeight - b.clientHeight - b.scrollTop > 24 && !b.querySelector('.stay, .tray')) }
$('body').addEventListener('scroll', more, { passive: true })
/* The gap in the flats takes whatever room the words can spare. */
function set(p) {
  const h = innerHeight, room = !p.folk || U.typing || h < 600 ? [0] : h < 720 ? [84, 0] : [124, 84, 0], body = $('body')
  let g = 0
  for (g of room) { $('app').style.setProperty('--gap', `${g}px`); if (body.scrollHeight <= body.clientHeight + 2) break }
  const top = Math.round($('folk').getBoundingClientRect().top), box = $('set'), key = `${U.wide}|${h}|${top}|${g}`
  if (key !== gap) {
    gap = key
    const flat = Cut.wings(U.wide, h, top, g), kids = []
    if (g) { const s = Cut.stage(U.wide, g); s.className = 'slice'; s.style.top = `${top}px`; kids.push(s) }
    let men = box.men
    if (!men) { men = box.men = document.createElement('div'); men.className = 'men'; men.kids = [] }
    men.style.top = `${top}px`; men.style.height = `${g}px`; men.style.setProperty('--s', (g / 156).toFixed(2))
    flat.className = 'flat'
    box.textContent = ''
    box.append(...kids, men, flat)
  }
  View.draw(box.men, g ? p.folk : [])
}
/* Names and letters come in every length; the type gives way before the page does. */
function fit() {
  for (const el of document.querySelectorAll('[data-fit]')) {
    el.style.fontSize = ''
    const letter = el.classList.contains('letter'), box = letter ? el : el.parentElement
    let size = parseFloat(getComputedStyle(el).fontSize)
    const least = Number(el.dataset.fit)
    while (size > least && (letter ? el.scrollHeight > el.clientHeight + 2 || el.offsetTop < 8 : box.scrollWidth > box.clientWidth + 1)) el.style.fontSize = `${--size}px`
  }
}
/* A new screen: whoever is listening instead of looking hears it, unless they're in the middle of typing. */
function settle() {
  const v = U.view
  if (v) $('said').textContent = Screens.said(v)
  const on = document.activeElement
  if (on && /INPUT|TEXTAREA/.test(on.tagName)) return
  const t = document.querySelector('#body [data-title]')
  if (t) t.focus({ preventScroll: true })
}
function say(text, ms) {
  $('note').textContent = text
  $('note').classList.add('on')
  clearTimeout(noteTimer)
  noteTimer = setTimeout(() => $('note').classList.remove('on'), ms || 2600)
}

/* ---------------------------------------------------------------- what the server says */

function got(m) {
  if (m.t === 'say') { T.flight = null; say(m.text); return paint() }
  if (m.t === 'nowhere') { U.nowhere = Net.code; U.view = U.door = null; Net.hang(); if (location.pathname !== '/phone') history.replaceState(null, '', '/phone'); return paint() }
  if (m.t === 'door') { Object.assign(U, { door: m.v, view: null, nowhere: '', sheet: null, envelope: null, reading: null }); T.flight = null; Feel.awake(false); return paint() }
  if (m.t !== 'view') return
  const was = U.view, v = m.v, k = Screens.kind(v), old = was && Screens.kind(was)
  U.view = v; U.door = null; U.nowhere = ''; U.code = Net.code
  if (m.shelf) U.shelf = m.shelf
  if (T.flight && !(T.flight.still && T.flight.still(v))) T.flight = null
  if (v.at !== 'foyer') { U.night = false; if (U.sheet === 'parts' || U.sheet === 'voices') U.sheet = null }
  Feel.awake(v.at !== 'foyer' && !v.paused)

  /* A half-typed idea outlives every view that comes while the question is still the same. */
  if (k === 'thinking') { U.last = U.last || U.draft; T.draft('') }
  if (k !== 'moment') U.typing = false
  else if (U.about !== v.prompt.question) { U.about = v.prompt.question; Keep.now('about', U.about); if (U.draft) { U.draft = ''; Keep.now('draft', '') } U.typing = false; U.last = '' }
  if (k === 'landed' && (old !== 'landed' || was.turn !== v.turn)) U.landed = Date.now()
  if (k !== 'ready') U.hint = ''

  post(v)
  if (was && was.at !== 'foyer') {
    if (v.me.hearts < was.me.hearts) { Feel.buzz('hurt'); setTimeout(() => { const el = document.querySelector(`.tokens .h${v.me.hearts}`); if (el) el.classList.add('hurt') }, 30) }
    else if (v.me.hearts > was.me.hearts || v.me.props.length > was.me.props.length) Feel.buzz('good')
  }
  if (k !== old && was) { if (k === 'moment' || k === 'confess') Feel.buzz('moment'); else if (Screens.light(v) === 'bright') Feel.buzz('tap'); else if (k === 'friend') Feel.buzz('friend') }
  paint()
}
/* A whisper or a secret this phone hasn't shown yet comes in an envelope of its own. */
function post(v) {
  const fresh = (kind, text) => text && Keep.now(`seen:${kind}`) !== text
  if (U.envelope && U.envelope.kind === 'whisper' && v.note !== U.envelope.text) U.envelope = null
  if (U.typing || v.paused || v.at === 'bows' || v.at === 'confessing') return
  const kind = fresh('whisper', v.note) ? 'whisper' : fresh('secret', v.secret) ? 'secret' : ''
  if (!kind || U.envelope && U.envelope.kind === kind) return
  U.envelope = { kind, text: kind === 'whisper' ? v.note : v.secret }
  Feel.buzz('whisper')
}

/* ---------------------------------------------------------------- what a thumb asks */

Object.assign(T, {
  flight: null,
  /* One tap, once: the page answers at once, and nothing more goes until the server has. */
  act(a, mark, still) {
    if (T.flight) return
    if (!Net.send({ t: 'act', a })) return say('Not connected just now. Give it a second.')
    const f = T.flight = { mark, still }
    Feel.buzz('tap')
    setTimeout(() => { if (T.flight === f) { T.flight = null; paint() } }, 2500)
    paint()
  },
  ask(o, mark) { if (T.flight) return; if (!Net.send(o)) return say('Not connected just now. Give it a second.'); const f = T.flight = { mark }; setTimeout(() => { if (T.flight === f) { T.flight = null; paint() } }, 2500); paint() },
  set(more) { Object.assign(U, more); paint() },
  open(which) { U.sheet = which; U.sure = null; U.wants = null; paint(); const t = document.querySelector(which ? '#sheet [data-title]' : '#body [data-title]'); if (t) t.focus({ preventScroll: true }) },

  type(yes) { U.typing = yes; paint(); if (!yes) settle() },
  draft(text) { U.draft = text; Keep.now('draft', text); const b = document.querySelector('.idea [type=submit]'); if (b) b.setAttribute('aria-disabled', String(!text.trim())) },
  idea() {
    const text = U.draft.trim()
    if (!text) return
    U.last = text
    T.act({ do: 'idea', text, turn: U.view.turn }, 'idea')
  },
  answer(q, text) {
    const v = U.view, said = text.trim()
    if (!v.prompt) return
    /* The server would take the dots off, and be left with nothing. */
    if (!said.replace(/[\s"“”.,;:]+/g, '')) return say('Put it in words. Any will do.')
    if (!U.given || U.given.turn !== v.turn) U.given = { turn: v.turn, said: {} }
    U.given.said[q.as] = said; U.words(q.as, '')
    if (v.prompt.questions.every(x => U.given.said[x.as] !== undefined)) { const a = { do: 'answer', turn: v.turn, answers: U.given.said }; U.given.redo = false; if (document.activeElement) document.activeElement.blur(); return T.act(a, 'answer', w => w.turn === v.turn && w.prompt && w.prompt.questions && !w.prompt.answered) }
    shown = ''; paint()
  },
  redo() { const g = U.given; U.given = { turn: U.view.turn, said: {}, was: g ? g.said : {}, redo: true }; paint() },

  goodnight(night) { U.night = night; T.act({ do: 'goodnight' }, 'goodnight', w => w.at === 'bows') },
  begin(adventure, tone) { T.ask({ t: 'begin', adventure, tone }, 'begin') },
  wake(f) { T.act({ do: 'wake', friend: f.id }, `wake${f.id}`) },
  sure(id) { U.sure = { id, at: Date.now() }; paint() },
  stop() { U.sheet = null; T.ask({ t: 'stop' }, 'stop') },
  fresh() { U.sheet = null; T.ask({ t: 'fresh' }, 'fresh') },
  forget() { U.sheet = null; T.ask({ t: 'forget' }, 'forget') },
  leave() { U.sheet = null; Net.send({ t: 'act', a: { do: 'leave' } }); U.away = true; Feel.awake(false); setTimeout(() => { if (U.away) Net.hang() }, 200); paint() },
  comeBack() { U.away = false; U.view = null; Net.go(); paint() },

  named() { if (U.wants) paint() },
  join(role) {
    const name = (T.nameBox && T.nameBox.isConnected ? T.nameBox.value : '').trim()
    if (!name) { U.wants = role; paint(); T.nameBox.focus(); T.nameBox.scrollIntoView({ block: 'center' }); return }
    Keep.set('game-night.name', name)
    U.wants = null; U.sheet = null
    if (document.activeElement) document.activeElement.blur()
    T.ask({ t: 'join', name, role }, `join${role}`)
  },
  claim(pid) { T.ask({ t: 'claim', pid }, `claim${pid}`) },
  carry(id) { T.ask({ t: 'open', id }, `open${id}`) },
  hear(id) {
    U.hearing = id; paint()
    Feel.hear(`/voice?id=${encodeURIComponent(id)}`).catch(() => say('Not a sound from that one. Try another.')).then(() => { if (U.hearing === id) { U.hearing = null; paint() } })
  },
  code(input) {
    const code = input.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
    if (input.value !== code) input.value = code
    if (code.length < 4) return
    input.blur(); input.value = ''; U.nowhere = ''; U.code = code
    history.replaceState(null, '', `/${code}`)
    Net.go(code); paint()
  },

  tuck() { const e = U.envelope; if (e) Keep.now(`seen:${e.kind}`, e.text); U.envelope = null; U.reading = null; if (U.view) post(U.view); paint() },
  /* Read while a thumb is on it. Somebody using a screen reader taps instead, and gets it for ten seconds. */
  holder(el, which) {
    let at = 0, by = 0
    const show = () => { at = Date.now(); U.reading = which; paint() }
    const hide = () => {
      if (!at) return
      const read = Date.now() - at
      at = 0; U.reading = null
      if (which === 'new' && U.envelope && read > 700) return T.tuck()
      if (which === 'all' && U.view && U.view.note) Keep.now('seen:whisper', U.view.note)
      paint()
    }
    el.addEventListener('pointerdown', e => { by = Date.now(); try { el.setPointerCapture(e.pointerId) } catch { /* gone already */ } show() })
    for (const e of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(e, hide)
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('click', () => { if (Date.now() - by < 1500 || at) return; show(); setTimeout(hide, 10000) })
    addEventListener('blur', hide)
  },
  shaker(el) {
    let at = 0, by = 0, timer = 0
    const stop = () => { clearInterval(timer); el.classList.remove('shaking'); Feel.still(); const t = at; at = 0; return t ? Date.now() - t : 0 }
    const roll = () => { Feel.buzz('roll'); T.act({ do: 'roll', turn: U.view.turn }, 'roll') }
    el.addEventListener('pointerdown', e => { by = at = Date.now(); try { el.setPointerCapture(e.pointerId) } catch { /* gone already */ } el.classList.add('shaking'); Feel.buzz('shake'); timer = setInterval(() => Feel.buzz('shake'), 230) })
    el.addEventListener('pointerup', () => { const held = stop(); if (held > 280 || U.hint) roll(); else { U.hint = 'Keep hold of them. Then let go.'; paint() } })
    for (const e of ['pointercancel', 'lostpointercapture']) el.addEventListener(e, stop)
    el.addEventListener('contextmenu', e => e.preventDefault())
    el.addEventListener('click', () => { if (Date.now() - by > 1500) roll() })
  },
  thrower(el, what) {
    let last = 0
    const go = () => {
      if (Date.now() - last < 160 || !Net.send({ t: 'throw', what })) return
      last = Date.now()
      Feel.buzz('tap')
      const from = el.querySelector('.ic').getBoundingClientRect(), it = document.createElement('i')
      it.className = 'ic flying'
      it.style.backgroundImage = el.querySelector('.ic').style.backgroundImage
      it.style.left = `${from.left}px`; it.style.top = `${from.top}px`
      document.body.append(it)
      if (!it.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return it.remove()
      it.animate([{ transform: 'none' }, { transform: `translate(${(Math.random() - .5) * 90}px, ${-from.top - 120}px) rotate(${Math.random() < .5 ? -500 : 500}deg) scale(.7)` }], { duration: 430, easing: 'cubic-bezier(.3,.1,.7,1)' }).onfinish = () => it.remove()
    }
    el.addEventListener('pointerdown', e => { e.preventDefault(); go() })
    el.addEventListener('click', e => { if (e.detail === 0) go() })
  },
})
document.addEventListener('focusout', e => { if (U.wants && e.target === T.nameBox && e.target.value.trim()) setTimeout(() => { if (U.wants) T.join(U.wants) }, 30) })
document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (U.sheet) T.open(null); else if (U.typing) T.type(false) } })
let resizing = 0
addEventListener('resize', () => { cancelAnimationFrame(resizing); resizing = requestAnimationFrame(paint) })

const start = () => { paint(); Net.open({ got, lost(yes) { U.lost = yes; $('line').textContent = yes ? 'Finding the table again…' : ''; $('line').classList.toggle('on', yes && !!(U.view || U.door)); paint() } }) }
document.fonts.load('900 20px Besley').then(start, start)
})()
