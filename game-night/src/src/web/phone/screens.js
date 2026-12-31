/* screens.js: what the phone shows. Each screen is worked out from the last view the server sent,
   plus the few things only this phone knows (U: which page is open, what's half typed). Nothing here
   changes anything: taps go to T, which main.js fills in.

     Screens.kind(v)     which screen a view is: 'moment', 'ready', 'vote', 'calm' ...
     Screens.page(U)     everything on it, for View.draw
     Screens.said(v)     the same in a sentence, for somebody who's listening instead of looking  */
const T = {}
const Screens = (() => {
'use strict'
const WAY = { bold: 'Bold', sharp: 'Sharp', warm: 'Warm' }
/* The speech server's own voice, which needs no name to be asked for. */
const USUAL = { id: '', name: 'The usual voice' }
/* The door is sent all this for whoever is outside. Somebody already in, changing their mind, isn't. */
const PARTS = {
  lead: ['the Lead', 'bold', 'Always the hero, on stage.', 'a wooden sword', 'Big Entrance', 'One star before you’ve even thrown.'],
  stagehand: ['the Stagehand', 'bold', 'Holds the whole thing up, from behind.', 'forty feet of rope', 'Hold the Rope', 'Lend a die, and take the fall.'],
  understudy: ['the Understudy', 'sharp', 'Knows everybody’s part. Has never been asked.', 'a tin of false moustaches', 'I Know This Part', 'Good at anything, for one roll.'],
  conjuror: ['the Conjuror', 'sharp', 'It’s all done with something. Nobody’s sure what.', 'a pocketful of flash powder', 'Nothing Up My Sleeve', 'Turn one die over to a star.'],
  musician: ['the Musician', 'warm', 'Knows one good tune, and when to stop.', 'a wheezing squeezebox', 'From the Top', 'Every friend gets an encore.'],
  wardrobe: ['the Wardrobe', 'warm', 'Can turn curtains into a king. Has had to.', 'a trunkful of costumes', 'A Stitch in Time', 'Mend two hearts.'],
}
const NUMBER = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven']

const many = (n, one, more) => `${NUMBER[n] || n} ${n === 1 ? one : more || `${one}s`}`
const names = list => list.length < 2 ? list[0] || '' : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`
const bare = name => name.replace(/^(an?|the) /i, '')
const icon = (name, size, cls) => h('i', { icon: name, size, class: `ic ${cls || ''}`, 'aria-hidden': 'true' })
const button = (cls, paper, onclick, more, ...kids) => h('button', { type: 'button', class: cls, paper, onclick, ...more }, kids)
const pressed = mark => !!T.flight && T.flight.mark === mark
const dice = (n, size) => h('span', { class: 'dice', 'aria-hidden': 'true' }, Array.from({ length: n }, (_, i) => icon('star', size, i % 2 ? 'tilt' : '')))

/* ---------------------------------------------------------------- which screen */

function kind(v) {
  if (v.paused) return 'paused'
  const p = v.prompt, r = v.rolling
  if (v.at === 'choosing' && p) {
    if (p.kind === 'spot') return !p.options ? 'calm' : p.thinking ? 'thinking' : 'moment'
    if (p.kind === 'vote') return 'vote'
    if (p.kind === 'all') return p.options ? 'jobs' : 'calm'
    return p.questions && p.questions.length ? 'ask' : 'calm'
  }
  if (v.at === 'helping' && v.helping) return v.helping.mine ? 'ready' : 'friend'
  if (v.at === 'rolling' && r) return !r.landed ? 'look' : r.mine ? 'landed' : 'calm'
  if (v.at === 'confessing' && v.confessing) return v.confessing.mine ? 'confess' : 'calm'
  if (v.at === 'foyer' || v.at === 'bows') return v.at
  return 'calm'
}
const answered = v => v.prompt && (v.prompt.kind === 'ask' ? v.prompt.answered : v.prompt.chosen !== undefined)
/* bright: do something. warm: you could. calm: look up. */
function light(v) {
  const k = kind(v)
  if (k === 'moment' || k === 'ready' || k === 'confess' || k === 'bows' || k === 'thinking') return 'bright'
  if (k === 'landed') return v.rolling.mine.again || v.rolling.mine.star ? 'bright' : 'calm'
  if (k === 'vote' || k === 'jobs' || k === 'ask') return answered(v) ? 'warm' : 'bright'
  return k === 'foyer' || k === 'friend' || k === 'paused' ? 'warm' : 'calm'
}
const litOne = v => v.friends.find(f => f.lit) || (v.confessing && !v.confessing.mine && v.friends.find(f => f.name === v.confessing.name)) || undefined

/* ---------------------------------------------------------------- the top of the page */

function top(v) {
  const m = v.me
  return h('header', { class: 'top', key: 'top' },
    h('p', { class: 'who' }, h('b', { 'data-fit': '17' }, m.name), ' ', h('span', {}, m.roleName)),
    v.at === 'foyer' ? null : h('div', { class: 'tokens', role: 'img', 'aria-label': `${many(m.hearts, 'heart')} of three. ${many(m.encores, 'encore')}.` },
      h('span', {}, [0, 1, 2].map(i => icon(i < m.hearts ? 'heart' : 'hole', 25, `h${i} ${i < m.hearts ? 'full' : 'lost'}`))),
      h('span', {}, [0, 1, 2].slice(0, m.encores).map(i => h('i', { key: `r${i}`, icon: 'rose', size: 25, class: 'ic rose', 'aria-hidden': 'true' })))))
}
/* Through the gap in the flats: whoever this is about, in the light, and otherwise everybody. */
function folk(v) {
  const k = kind(v), one = k === 'calm' || k === 'friend' || k === 'look' ? litOne(v) : undefined
  const waiting = (k === 'vote' || k === 'jobs' || k === 'ask') && answered(v) ? v.prompt.waiting : undefined
  const list = one ? [one] : v.friends.filter(f => !waiting || waiting.includes(f.name)).slice(0, 5)
  const bright = one || light(v) !== 'calm', goat = !one && !waiting
  const all = [...list.map(f => ({ key: f.id, role: f.role, mood: f.gone ? 'ghost' : f.here && bright ? 'lit' : 'dim', out: f.out && !f.gone, away: !f.here })), ...(goat ? [{ key: 'goat', role: 'goat', mood: bright ? 'lit' : 'dim' }] : [])]
  const n = all.length, wide = Math.min(.125, .46 / Math.max(1, n - 1))
  return all.map((f, i) => h('div', { key: f.key, class: `one ${f.out ? 'out' : ''} ${f.away ? 'away' : ''} ${one ? 'alone' : ''}`, canvas: Cut.puppet(f.role, f.mood), style: `--x:${((n === 1 ? .5 : .5 - wide * (n - 1) / 2 + wide * i) * 100).toFixed(1)}%` }))
}

/* ---------------------------------------------------------------- the screens */

const title = (words, cls) => h('h1', { key: `t-${words}`, class: cls || '', tabindex: '-1', 'data-title': '' }, words)
const line = (words, cls) => words && h('p', { class: `line ${cls || ''}` }, words)
const low = (...kids) => h('div', { class: 'low', key: 'low' }, kids)

/* what the last thing that happened does to this roll: counted already, and nobody should have to guess */
const after = n => n ? h('p', { class: 'line why', key: 'next' }, `${Math.abs(n) === 1 ? 'One die' : 'Two dice'} ${n < 0 ? 'fewer' : 'more'}, after what just happened.`) : null

const SCREEN = {
  moment(v, U) {
    const p = v.prompt, m = v.me
    if (U.typing) return idea(v, U)
    return [title('It’s your moment.', 'now'), line(p.question, 'ask'), after(p.next),
      h('div', { class: `choices ${T.flight ? 'picked' : ''}`, key: 'choices' }, p.options.map((o, n) => choice(o, n, { on: pressed(`choose${o.i}`), good: o.way === m.way, tap: () => T.act({ do: 'choose', i: o.i, turn: v.turn }, `choose${o.i}`) })),
        p.own && button('choice own', 'own', () => T.type(true), { key: 'own' }, icon('scissors', 40), h('span', { class: 'say' }, U.draft ? 'Go on with my idea…' : 'Something else…')))]
  },
  thinking(v, U) {
    return [title('Hold that pose.', 'now'), line(v.prompt.question, 'ask'),
      U.last && h('blockquote', { paper: 'mine' }, h('p', {}, `“${U.last}”`)),
      low(h('p', { class: 'wait' }, h('span', { class: 'dots', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), ' The storyteller is thinking about it.'))]
  },
  ready(v, U) {
    const g = v.helping, m = v.me, props = m.props.filter(x => !x.used), before = m.role === 'lead' || m.role === 'understudy'
    const brought = props.find(x => x.id === g.prop)
    return [title('Get ready to roll.', 'now'),
      h('blockquote', { paper: 'mine' }, h('p', {}, g.deed)),
      h('p', { class: 'line who-helps', key: 'helper' }, g.helper ? [h('b', {}, g.helper), ' is helping. One more die.'] : v.friends.some(f => f.here && (f.gone || (!f.out && f.encores > 0))) ? 'A friend can lend a hand. Look round the room.' : 'Nobody can lend a hand just now.'), after(g.next),
      low(
        props.length > 0 && h('section', { class: 'props', key: 'props', 'aria-label': 'Props' },
          h('p', { class: `line ${brought ? 'loud' : ''}`, key: 'how' }, brought ? 'Now say out loud how it helps.' : 'Bring a prop, and roll one more.'),
          h('div', { class: `row n${Math.min(4, props.length)}` }, props.map((x, n) => prop(x, m.role, n, g.prop === x.id, () => T.act({ do: 'prop', prop: g.prop === x.id ? undefined : x.id, turn: v.turn }, `prop${x.id}`))))),
        before && m.knack.ready && button(`choice knack ${g.knack ? 'on' : ''}`, g.knack ? 'mine' : 'plain', () => T.act({ do: 'knack' }, 'knack', w => w.helping && w.helping.mine && w.helping.knack === g.knack), { key: 'knack', 'aria-pressed': String(!!g.knack) }, icon('mark', 34), h('span', { class: 'say' }, h('b', {}, m.knack.name), h('small', {}, m.knack.line))),
        shaker(v, U))]
  },
  friend(v) {
    const g = v.helping, m = v.me, cost = m.gone ? 'costs a ghost nothing' : 'costs you one encore'
    const why = g.helper ? (g.helper === m.name ? '' : `${g.helper} got there first.`) : m.out ? 'You’re out cold. Shout encouragement.' : !g.can.help && !g.can.rope ? 'You’ve no encores to spend. Shout encouragement.' : ''
    return [title(`${g.name}’s about to roll.`),
      h('blockquote', { paper: 'plain' }, h('p', {}, g.deed)),
      h('p', { class: 'line count', key: 'count' }, dice(g.dice, 30), h('span', {}, `${many(g.dice, 'die', 'dice')}${g.helper === m.name ? ', and one of them is yours.' : '.'}`)),
      low(line(why, 'why'),
        g.can.help && button('choice go', 'go', () => T.act({ do: 'help', turn: v.turn }, 'help', w => w.helping && w.helping.can.help), { key: 'help', 'aria-pressed': String(pressed('help')) }, icon('rose', 40), h('span', { class: 'say' }, h('b', {}, 'Lend a hand'), h('small', {}, `One more die. It ${cost}.`))),
        g.can.rope && button('choice go', 'other', () => T.act({ do: 'rope', turn: v.turn }, 'rope', w => w.helping && w.helping.can.rope), { key: 'rope', 'aria-pressed': String(pressed('rope')) }, icon('stagehand', 44), h('span', { class: 'say' }, h('b', {}, 'Hold the rope'), h('small', {}, `One more die. If ${g.name} gets hurt, it’s you who takes it.`))),
        throwing(), extras(v))]
  },
  look(v) {
    const one = litOne(v), mine = v.rolling.mine
    return [title(mine ? 'Look up!' : 'Look up.'), line(mine ? 'Your dice are on the TV.' : one ? `${one.name}’s dice are on the TV.` : 'The dice are on the TV.'), low(throwing())]
  },
  landed(v, U) {
    const r = v.rolling.mine, m = v.me, alone = m.lit, stars = r.dice.filter(d => d === 'star').length, goat = r.dice.includes('goat'), open = r.again || r.star
    const verdict = alone ? stars > 1 ? 'It works.' : stars ? 'It works, but it costs you.' : 'It goes wrong.' : stars ? 'You did your bit.' : 'Not one star.'
    return [title(open ? `${many(stars, 'star')}. ${verdict}` : verdict, open ? 'now' : ''),
      goat && line('The goat means mischief, and an encore for you.'),
      h('div', { class: 'thrown', key: 'thrown', role: 'img', 'aria-label': r.dice.join(', ') }, r.dice.map((d, i) => h('i', { key: `${i}${d}`, icon: d, size: 60, class: `ic ${i % 2 ? 'tilt' : ''}` }))),
      open ? low(
        h('div', { class: 'seconds', key: `s${v.turn}`, style: `--late:${-U.since()}ms`, 'aria-hidden': 'true' }, [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => h('i', { style: `--n:${i}` }))),
        r.again && button('choice go', 'go', () => T.act({ do: 'again', turn: v.turn }, 'again'), { key: 'again', 'aria-pressed': String(pressed('again')) }, icon('rose', 40), h('span', { class: 'say' }, h('b', {}, 'Roll the blanks again'), h('small', {}, `It costs one encore. You have ${m.encores}.`))),
        r.star && button('choice go', 'other', () => T.act({ do: 'star', turn: v.turn }, 'star'), { key: 'star', 'aria-pressed': String(pressed('star')) }, icon('conjuror', 44), h('span', { class: 'say' }, h('b', {}, 'Turn one over'), h('small', {}, 'Nothing up your sleeve. Once an act.'))),
        button('choice stand', 'quiet', () => T.act({ do: 'stand', turn: v.turn }, 'stand'), { key: 'stand', 'aria-pressed': String(pressed('stand')) }, h('span', { class: 'say' }, 'Let it stand')))
        : low(line('It stands. Back to the TV.'), throwing())]
  },
  vote(v) {
    const p = v.prompt, many4 = p.options.length > 4
    return [title(p.chosen === undefined ? 'Everybody votes.' : 'Your vote’s in.', p.chosen === undefined ? 'now' : ''), line(p.question, 'ask'),
      h('div', { class: `choices ${p.chosen !== undefined || T.flight ? 'picked' : ''} ${many4 && !p.options.some(o => o.hint || o.say.length > 24) ? 'two' : ''}`, key: 'choices' },
        p.options.map((o, n) => choice(o, n, { good: p.chosen === o.i, on: T.flight ? pressed(`vote${o.i}`) : p.chosen === o.i, vote: true, tap: () => T.act({ do: 'vote', i: o.i, turn: v.turn }, `vote${o.i}`) }))),
      waiting(v, 'Nobody sees who chose what.', 'You can still change your mind.')]
  },
  jobs(v, U) {
    const p = v.prompt, m = v.me, props = m.props.filter(x => !x.used), brought = U.prop && U.prop.turn === v.turn ? U.prop.id : undefined
    const send = (job, id) => T.act({ do: 'job', job, prop: id, turn: v.turn }, `job${job}`)
    return [title(p.chosen === undefined ? 'Everybody, all at once.' : 'You’re on it.', p.chosen === undefined ? 'now' : ''), line(p.question, 'ask'), after(p.next),
      h('div', { class: `choices ${p.chosen !== undefined || T.flight ? 'picked' : ''}`, key: 'choices' },
        p.options.map((o, n) => choice({ ...o, dice: o.dice + Number(!!brought) }, n, { good: o.way === m.way, on: T.flight ? pressed(`job${o.i}`) : p.chosen === o.i, tap: () => send(o.i, brought) }))),
      props.length > 0 && h('section', { class: 'props', key: 'props', 'aria-label': 'Props' },
        h('p', { class: `line ${brought ? 'loud' : ''}` }, brought ? 'Say out loud how it helps.' : 'Bring a prop, and roll one more.'),
        h('div', { class: `row n${Math.min(4, props.length)}` }, props.map((x, n) => prop(x, m.role, n, brought === x.id, () => { const id = brought === x.id ? undefined : x.id; T.set({ prop: { turn: v.turn, id } }); if (p.chosen !== undefined) send(p.chosen, id) })))),
      waiting(v)]
  },
  ask(v, U) {
    /* Said, but it never got there, or there was nothing in it: ask again, with what they said still in the box. */
    const again = U.given && !U.given.redo && !v.prompt.answered && !T.flight && v.prompt.questions.every(q => U.given.said[q.as] !== undefined)
    const p = v.prompt, given = U.given && U.given.turn === v.turn ? again ? { said: {}, was: U.given.said } : U.given : { said: {} }, left = p.questions.filter(q => given.said[q.as] === undefined)
    if ((p.answered && !given.redo) || !left.length) {
      const said = p.questions.map(q => given.said[q.as] || (given.was || {})[q.as]).filter(Boolean)
      return [title('That’ll do nicely.'), said.length > 0 && h('blockquote', { paper: 'plain' }, said.map(s => h('p', {}, `“${s}”`))),
        waiting(v), low(button('choice small', 'quiet', () => T.redo(), { key: 'redo' }, h('span', { class: 'say' }, 'Change what I said')), throwing())]
    }
    const q = left[0], n = p.questions.length - left.length + 1
    return [h('p', { class: 'line over', key: 'over' }, p.questions.length > 1 ? `Fill in the blank. ${n} of ${p.questions.length}.` : 'Fill in the blank.'), title(q.ask, 'now question'),
      low(h('form', { key: q.as, class: 'write', onsubmit: e => { e.preventDefault(); T.answer(q, e.target.elements.a.value) } },
        h('label', { class: 'strip', paper: 'strip' }, h('span', { class: 'sr' }, q.ask), h('input', { name: 'a', type: 'text', maxlength: '64', autocomplete: 'off', autocapitalize: q.writing === 'thing' ? 'none' : q.writing === 'name' ? 'words' : 'sentences', enterkeyhint: 'send', placeholder: q.hint, value: U.words(q.as) || (given.was || {})[q.as] || '', oninput: e => U.words(q.as, e.target.value) })),
        h('button', { type: 'submit', class: 'choice go center', paper: 'go' }, h('span', { class: 'say' }, 'Say it')),
        button('choice small center', 'quiet', () => T.answer(q, q.hint), {}, h('span', { class: 'say' }, `Can’t think? “${q.hint}”`))))]
  },
  confess(v) {
    const c = v.confessing
    return [title(c.asked ? 'Go on, then. Tell them.' : 'The light’s on you.', 'now'),
      h('blockquote', { paper: 'paper', class: 'mine-only' }, h('small', {}, 'What you’ve kept to yourself all evening:'), h('p', {}, v.secret)),
      low(c.asked
        ? [line('The question’s on the TV. Everybody’s looking at you.'), button('choice go center', 'go', () => T.act({ do: 'said' }, 'said', w => w.confessing && w.confessing.mine && w.confessing.asked), { key: 'said' }, h('span', { class: 'say' }, 'I’ve told them'))]
        : [line(`They’ll be shown this: “${c.question}”`),
          button('choice go', 'go', () => T.act({ do: 'confess', tell: true }, 'tell', w => w.confessing && w.confessing.mine && !w.confessing.asked), { key: 'tell' }, h('span', { class: 'say' }, h('b', {}, 'Ask me'), h('small', {}, 'It goes up on the TV. You tell them, out loud.'))),
          button('choice', 'quiet', () => T.act({ do: 'confess', tell: false }, 'keep', w => w.confessing && w.confessing.mine && !w.confessing.asked), { key: 'keep' }, h('span', { class: 'say' }, h('b', {}, 'Keep it'), h('small', {}, 'They’ll only know that you did.')))])]
  },
  bows(v, U) {
    const host = v.friends.find(f => f.here)
    return [h('p', { class: 'line over' }, 'From tonight you’re known as'), title(v.bows ? v.bows.title : 'Somebody', 'now legend'), line(v.bows && v.bows.line, 'ask'),
      low(throwing(), v.me.host
        ? [button('choice go center', 'go', () => T.goodnight(false), { key: 'more' }, h('span', { class: 'say' }, 'Another adventure')), button('choice center', 'quiet', () => T.goodnight(true), { key: 'night' }, h('span', { class: 'say' }, 'Good night'))]
        : line(host ? `Take a bow. ${host.name}’s phone says what’s next.` : 'Take a bow.'))]
  },
  paused(v) {
    const go = low(button('choice go center tall', 'go', () => T.act({ do: 'resume' }, 'resume', w => w.paused), { key: 'resume' }, h('span', { class: 'say' }, 'Carry on')))
    if (v.again) return [title('Now, where were we?', 'now'), chips(v), line(`${v.adventure}. The narrator remembers. Carry on when everybody’s in. Whoever isn’t here can walk in later.`), go]
    return [title('We’ve stopped for a bit.', 'now'), line('Nothing’s lost, and nothing’s moving. Put the kettle on.'), go]
  },
  calm(v, U) {
    const one = litOne(v), m = v.me, p = v.prompt
    let head = 'Eyes up.', sub = 'The story’s on the TV.'
    if (m.gone) { head = 'You’re a ghost.'; sub = 'You haunt the rest of the show. You can vote, pitch in, throw things, and lend a hand for nothing.' }
    else if (m.out) { head = 'You’re out cold.'; sub = 'You’re back next act, or as soon as a friend spends an encore to bring you round. You can still vote, and throw things.' }
    if (v.at === 'choosing' && p && p.kind === 'spot' && one) { head = `It’s ${one.name}’s moment.`; if (!m.out && !m.gone) sub = p.question }
    else if (v.at === 'choosing' && p) { if (!m.out && !m.gone) { head = 'You can sit this one out.'; sub = '' } sub = [sub, p.waiting.length ? `Waiting for ${names(p.waiting)}.` : ''].filter(Boolean).join(' ') }
    else if (v.at === 'rolling' && !m.out && !m.gone) { head = one ? `${one.name}’s dice are down.` : 'The dice are down.'; sub = 'It’s all on the TV.' }
    else if (v.at === 'confessing') { head = `The light’s on ${v.confessing.name}.`; sub = v.confessing.asked ? 'Listen to this.' : 'Everybody has kept something back tonight.' }
    const t = v.telling
    return [title(head), line(sub, 'ask'),
      t && U.missed && U.missed.id === t.id && h('p', { class: 'line missed', key: 'missed' }, U.missed.text),
      low(extras(v), throwing(), t && h('div', { class: 'pair', key: 'pair' },
        button('choice small center', 'quiet', () => T.set({ missed: U.missed && U.missed.id === t.id ? undefined : { id: t.id, text: v.last } }), { 'aria-pressed': String(!!(U.missed && U.missed.id === t.id)) }, h('span', { class: 'say' }, U.missed && U.missed.id === t.id ? 'Got it' : 'What was that?')),
        t.skipped ? h('p', { class: 'line skipped', key: 'skipped' }, 'One more of you to skip.') : button('choice small center', 'quiet', () => T.act({ do: 'skip', telling: t.id }, 'skip', w => w.telling && w.telling.id === t.id && !w.telling.skipped), { key: 'skip' }, h('span', { class: 'say' }, 'Skip this bit'))))]
  },
  foyer(v, U) {
    const s = U.shelf || { adventures: [], tones: [], done: [] }, host = v.me.host ? undefined : v.friends.find(f => f.here), last = s.done[s.done.length - 1]
    if (U.night) return [title('Good night.', 'now'), line(`${v.company || 'The company'} will keep. Same TV, same people, and it carries on from here.`, 'ask'), low(button('choice small center', 'quiet', () => T.set({ night: false }), {}, h('span', { class: 'say' }, 'Not yet. One more')))]
    if (!v.me.host) return [title(v.company || 'You’re in.'), chips(v),
      line(`${host ? host.name : 'Somebody'} is picking tonight’s adventure.`, 'ask'),
      low(h('div', { class: 'shelf', key: 'shelf' }, s.adventures.map(a => h('div', { class: 'book', key: a.id, paper: 'quiet' }, h('span', { class: 'pic', canvas: Cut.poster(a.id, 92, 76) }), h('span', { class: 'say' }, h('b', {}, a.title), h('small', {}, a.played ? `Played. ${a.tagline}` : a.tagline))))),
        line('Anybody else? Point a camera at the TV.', 'why'))]
    const pick = s.adventures.find(a => a.id === (U.pick || {}).adventure) || s.adventures.find(a => !a.played) || s.adventures[0], tone = s.tones.find(t => t.id === (U.pick || {}).tone) || s.tones[0]
    const alone = !v.friends.some(f => f.here)
    const roomy = innerHeight > 700 && v.friends.length < 4 && !last // the shelf has the picture too
    return [title(v.company || 'What’s on tonight?'), chips(v), last && last.title && line(`Last time: ${last.title}${last.ending ? `. ${last.ending}.` : '.'}`, 'why'),
      pick && low(
        s.adventures.length > 1 && h('div', { class: 'thumbs', key: 'thumbs', role: 'group', 'aria-label': 'The shelf' }, s.adventures.map(a => button('thumb', undefined, () => T.set({ pick: { ...U.pick, adventure: a.id } }), { key: a.id, 'aria-pressed': String(a === pick), 'aria-label': a.played ? `${a.title}, played` : a.title }, h('span', { class: 'pic', canvas: Cut.poster(a.id, Math.floor((U.wide - 28 - 16) / 3), 60) }), a.played && h('small', {}, 'Played')))),
        h('section', { class: 'poster', key: 'poster', paper: 'plain', 'aria-label': 'Tonight’s adventure' }, roomy && h('span', { class: 'pic wide', canvas: Cut.poster(pick.id, U.wide - 28 - 20, 104) }), h('h2', {}, pick.title), h('p', { class: 'tagline' }, pick.tagline), (innerHeight > 700 || pick.played) && h('p', { class: 'about' }, innerHeight > 700 ? pick.about : '', pick.played ? ' You’ve played this one.' : '')),
        h('div', { class: 'tones', key: 'tones', role: 'group', 'aria-label': 'How dark it gets' }, s.tones.map(t => button('tone', t === tone ? 'mine' : 'quiet', () => T.set({ pick: { ...U.pick, tone: t.id } }), { key: t.id, 'aria-pressed': String(t === tone) }, h('span', {}, t.name)))),
        tone && line(tone.line, 'why'),
        s.voices && button('choice small center', 'quiet', () => T.open('voices'), { key: 'voices' }, h('span', { class: 'say' }, `Told by ${(s.voices.list.find(x => x.id === s.voices.chosen) || { name: 'the usual voice' }).name}`)),
        button('choice go center tall stay', 'go', () => T.begin(pick.id, tone.id), { key: 'begin' }, h('span', { class: 'say' }, alone ? 'Begin, on my own' : 'Begin')))]
  },
}

/* ---------------------------------------------------------------- parts of screens */

const chips = v => h('p', { class: 'chips', key: 'chips' }, [v.me, ...v.friends].map(f => h('span', { key: f.id, class: f.here ? '' : 'away' }, icon(`face-${f.role}`, 38), h('b', {}, f === v.me ? 'You' : f.name))))
/* The way in, for a friend's camera: the TV has better things to show in the middle of a story. */
let sign = {}
function way(code) {
  if (sign.code !== code) {
    let m
    try { m = QR.encode(`${location.origin}/${code}`) } catch { return null }
    const n = m.length + 4, c = document.createElement('canvas'), g = c.getContext('2d')
    c.width = c.height = n * 8; c.style.width = '168px'
    g.fillStyle = '#fbf0d6'; g.fillRect(0, 0, c.width, c.width); g.fillStyle = '#240a12'
    m.forEach((row, y) => row.forEach((on, x) => { if (on) g.fillRect((x + 2) * 8, (y + 2) * 8, 8, 8) }))
    sign = { code, canvas: c }
  }
  return h('span', { class: 'way', canvas: sign.canvas, role: 'img', 'aria-label': 'A code for another phone’s camera' })
}

function choice(o, n, x) {
  const price = o.hard ? [`Hard: one die fewer.${o.hint ? ` ${o.hint}` : ''}`] : o.hint ? [o.hint] : []
  return h('button', { type: 'button', key: `c${o.i}`, class: `choice ${o.extra ? 'extra' : ''} ${o.dice ? 'rolls' : ''}`, 'data-cut': n, paper: o.extra ? 'extra' : x.good ? 'mine' : 'other', 'aria-pressed': String(!!x.on), onclick: x.tap },
    h('span', { class: 'say' }, o.extra && h('small', { class: 'only' }, 'Only tonight'), h('span', {}, o.say), price.map(t => h('small', { class: 'price' }, icon('tag', 20), t))),
    o.dice ? h('span', { class: 'good' }, h('b', {}, WAY[o.way]), dice(o.dice, 20), h('span', { class: 'sr' }, `${o.dice} dice`)) : x.vote ? null : h('span', { class: 'good none' }, 'No dice'))
}
function prop(x, role, n, on, tap) {
  return button('prop', on ? 'mine' : 'plain', tap, { key: x.id, 'data-cut': n, 'aria-pressed': String(on) }, icon(Cut.prop(x.id, role), 54, 'thing'), h('span', {}, bare(x.name)))
}
function waiting(v, first, then) {
  const p = v.prompt, done = answered(v)
  return h('p', { class: 'line waiting', key: 'waiting' }, done ? [p.waiting.length ? h('span', {}, 'Waiting for ', h('b', {}, names(p.waiting)), '. ') : null, then] : first, v.can.hurry && done && button('choice small center', 'quiet', () => T.act({ do: 'without', turn: v.turn }, 'without'), { key: 'without' }, h('span', { class: 'say' }, `Go on without ${names(p.waiting)}`)))
}
function throwing() {
  return h('div', { class: 'throw', key: 'throw' }, ['rose', 'tomato'].map(what => button('lob', 'quiet', undefined, { key: what, once: el => T.thrower(el, what), 'aria-label': `Throw a ${what} at the TV` }, icon(what === 'rose' ? 'stem' : 'tomato', 58), h('span', {}, what === 'rose' ? 'A rose' : 'A tomato'))))
}
/* What a friend might need, on any quiet screen. */
function extras(v) {
  const m = v.me, up = !m.out && !m.gone
  return [
    ...(up && m.encores > 0 ? v.friends.filter(f => f.out && !f.gone) : []).map(f => button('choice go', 'other', () => T.wake(f), { key: `wake${f.id}` }, icon(`face-${f.role}`, 44), h('span', { class: 'say' }, h('b', {}, `Bring ${f.name} round`), h('small', {}, 'Out cold. It costs you one encore.')))),
    v.can.pass && v.at !== 'telling' && button('choice small', 'quiet', () => T.act({ do: 'pass', turn: v.turn }, 'pass'), { key: 'pass' }, h('span', { class: 'say' }, `${(litOne(v) || {}).name || 'They’ve'} gone quiet? Move the light on`)),
  ]
}
function shaker(v, U) {
  const n = v.helping.dice, faces = ['star', 'goat', 'star', 'blank', 'star', 'blank', 'star']
  return h('button', { type: 'button', class: 'tray', key: 'tray', paper: 'tray', once: T.shaker, 'aria-label': `Roll ${n} dice` },
    h('span', { class: `cup n${n}` }, Array.from({ length: n }, (_, i) => h('i', { key: `d${i}`, icon: faces[i % 7], size: 58, class: `ic d${i}` }))),
    h('span', { class: 'how' }, U.hint || 'Hold to shake. Let go to roll.'))
}
function idea(v, U) {
  return [h('form', { class: 'idea', key: 'idea', onsubmit: e => { e.preventDefault(); T.idea() } },
    h('p', { class: 'line ask' }, v.prompt.question),
    h('label', { class: 'strip', paper: 'strip' }, h('span', { class: 'sr' }, 'What do you do?'),
      h('textarea', { name: 'idea', rows: '3', maxlength: '160', enterkeyhint: 'send', autocapitalize: 'sentences', placeholder: 'I ask it what it’s having for supper', value: U.draft, once: el => setTimeout(() => el.focus(), 0), oninput: e => T.draft(e.target.value), onkeydown: e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); T.idea() } } })),
    h('p', { class: 'line why' }, 'Anything goes. Your keyboard’s microphone works too: just say it.'),
    h('div', { class: 'pair' }, button('choice small center', 'quiet', () => T.type(false), {}, h('span', { class: 'say' }, 'Back')), h('button', { type: 'submit', class: 'choice go center', paper: 'go', 'aria-disabled': String(!U.draft.trim()) }, h('span', { class: 'say' }, 'Do it'))))]
}

/* ---------------------------------------------------------------- the bottom, always the same */

function dock(v, U) {
  if (U.typing || v.at === 'confessing' && v.confessing.mine) return null
  const secret = (v.secret || v.note) && v.at !== 'foyer' && v.at !== 'bows', foyer = v.at === 'foyer'
  return h('nav', { class: 'dock', key: 'dock' },
    secret && h('button', { type: 'button', class: `envelope ${v.note ? 'more' : ''}`, key: 'secret', paper: 'envelope', once: el => T.holder(el, 'all'), 'aria-label': v.note ? 'A whisper, and your secret. Hold to read, let go to hide.' : 'Your secret. Hold to read, let go to hide.' }, icon('seal', 44), h('span', { class: 'say' }, h('b', {}, v.note ? 'A whisper' : 'Your secret'), h('small', {}, 'Hold to read'))),
    button('tab', 'quiet', () => T.open(foyer ? 'parts' : 'me'), { key: 'me' }, icon(`face-${v.me.role}`, 34), h('span', {}, foyer ? 'Change' : 'You')),
    button('tab', 'quiet', () => T.open('table'), { key: 'table' }, icon('pins', 34), h('span', {}, 'Table')))
}

/* ---------------------------------------------------------------- pages that slide up */

const SHEET = {
  me(v, U) {
    const m = v.me, k = m.knack, hurt = [m, ...v.friends].filter(f => !f.gone && f.hearts < 3)
    const use = !k.ready ? h('p', { class: 'note' }, 'Used. You get it back next act.')
      : m.role === 'musician' && k.now ? button('choice go center', 'go', () => T.act({ do: 'knack' }, 'knack', w => w.me.knack.ready && w.me.knack.now), {}, h('span', { class: 'say' }, 'Play it now'))
      : m.role === 'wardrobe' && k.now ? hurt.length ? hurt.map(f => button('choice go', 'go', () => T.act({ do: 'knack', friend: f.id }, `mend${f.id}`, w => w.me.knack.ready && w.me.knack.now), { key: f.id }, icon(`face-${f.role}`, 40), h('span', { class: 'say' }, h('b', {}, f === m ? 'Mend yourself' : `Mend ${f.name}`), h('small', {}, `${many(f.hearts, 'heart')} of three.`)))) : h('p', { class: 'note' }, 'Nobody needs mending. Yet.')
      : h('p', { class: 'note' }, m.role === 'conjuror' ? 'You’ll be asked after you roll.' : m.role === 'stagehand' ? 'You’ll be asked when a friend rolls.' : m.role === 'musician' || m.role === 'wardrobe' ? 'Not just now. Between rolls.' : 'You’ll be asked before you roll.')
    return [h('h2', { 'data-title': '', tabindex: '-1' }, m.name, ' ', h('span', {}, m.roleName)),
      m.legends.length > 0 && line(`Also known as ${names(m.legends)}.`),
      h('div', { class: 'have' }, h('p', {}, h('span', {}, [0, 1, 2].map(i => icon(i < m.hearts ? 'heart' : 'hole', 34))), h('small', {}, m.gone ? 'You’re a ghost. Hearts are for other people.' : m.out ? 'Out cold, until the next act or a friend’s encore.' : `${many(m.hearts, 'heart')} of three.`)),
        h('p', {}, h('span', {}, m.encores ? [0, 1, 2].slice(0, m.encores).map(() => icon('rose', 34)) : '–'), h('small', {}, `${many(m.encores, 'encore')}. Give a friend a die, or roll your blanks again.`))),
      h('h3', {}, k.name), h('p', {}, k.line), use,
      h('h3', {}, 'Your props'), m.props.length ? m.props.map(x => h('p', { class: `thing ${x.used ? 'used' : ''}`, key: x.id }, icon(Cut.prop(x.id, m.role), 50), h('span', {}, h('b', {}, x.name), ' ', x.line, x.used ? ' Used until the next act.' : ''))) : h('p', { class: 'note' }, 'None. Something will turn up.'),
      v.adventure && [h('h3', {}, v.adventure), v.goal && h('p', {}, v.goal), h('p', { class: 'note' }, `Tone: ${v.tone}.`)],
      v.friends.length > 0 && [h('h3', {}, 'The others'), v.friends.map(f => h('div', { class: 'friend', key: f.id }, icon(`face-${f.role}`, 50), h('span', {}, h('b', {}, f.name), ' ', f.roleName, h('small', {}, f.gone ? 'A ghost' : f.out ? 'Out cold' : `${many(f.hearts, 'heart')}, ${many(f.encores, 'encore').toLowerCase()}`, f.here ? '' : '. Away')),
        f.out && !f.gone && m.encores > 0 && !m.out && !m.gone && button('choice small center', 'go', () => T.wake(f), {}, h('span', { class: 'say' }, 'Bring round')))), v.friends.some(f => f.out && !f.gone) && h('p', { class: 'note' }, 'Bringing somebody round costs one encore.')],
      h('h3', {}, 'The rules, all of them'), h('ol', {}, v.rules.map(r => h('li', {}, r)))]
  },
  table(v, U) {
    const mine = v.prompt && v.prompt.options && v.prompt.kind === 'spot' || v.helping && v.helping.mine, on = v.at !== 'foyer', quiet = litOne(v)
    return [h('h2', { 'data-title': '', tabindex: '-1' }, 'The table'),
      on && v.at !== 'bows' && (v.paused ? button('choice go', 'go', () => T.act({ do: 'resume' }, 'resume', w => w.paused), { key: 'resume' }, h('span', { class: 'say' }, 'Carry on')) : button('choice', 'plain', () => T.act({ do: 'pause' }, 'pause', w => !w.paused), { key: 'pause' }, h('span', { class: 'say' }, h('b', {}, 'Stop for a bit'), h('small', {}, 'For everybody, until somebody taps Carry on.')))),
      !v.paused && v.can.pass && button('choice', 'plain', () => T.act({ do: 'pass', turn: v.turn }, 'pass'), { key: 'pass' }, h('span', { class: 'say' }, h('b', {}, mine ? 'Not me, this time' : `Move on from ${quiet ? quiet.name : 'whoever it is'}`), h('small', {}, 'The light goes to somebody else.'))),
      !v.paused && v.can.hurry && v.prompt && button('choice', 'plain', () => T.act({ do: 'without', turn: v.turn }, 'without'), { key: 'without' }, h('span', { class: 'say' }, `Go on without ${names(v.prompt.waiting)}`)),
      U.code && h('div', { class: 'invite', key: 'code' }, way(U.code), h('p', { class: 'note' }, h('b', {}, 'Somebody else wants to play?'), ' They point their camera at this.')),
      U.code && h('p', { class: 'note', key: 'type' }, 'Or they type ', h('b', {}, U.code), ` at ${location.host}/phone`),
      sure(U, 'leave', 'Step out', 'Your part keeps. You can come back.', 'Yes, step out', () => T.leave()),
      v.me.host && on && sure(U, 'stop', 'Stop tonight’s adventure', 'For everybody. The story so far is lost.', 'Yes, stop it for everybody', () => T.stop()),
      v.me.host && !on && v.company && sure(U, 'fresh', 'Start a new company', `${v.company} is kept for another night.`, 'Yes, a new company', () => T.fresh()),
      v.me.host && !on && sure(U, 'forget', 'Forget this company', 'Everybody’s name, and everything you made up. It can’t be brought back.', 'Yes, forget all of it', () => T.forget())]
  },
  voices(v, U) {
    const { chosen = '', list = [] } = U.shelf.voices || {}, several = new Set(list.map(x => x.model)).size > 1
    return [h('h2', { 'data-title': '', tabindex: '-1' }, 'Who tells the story?'), h('p', { class: 'note' }, 'For every story in this house, until somebody picks another.'),
      [USUAL, ...list].map((x, n) => h('div', { class: 'teller', key: x.id, role: 'group', 'aria-label': x.name },
        button('choice small', x.id === chosen ? 'mine' : 'plain', () => T.ask({ t: 'voice', id: x.id }, `voice${x.id}`), { 'data-cut': n % 3, 'aria-pressed': String(x.id === chosen) }, h('span', { class: 'say' }, h('b', {}, x.name), several && x.model && h('small', {}, x.model))),
        button('choice small center', 'quiet', () => T.hear(x.id), { 'aria-label': `Hear ${x.name}` }, h('span', { class: 'say' }, U.hearing === x.id ? 'Listen…' : 'Hear'))))]
  },
  parts(v, U) {
    const by = {}; for (const f of v.friends) by[f.role] = f.name
    return [h('h2', { 'data-title': '', tabindex: '-1' }, 'Change your mind'), nameField(U, v.me.name, 'Your name'),
      list(Cut.roles.map(r => ({ role: r, by: by[r] })), U, v.me.role, role => T.join(role)),
    ]
  },
}
/* Twice, for what can't be taken back: and the second tap has to be meant. */
function sure(U, id, label, what, yes, go) {
  const on = U.sure && U.sure.id === id
  return button(`choice ${on ? 'go' : ''}`, on ? 'go' : 'quiet', () => { if (!on) T.sure(id); else if (Date.now() - U.sure.at > 500) go() }, { key: id }, h('span', { class: 'say' }, h('b', {}, on ? yes : label), h('small', {}, on ? 'Tap again to be sure.' : what)))
}
function nameField(U, name, label) {
  return h('label', { class: 'strip name', paper: 'strip', key: 'name' }, h('span', { class: 'sr' }, label), h('input', { type: 'text', name: 'name', maxlength: '14', autocomplete: 'given-name', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'done', placeholder: label, value: name, once: el => { T.nameBox = el }, oninput: () => T.named(), onkeydown: e => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); if (U.wants) T.join(U.wants) } } }))
}
function list(parts, U, mine, tap) {
  return h('div', { class: 'parts', key: 'parts' }, parts.map((x, n) => {
    const c = PARTS[x.role] || [], gone = !!(x.by || x.taken) && x.role !== mine, on = x.role === (U.wants || mine)
    const prop = x.prop || c[3], knack = x.knack || c[4]
    return button(`part ${gone ? 'gone' : ''}`, gone ? 'dark' : on ? 'mine' : 'plain', gone ? undefined : () => tap(x.role), { key: x.role, 'data-cut': n % 3, 'aria-pressed': String(on), 'aria-disabled': String(gone) },
      h('span', { class: 'face', canvas: Cut.puppet(x.role, gone ? 'dim' : 'lit') }),
      h('span', { class: 'say' }, h('b', {}, x.name || c[0]), h('em', {}, gone ? `Taken${x.by ? ` by ${x.by}` : ''}` : `Good at ${WAY[x.way || c[1]]}`), h('span', {}, x.about || c[2]), h('small', {}, icon(x.role, 24), prop), h('small', {}, icon('mark', 24), h('span', {}, h('b', {}, `${knack}.`), ` ${x.knackLine || c[5] || ''}`))))
  }))
}

/* ---------------------------------------------------------------- outside */

const ago = at => { const d = Math.floor((Date.now() - at) / 864e5); return d < 1 ? 'today' : d < 2 ? 'yesterday' : d < 14 ? `${d} days ago` : `on ${new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}` }
function door(U) {
  const d = U.door, free = d.parts.some(x => !x.taken)
  const seats = d.seats.length > 0 && h('section', { key: 'seats' }, h('h2', {}, 'Are you one of these?'), h('div', { class: 'choices' }, d.seats.map((s, n) => button('choice', n % 2 ? 'other' : 'mine', () => T.claim(s.pid), { key: s.pid, 'data-cut': n % 3, 'aria-pressed': String(pressed(`claim${s.pid}`)) }, icon(`face-${s.role}`, 46), h('span', { class: 'say' }, h('b', {}, s.name), h('small', {}, s.roleName))))))
  const saved = d.saved.length > 0 && h('section', { key: 'saved' }, h('h2', {}, 'Carry on with…'), h('div', { class: 'choices' }, d.saved.map((c, n) => button('choice', 'other', () => T.carry(c.id), { key: c.id, 'data-cut': n % 3, 'aria-pressed': String(pressed(`open${c.id}`)) }, h('span', { class: 'say' }, h('b', {}, c.name), h('small', {}, `${names(c.players)}, ${ago(c.at)}.`), h('small', {}, `${c.where}.`))))))
  return [h('div', { class: 'door', key: 'door' },
    h('h1', { 'data-title': '', tabindex: '-1' }, d.company || 'Game Night'),
    line(d.adventure ? `They’ve started ${d.adventure}. There’s room on the wagon.` : seats || saved ? '' : 'You’re in a travelling theatre company. The goat ate the script.'),
    seats, saved,
    free ? h('section', { key: 'join' }, (seats || saved) && h('h2', {}, seats ? 'Or somebody new?' : 'Or start a new company'), nameField(U, Keep.get('game-night.name') || '', 'Your name'), h('p', { class: 'line', key: 'pick' }, U.wants ? 'Lovely. And your name?' : 'Now tap a part.'), list(d.parts, U, undefined, role => T.join(role)))
      : !seats && line('All six parts are taken. Pull up a chair and heckle.', 'ask'),
    !seats && d.parts.some(x => x.taken) && line('One of them yours, on another phone? Once that phone has been off for two minutes, you can pick your part up here.', 'why'))]
}
function code(U) {
  return [h('div', { class: 'door code', key: 'code' }, h('h1', { 'data-title': '', tabindex: '-1' }, 'Game Night'),
    line(U.nowhere ? `There’s no table called ${U.nowhere}. Have another look at the TV.` : 'Type the four letters on the TV.', 'ask'),
    h('label', { class: 'strip letters', paper: 'strip' }, h('span', { class: 'sr' }, 'The four letters on the TV'), h('input', { type: 'text', inputmode: 'text', maxlength: '4', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'characters', spellcheck: 'false', enterkeyhint: 'go', placeholder: '····', value: '', once: el => { T.codeBox = el; setTimeout(() => el.focus(), 60) }, oninput: e => T.code(e.target) })),
    line('Or point your camera at the TV.', 'why'))]
}

/* ---------------------------------------------------------------- all of it */

function page(U) {
  const v = U.view
  if (U.away) return { light: 'warm', body: [h('div', { class: 'door', key: 'away' }, h('h1', { 'data-title': '', tabindex: '-1' }, 'You’ve stepped out.'), line('The part will keep.', 'ask'), h('div', { class: 'low' }, button('choice go center tall', 'go', () => T.comeBack(), {}, h('span', { class: 'say' }, 'Come back in'))))] }
  if (U.nowhere || !U.view && !U.door && !U.code && !Net.sample) return { light: 'warm', body: code(U) }
  if (U.door) return { light: 'warm', body: door(U) }
  if (!v) return { light: 'calm', body: [h('div', { class: 'door', key: 'wait' }, h('h1', {}, 'Game Night'), line(U.lost ? 'Looking for the table…' : '', 'ask'))] }
  const k = kind(v)
  return { light: light(v), kind: k, top: top(v), folk: folk(v), body: SCREEN[k](v, U), dock: dock(v, U) }
}
function sheet(U) {
  const v = U.view
  if (!U.sheet || !v || U.door || U.away) return []
  return [h('div', { class: 'veil', key: 'veil', onclick: () => T.open(null) }),
    h('section', { class: `sheet ${U.sheet}`, key: U.sheet, role: 'dialog', 'aria-modal': 'true', paper: 'sheet' }, h('div', { class: 'inside' }, SHEET[U.sheet](v, U)), h('div', { class: 'foot' }, button('choice go center', 'other', () => T.open(null), {}, h('span', { class: 'say' }, U.sheet === 'parts' ? 'Stay as I am' : 'Put it away'))))]
}
/* What only you know. It arrives as an envelope over the bottom of the page, and after that it's
   in the dock; the words are only ever on the screen while a thumb (or a listener's tap) holds it. */
function letters(U) {
  const v = U.view, e = U.envelope, out = []
  if (!v || U.door || U.away) return out
  if (e && !U.sheet) out.push(h('div', { class: 'veil soft', key: 'veil' }), h('section', { class: 'arrival', key: 'arrival', role: 'dialog', 'aria-label': e.kind === 'whisper' ? 'A whisper, for you alone' : 'Your secret' },
    h('h2', { 'data-title': '', tabindex: '-1' }, e.kind === 'whisper' ? 'A whisper, for you alone.' : 'Everybody has a secret. This one’s yours.'),
    h('button', { type: 'button', class: 'big envelope', paper: 'envelope', once: el => T.holder(el, 'new'), 'aria-label': 'Hold to read. Let go to hide.' }, icon('seal', 84), h('span', { class: 'say' }, 'Hold to read. Let go to hide.')),
    button('choice small center', 'quiet', () => T.tuck(), {}, h('span', { class: 'say' }, e.read ? 'Put it away' : 'Later'))))
  if (U.reading) {
    const one = U.reading === 'new' && e
    out.push(h('div', { class: 'veil', key: 'dark' }), h('div', { class: `letter ${one ? 'high' : ''}`, key: 'letter', paper: 'paper', role: 'status', 'data-fit': '17' },
      one ? h('p', {}, e.text) : [v.note && h('p', {}, h('small', {}, 'Whispered to you just now'), v.note), v.secret && h('p', {}, h('small', {}, 'Your secret'), v.secret)]))
  }
  return out
}
function said(v) {
  const k = kind(v), p = v.prompt
  if (k === 'moment') return `It’s your moment. ${p.question}`
  if (k === 'thinking') return 'The storyteller is thinking about it.'
  if (k === 'ready') return `Get ready to roll ${v.helping.dice} dice.${v.helping.helper ? ` ${v.helping.helper} is helping.` : ''}`
  if (k === 'friend') return `${v.helping.name} is about to roll ${v.helping.dice} dice.${v.helping.can.help ? ' You can lend a hand.' : ''}`
  if (k === 'look') return 'The dice are rolling.'
  if (k === 'landed') return `You rolled ${v.rolling.mine.dice.join(', ')}.`
  if (k === 'vote' || k === 'jobs') return answered(v) ? `Done. ${p.waiting.length ? `Waiting for ${names(p.waiting)}.` : ''}` : `${k === 'vote' ? 'Everybody votes.' : 'Everybody, all at once.'} ${p.question}`
  if (k === 'ask') return p.answered ? 'Done.' : 'Fill in the blank.'
  if (k === 'confess') return v.confessing.asked ? 'Tell them.' : 'The light’s on you. Tell your secret, or keep it.'
  if (k === 'paused') return 'We’ve stopped for a bit.'
  if (k === 'bows') return v.bows ? `From tonight you’re known as ${v.bows.title}.` : 'Take a bow.'
  if (k === 'calm') { const one = litOne(v); return one && v.at === 'choosing' ? `It’s ${one.name}’s moment.` : v.at === 'confessing' ? `The light’s on ${v.confessing.name}.` : v.me.gone ? 'You’re a ghost.' : v.me.out ? 'You’re out cold.' : 'The story’s on the TV.' }
  return ''
}
return { kind, light, page, sheet, letters, said, answered, title }
})()
