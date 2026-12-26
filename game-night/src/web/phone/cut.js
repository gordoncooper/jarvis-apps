/* cut.js: what the phone is made of. The TV is the front of the paper; this is the back of it: raw
   card, struts, brass pins, and through the gap in the flats whoever is on stage. Everything is cut
   with the shared kit (paper.js, scenery.js) once, kept, and only moved about after that.

     Cut.card(kind, w, h, seed)   a cut card of that size, to lie behind a button        -> canvas
     Cut.icon(name, size)         a small thing: a heart, a rose, a die, a prop          -> image url
     Cut.puppet(role, mood)       one of the company: 'lit', 'dim' or 'ghost'            -> canvas
     Cut.wings(w, h, top, gap)    the back of the set, with a gap that tall (or none)    -> canvas
     Cut.stage(w, gap)            the slice of stage behind the gap                      -> canvas  */
const Cut = (() => {
'use strict'
const P = Paper, S = Scenery, I = S.INK, E = P.Path.ellipse, R = P.Path.rect, mix = P.mix
const dpr = Math.max(1, window.devicePixelRatio || 1)
P.Sheet.k = Math.min(2, dpr)

/* Kept so that nothing is ever cut twice. The oldest go first: a phone has only so much room. */
const kept = new Map()
function keep(key, most, make) {
  const had = kept.get(key)
  if (had) { kept.delete(key); kept.set(key, had); return had }
  const made = make()
  kept.set(key, made)
  const kin = [...kept.keys()].filter(k => k[0] === key[0])
  if (kin.length > most) kept.delete(kin[0])
  return made
}
const sheet = (w, h, pad, seed, k) => new P.Sheet({ x: 0, y: 0, w, h, pad, seed, k })

/* ---------------------------------------------------------------- cards */

/* All the light here comes from the stage, high up on the page. */
const glow = w => ({
  ambient: () => '#9a8590', lamps: () => [{ x: w / 2, y: -60, r: Math.max(380, w * 1.3), i: .42, c: '#ffb878' }],
  back: () => 'rgba(255,196,130,.30)', foot: () => null,
  shadow: () => [{ x: 0, y: 3, b: 5, a: .55 }, { x: 0, y: 8, b: 14, a: .5 }],
})
const plainly = c => ({ ambient: () => c, lamps: () => [], back: () => null, foot: () => null, shadow: () => [{ x: 0, y: 3, b: 12, a: .7 }] })
const FILL = {
  mine: '#7c2723', other: '#234a55', extra: '#6d4a14', plain: '#4a3034', quiet: '#38232c', go: '#8c2b24', dark: '#2a181f',
  own: '#46303a', envelope: '#5e3436', tray: '#1d1016', sheet: '#33212a', paper: '#ecd19a', strip: '#f0dcae',
}
function slip(w, h, r) { const j = () => (r() - .5) * 5; return `M${2 + j()} ${1 + j() * .5} L${w - 3} ${2 + j() * .5} L${w - 1 + j() * .4} ${h - 2} L${3 + j() * .4} ${h - 1 + j() * .4} Z` }
function dashes(p, w, h, c) { const g = p.s.g, m = p.m; g.save(); g.setTransform(m[0], 0, 0, m[3], m[4], m[5]); g.setLineDash([9, 7]); g.lineWidth = 2; g.strokeStyle = c; g.strokeRect(5, 5, w - 10, h - 10); g.restore() }

function card(kind, w, h, seed = 1) {
  w = Math.round(w); h = Math.round(h)
  return keep(`c|${kind}|${w}|${h}|${seed}`, 36, () => {
    const s = sheet(w, h, 14, 20 + seed), p = s.pen, fill = FILL[kind] || FILL.plain
    if (kind === 'own') {                                     /* not cut out yet: a dotted line */
      p.cut(R(0, 0, w, h), { fill, lift: 0, edge: 0, curl: .04 }); dashes(p, w, h, '#d9b47c')
    } else if (kind === 'tray') {                             /* a hollow in the card, for dice */
      p.cut(R(0, 0, w, h), { fill: '#6b4636', lift: 0, curl: .08 })
      p.cut(R(9, 9, w - 18, h - 18), { fill, lift: 0, curl: .05, core: '#c79257', edge: .7 })
      ;[[11, 11], [w - 11, 11], [11, h - 11], [w - 11, h - 11]].forEach(q => p.pin(q[0] / 2 + (q[0] > w / 2 ? w / 2 : 0), q[1] / 2 + (q[1] > h / 2 ? h / 2 : 0), 2.4))
    } else if (kind === 'envelope') {
      p.cut(`M2 2 L${w - 2} 1 L${w - 1} ${h - 1} L1 ${h - 2} Z`, { fill, lift: 0, curl: .06 })
      p.cut(`M2 2 L${w - 2} 1 L${w * .55} ${h * .42} Q${w * .5} ${h * .5} ${w * .45} ${h * .42} Z`, { fill: '#6d3e3e', lift: 3, ly: .8 })
    } else if (kind === 'sheet') {
      p.cut(`M-6 6 L${w * .3} 1 L${w * .62} 5 L${w + 6} 0 L${w + 6} ${h + 8} L-6 ${h + 8} Z`, { fill, lift: 0, curl: .04 })
    } else if (kind === 'paper' || kind === 'strip') {
      p.cut(slip(w, h, s.r), { fill, lift: 0, curl: .05 })
      return s.light(plainly(kind === 'paper' ? '#d9c8b4' : '#e2d4bf')).el
    } else {
      p.cut(slip(w, h, s.r), { fill, lift: 0, curl: .07 })
      if (kind === 'go') { p.pin(9, h / 2, 2.8); p.pin(w - 9, h / 2, 2.8) }
      if (kind === 'extra') for (let y = 9; y < h - 4; y += 9) p.cut(E(4, y, 2.3), { fill: '#241318', lift: 0, edge: 0, grain: 0 })
    }
    return s.light(glow(w)).el
  })
}

/* ---------------------------------------------------------------- the company */

const LOOK = {
  lead: { coat: '#f4e2ba', to: '#d8b27e', cape: I.madder, hat: 'feather', ruff: '#fff6e0', belt: I.umber, mouth: 'smile', hairKind: 'long', hair: '#6b3a22' },
  stagehand: { coat: I.brick, hat: 'cap', hairKind: 'wild', skin: '#7c4a34', hair: '#23151a', belt: I.umber, wide: 1, extra: (p, h) => S.rope(p.at(-12, h + 46, .72)) },
  understudy: { coat: '#7a5a94', hat: 'none', hairKind: 'bun', hair: '#3a2430', collar: I.cream, tache: '#d9682c', skin: '#e2ab80', brow: 8, wide: 1, buttons: 3 },
  conjuror: { coat: '#2f6470', hat: 'top', hatFill: '#54305c', hairKind: 'bun', hair: '#2a1a24', collar: I.madder, skin: '#d99a6c', brow: 5, mouth: 'smile' },
  musician: { coat: '#7f8c42', hat: 'bowler', tache: '#4a2a1c', skin: '#a9714a', hair: '#2a1a1a', extra: (p, h) => S.squeezebox(p.at(0, h + 64, .8)) },
  wardrobe: { coat: '#c98a2e', to: '#8a5a24', hat: 'kerchief', hatFill: '#5f9a86', hairKind: 'wild', hair: '#a5522a', skin: '#efc39a', apron: '#f0dfc0', girth: 1.18, mouth: 'smile' },
}
const look = (role, more) => ({ ...(LOOK[role] || LOOK.lead), rod: false, ...more })
const AIR = { lit: '#dcc0b0', dim: '#8f7c90', ghost: '#9aa6b8' }
/* feet at (75, 146) of 150 by 150, whoever it is; the goat too */
function puppet(role, mood) {
  return keep(`p|${role}|${mood}`, 20, () => {
    const s = new P.Sheet({ x: 0, y: 0, w: 150, h: 150, pad: 0, seed: 7, k: Math.min(2.2, dpr) }), p = s.pen
    if (role === 'goat') S.goat(p.at(66, 146, .62), { rod: false })
    else S.person(p.at(75, 146, role === 'conjuror' ? .62 : .68), look(role, { look: .5, l: [16, -10] }))
    s.light({ ambient: () => AIR[mood], lamps: () => mood === 'lit' ? [{ x: 75, y: 120, r: 160, i: .5, c: '#ffc58a' }] : [], back: () => null, foot: () => mood === 'lit' ? 'rgba(255,220,160,.5)' : 'rgba(255,190,130,.18)', shadow: () => mood === 'ghost' ? null : [{ x: 3, y: -2, b: 7, a: .55 }] })
    if (mood === 'ghost') { const g = s.g; g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop'; g.fillStyle = 'rgba(186,220,236,.6)'; g.fillRect(0, 0, s.c.width, s.c.height); g.restore() }
    return s.el
  })
}

/* ---------------------------------------------------------------- the back of the set */

/* the way through to the stage: a crooked roof on one side, a tree on the other, the pelmet above */
function hole(w, y, g) {
  const X = f => (w * f).toFixed(1), Y = n => (y + (n - 78) / 135 * g).toFixed(1)
  let d = `M${X(.215)} ${Y(213)} L${X(.205)} ${Y(146)} L${X(.252)} ${Y(142)} L${X(.17)} ${Y(78)}`
  for (let i = 0; i < 6; i++) { const a = .17 + i * .107; d += ` Q${X(a + .053)} ${Y(91)} ${X(a + .107)} ${Y(78)}` }
  return `${d} L${X(.79)} ${Y(90)} L${X(.805)} ${Y(98)} L${X(.782)} ${Y(103)} L${X(.793)} ${Y(114)} L${X(.773)} ${Y(120)} L${X(.787)} ${Y(130)} L${X(.77)} ${Y(138)} L${X(.793)} ${Y(147)} L${X(.781)} ${Y(158)} L${X(.81)} ${Y(163)} L${X(.825)} ${Y(172)} L${X(.82)} ${Y(213)} Z`
}
/* `top`: where the header ends. The sheet starts 60 above the page, for a phone with a notch. */
function wings(w, h, top, gap) {
  return keep(`w|${w}|${h}|${top}|${gap}`, 3, () => {
    const s = new P.Sheet({ x: 0, y: -60, w, h: h + 60, pad: 0, seed: 14, k: Math.min(1.5, dpr) }), p = s.pen, low = top + gap
    p.cut(`${R(-4, -64, w + 8, h + 68)}${gap ? ` ${hole(w, top + 8, gap - 12)}` : ''}`, { fill: '#6a4a40', lift: 0, curl: .05, wash: 1.4 })
    if (gap) for (const f of [[.045, .08, .185, .145], [.955, .92, .815, .855]]) p.cut(`M${w * f[0]} ${top + 6} L${w * f[1]} ${top + 6} L${w * f[2]} ${low + 2} L${w * f[3]} ${low + 2} Z`, { fill: '#8f6a48', lift: 4 })
    p.cut(R(-6, top - 5, w + 12, 9), { fill: '#8f6a48', lift: 4 })
    if (gap) p.cut(R(-6, low - 4, w + 12, 11), { fill: '#8f6a48', lift: 5 })
    for (const [i, f] of [.06, .94].entries()) { p.pin(w * f, top, 2.4); if (gap) p.pin(w * (i ? .835 : .165), low + 1, 2.4) }
    /* somebody's pencil: which way up it goes */
    p.at(w * .80, h * .62, 1, -8).ink('M0 0 L0 -44 M-9 -33 L0 -45 L9 -33', { w: 1.7, a: .4, c: '#1a0f1c' })
    p.at(w * .13, h * .9, 1, 4).ink('M0 0 L46 -3 M0 9 L30 6', { w: 1.5, a: .32, c: '#1a0f1c' })
    const y = gap ? top + gap * .62 : top
    s.light({ ambient: () => '#43323e', lamps: () => [{ x: w / 2, y, r: gap ? 430 : 330, i: gap ? .8 : .5, c: '#ffab6a' }], back: () => 'rgba(255,190,120,.42)', foot: () => null, shadow: () => gap ? [{ x: 0, y: 2, b: 14, a: .85 }] : null })
    return s.el
  })
}
function stage(w, gap) {
  return keep(`s|${w}|${gap}`, 2, () => {
    const s = new P.Sheet({ x: 0, y: 0, w, h: gap, pad: 0, seed: 15, k: Math.min(1.5, dpr) }), p = s.pen, r = s.r, base = gap - 13
    p.cut(R(-4, -4, w + 8, gap + 8), { fill: '#33497a', lift: 0, edge: 0, curl: 0, draw: (g, b) => { const q = g.createLinearGradient(0, b[1], 0, b[3]); [['#1d2f58', 0], ['#4d5a86', .3], ['#c4736a', .5], ['#ef8a48', .68], ['#f9bd62', .85]].forEach(c => q.addColorStop(c[1], c[0])); g.globalAlpha = .9; g.fillStyle = q; g.fillRect(b[0], b[1], b[2] - b[0], b[3] - b[1]) } })
    ;[[.34, '#5b6796'], [.5, '#c98482'], [.64, '#f0a066']].forEach(([y, c]) => { const e = P.Path.ragged(r, -6, gap * y, w + 6, gap * (y - .03), 7, 11); p.cut(P.Path.poly(e.concat([[w + 6, gap * y + 9], [-6, gap * y + 13]])), { fill: c, lift: 2, alpha: .85 }) })
    S.hill(p, { pts: [[-10, base - 8], [w * .2, base - 12], [w * .44, base - 30], [w * .62, base - 58], [w * .72, base - 58], [w * .86, base - 26], [w + 10, base - 10]], base: gap + 10, fill: '#8a7299', low: '#33284e', sheets: 1, step: 14 })
    S.house(p.at(w * .285, base + 3, .33), { w: 112, h: 112, roof: 80, wall: '#cdb7a2', tiles: '#5a6484', lean: .06 })
    p.cut(R(-6, base, w + 12, 20), { fill: '#7a5236', lift: 3 }); p.ink(`M0 ${base + 6} L${w} ${base + 5}`, { w: 1.4, a: .5, even: 1 })
    return s.light({ ambient: () => '#8b8096', lamps: () => [{ x: w * .5, y: gap, r: w * .5, i: .7, c: '#ffb06a' }], back: () => null, foot: () => null, shadow: () => null }).el
  })
}

/* ---------------------------------------------------------------- small things: 64 by 64, the middle at 0,0 */

const HEART = 'M0 14 C-6 7 -17 1 -17 -8 C-17 -16 -7 -19 0 -9 C7 -19 17 -16 17 -8 C17 1 6 7 0 14 Z'
const die = (p, face, s = 1) => {
  p = p.at(0, 0, s)
  p.cut('M-24 -22 L22.5 -24 L24 22.5 L-22.5 24 Z', { fill: '#d5412f', lift: 3, jit: .3 })
  if (face === 'star') p.cut(P.Path.star(0, 1, 16.5, .46), { fill: '#ffd98a', lift: 1.4, jit: 0 })
  else if (face === 'goat') S.goatHead(p.at(-8, 10, .42), { fill: '#fff0cf', horn: '#ffd98a' })
  else p.cut(E(0, 0, 3), { fill: '#8c2018', lift: 0, edge: 0 })
}
const head = (p, role) => S.head(p.at(0, 23, role === 'conjuror' ? .58 : .76), look(role, { look: .5 }))
const leaves = (p, c) => { p.cut('M2 6 L15 13 L11 1 Z', { fill: c || '#5f8a4c', lift: 1.5 }); p.cut('M-2 6 L-15 12 L-10 0 Z', { fill: '#4c7440', lift: 1.5 }) }
const ICON = {
  heart: p => { p = p.at(0, 3, 1.7); p.cut(HEART, { fill: '#cf3a2f', lift: 2.6, jit: .25 }); p.ink('M0 -8 L0 11', { w: 1.1, a: .35, c: '#4a0c10' }) },
  hole: p => p.at(0, 3, 1.7).cut(HEART, { fill: '#120b16', lift: 0, edge: .8, core: '#c9a47a', jit: .25 }),
  rose: p => {
    p = p.at(0, 0, 1.8); leaves(p)
    p.cut(S.leafy(p.s.r, 0, 0, 14, 13.5, 2.2, 9), { fill: '#f2b04a', lift: 2.2 }); p.cut(E(0, -.5, 9.5, 9), { fill: '#f7c56a', lift: 1.8 }); p.cut(E(.5, -1, 5, 4.6), { fill: '#ffe0a0', lift: 1.4 })
    p.ink('M-3 -1 Q0 -6 4 -2 Q6 3 0 4 Q-8 4 -8 -3 Q-6 -11 3 -10', { w: 1.6, a: .55, c: '#6b2a12' })
  },
  stem: p => { p.at(4, 0, 1, 14).cut('M-2 2 L2 2 L3.4 30 L-.6 30 Z', { fill: '#4c7440', lift: 1.5 }); ICON.rose(p.at(0, -7, .74)) },
  tomato: p => { p.cut('M-25 4 C-27 -14 -12 -19 0 -16 C13 -20 27 -13 25 5 C24 21 11 25 0 24 C-12 26 -24 20 -25 4 Z', { fill: '#d0402c', lift: 3 }); p.cut('M-16 -4 Q-14 -11 -6 -12 Q-12 -6 -13 2 Z', { fill: '#f08a62', lift: 0, edge: 0 }); p.cut(P.Path.star(0, -14, 14, .34, -80), { fill: '#5f8a4c', lift: 2 }); p.cut('M-2 -15 L-4 -27 L2 -28 L3 -15 Z', { fill: '#4c7440', lift: 1.5 }) },
  star: p => die(p, 'star'), blank: p => die(p, 'blank'), goat: p => die(p, 'goat'),
  mark: p => p.cut(P.Path.star(0, 2, 26, .46), { fill: '#ffd98a', lift: 2, jit: .2 }),
  tag: p => { p = p.at(0, 0, 1, -8); p.cut('M-28 0 L-14 -17 L27 -16 L27 17 L-14 17 Z', { fill: '#e8c98c', lift: 2 }); p.cut(E(-15, 0, 4.4), { fill: '#241318', lift: 0, edge: .5 }); p.ink('M-3 -5 L19 -5 M-3 5 L13 5', { w: 2.6, even: 1, a: .7 }) },
  scissors: p => { const z = p.at(6, 0, 1.02); [[14, -9], [-14, 9]].forEach((a, j) => { const f = j ? -1 : 1, c = z.at(0, 0, 1, f * 16); c.cut(`M-3 ${f * -1} L22 ${f * -3.5} L25 0 L-3 ${f * 3.5} Z`, { fill: '#fffaf0', lift: 1.5 }); c.at(-14, f * 3).cut(`${E(0, 0, 11, 8)} ${E(0, 0, 6.4, 4)}`, { fill: '#ee5a44', lift: 1.5 }) }); z.pin(0, 0, 3) },
  seal: p => { p.cut(S.leafy(p.s.r, 0, 0, 30, 29, 1.6, 13), { fill: '#d23a2e', lift: 3 }); p.cut(E(0, 0, 22), { fill: '#a8281f', lift: 0, edge: .8 }); S.goatHead(p.at(-6, 7, .35), { fill: '#e8705a', horn: '#e8705a' }) },
  letter: p => { p = p.at(0, 0, 1, -6); p.cut('M-27 -18 L27 -19 L28 18 L-27 19 Z', { fill: '#efdcae', lift: 3 }); p.ink('M-27 -18 L0 5 L27 -19', { w: 2.2, even: 1, a: .6 }); p.cut(E(0, 4, 8), { fill: '#c5342a', lift: 2 }) },
  pins: p => { [-19, 0, 19].forEach(x => p.pin(x, 0, 7)) },
  tick: p => p.ink('M-18 2 L-5 16 L20 -16', { w: 8, even: 1, c: '#a9cf7a', a: 1, atop: false }),
  /* props */
  lead: p => S.sword(p.at(-22, 20, .74, 52), 78),
  stagehand: p => S.rope(p.at(-2, 2, .84)),
  understudy: p => { const m = (y, c, a) => p.at(0, y, 1.25, a).cut('M0 -11 Q-8 -15 -17 -7 Q-15 -11 -18 -15 Q-8 -17 0 -13.5 Q8 -17 18 -15 Q15 -11 17 -7 Q8 -15 0 -11 Z', { fill: c, lift: 1.8 }); p.cut('M-26 -2 L26 -3 L24 22 L-24 23 Z', { fill: '#8d9a9c', lift: 3 }); p.cut('M-29 -6 L29 -7 L29 2 L-29 3 Z', { fill: '#a9b5b4', lift: 2 }); m(4, '#d9682c', -8); m(16, '#4a2a1c', 7); m(31, '#e9dcc0', -3) },
  conjuror: p => { p.cut('M-17 -4 C-28 8 -26 26 0 26 C26 26 28 8 17 -4 Z', { fill: '#54305c', lift: 3 }); p.cut('M-19 -8 L19 -9 L16 -1 L-17 0 Z', { fill: I.gamboge, lift: 2 }); for (const [x, y, s] of [[-12, -20, 8], [7, -24, 10], [18, -14, 6]]) p.cut(P.Path.star(x, y, s, .4), { fill: '#ffe08a', lift: 1.5 }) },
  musician: p => S.squeezebox(p.at(-3, 2, .74)),
  wardrobe: p => { p.cut('M-24 -8 L-18 -26 L-4 -14 L6 -29 L14 -13 L25 -20 L24 -4 Z', { fill: '#5f9a86', lift: 2 }); p.cut('M-8 -6 L2 -24 L14 -8 Z', { fill: I.madder, lift: 2 }); p.cut('M-29 -6 L29 -7 L28 25 L-28 25 Z', { fill: I.oak, lift: 3 }); p.cut('M-30 -7 L30 -8 L30 1 L-30 2 Z', { fill: '#a9753f', lift: 2 }); p.pin(0, 6, 4) },
  cheese: p => { p.cut('M-28 16 L-24 -8 L18 -22 L28 -6 L28 16 Z', { fill: '#e9b64a', lift: 3 }); p.cut('M-24 -8 L18 -22 L28 -6 Z', { fill: '#f6d787', lift: 1 }); for (const q of [[-12, 6, 4], [4, 0, 5], [17, 8, 4]]) p.cut(E(...q), { fill: '#b27a24', lift: 0, edge: .6 }) },
  claw: p => { p.cut('M-20 24 C-28 2 -10 -26 22 -28 C8 -14 4 2 2 20 Z', { fill: '#e9dcc0', lift: 3 }); p.ink('M-14 18 Q-12 -4 12 -22', { w: 1.8, a: .45 }); p.cut('M-24 14 L6 12 L6 19 L-23 22 Z', { fill: '#a9793d', lift: 2 }) },
  glasses: p => { p.cut('M-26 -14 L-4 -16 L-2 14 L-28 16 Z', { fill: '#54305c', lift: 3 }); p.cut('M4 -16 L26 -14 L28 16 L2 14 Z', { fill: '#54305c', lift: 3 }); p.cut(R(-7, -7, 14, 8), { fill: I.brass, lift: 2 }); for (const x of [-15, 15]) { p.cut(E(x, 16, 13, 6), { fill: I.brass, lift: 1.5 }); p.cut(E(x, 16, 9, 3.6), { fill: '#bfe0e2', lift: 0, edge: .4 }) } },
  doorknob: p => { p.cut(E(0, 8, 20), { fill: '#8a5a1f', lift: 2 }); p.cut(E(0, -2, 22), { fill: I.brass, lift: 3 }); p.cut(E(-6, -9, 7, 5), { fill: '#fff0b8', lift: 0, edge: 0 }) },
  sweets: p => { p.cut('M-20 -8 L-16 -26 L-8 -18 L0 -28 L8 -18 L17 -26 L20 -8 L24 26 L-24 26 Z', { fill: '#efe0bd', lift: 3 }); p.hatch('M-22 -6 L22 -6 L24 24 L-24 24 Z', { a: 90, gap: 12, w: 4, k: .8, c: '#9a5aa0' }); p.cut('M-21 -10 L21 -11 L21 -5 L-21 -4 Z', { fill: I.madder, lift: 1.5 }) },
  sweetpea: p => { p.cut('M-2 -4 L2 -4 L5 30 L0 30 Z', { fill: '#5f8a4c', lift: 1.5 }); p.cut(S.leafy(p.s.r, -9, -10, 14, 12, 3, 9), { fill: '#d982a8', lift: 2 }); p.cut(S.leafy(p.s.r, 10, -14, 13, 12, 3, 9), { fill: '#eda6c4', lift: 2 }); p.cut(E(1, -5, 7, 9), { fill: '#a94a82', lift: 2 }) },
  ticket: p => { p = p.at(0, 0, 1, -9); p.cut('M-29 -15 L29 -16 L29 -5 Q22 0 29 5 L29 15 L-29 16 L-29 5 Q-22 0 -29 -5 Z', { fill: '#e2a24c', lift: 3 }); p.ink('M-14 -6 L16 -6 M-14 3 L8 3', { w: 3, even: 1, a: .65 }); p.cut(P.Path.star(18, 5, 6, .45), { fill: '#7c1712', lift: 0, edge: 0 }) },
  pages: p => { S.sheetOfPaper(p.at(-20, -26, 1, -8), 32, 42, { lines: 3, word: '9' }); S.sheetOfPaper(p.at(-10, -22, 1, 7), 32, 42, { lines: 3, word: '1' }) },
  mallet: p => { p = p.at(0, 0, 1, 24); p.cut('M-4 -8 L4 -8 L5 32 L-4 32 Z', { fill: I.oak, lift: 2 }); p.cut('M-24 -26 L24 -27 L25 -6 L-25 -5 Z', { fill: '#a9753f', lift: 3 }); p.ink('M-19 -25 L-19 -7 M19 -25 L19 -8', { w: 2, a: .6, even: 1 }) },
  eleventh: p => { p = p.at(0, 0, 1, 18); p.cut('M-3 30 L-4 4 L-9 -2 L-6 -5 L-1 -1 L-2 -31 L2 -31 L4 2 L4 30 Z', { fill: '#cfd4d2', lift: 3 }); p.pin(0, 6, 4.5) },
  onion: p => { p.cut('M0 -28 C4 -14 27 -10 26 8 C25 22 12 26 0 26 Z', { fill: '#c58a3c', lift: 3 }); p.cut('M0 -26 C-4 -14 -22 -8 -22 8 C-22 21 -10 26 0 26 Z', { fill: '#f1e6cf', lift: 2 }); p.ink('M-3 -12 Q-16 -4 -15 9 Q-13 19 -3 22 M-3 -2 Q-9 3 -9 9 Q-8 15 -3 17', { w: 2, a: .4 }) },
  boot: p => { p.cut('M-15 -28 L9 -29 L10 4 Q28 6 28 20 L-16 21 Z', { fill: '#4a2f28', lift: 3 }); p.cut('M-17 20 L29 19 L29 26 L-17 27 Z', { fill: '#2a1a1c', lift: 1.5 }); p.cut('M-17 -29 L11 -30 L11 -21 L-17 -20 Z', { fill: I.oak, lift: 1.5 }) },
  parcel: p => { p.cut('M-25 -18 L25 -20 L26 22 L-25 23 Z', { fill: '#b98a4e', lift: 3 }); p.ink('M0 -19 L1 22 M-25 1 L26 0', { w: 3, even: 1, a: .6, c: '#6b1a18' }) },
}
for (const role of Object.keys(LOOK)) ICON[`face-${role}`] = p => head(p, role)
/* what each prop looks like, by the id it's sent with; a role's own prop is just 'prop' */
const prop = (id, role) => id === 'prop' ? role : ICON[id] && !LOOK[id] ? id : 'parcel'

function icon(name, size) {
  size = Math.round(size)
  return keep(`i|${name}|${size}`, 90, () => {
    const s = new P.Sheet({ x: -32, y: -32, w: 64, h: 64, pad: 0, seed: 5, k: size / 64 * Math.min(3, dpr) })
    ;(ICON[name] || ICON.parcel)(s.pen, s)
    s.light(null, { shadow: [{ x: 0, y: 2, b: 4, a: .6 }] })
    return s.c.toDataURL()
  })
}

/* ---------------------------------------------------------------- posters for the shelf */

const SCENE = {
  dragon: (p, w, h) => { p.cut(E(w * .66, h * .42, h * .27), { fill: '#f3dca0', lift: 2 }); S.hill(p, { pts: [[-10, h * .8], [w * .2, h * .62], [w * .36, h * .5], [w * .6, h * .78], [w + 10, h * .7]], base: h + 10, fill: '#4d3a63', low: '#241c3c', sheets: 1, step: 14 }); S.dragon(p.at(w * .62, h * .36, h / 120), '#1c1020'); S.house(p.at(w * .24, h + 3, h / 330), { w: 112, h: 112, roof: 80, wall: '#b9a28e', tiles: '#5a3a44', lean: .06 }); S.house(p.at(w * .42, h + 5, h / 400), { w: 112, h: 90, roof: 90, wall: '#a8937f', tiles: '#7c3a30', lean: -.05 }) },
  house: (p, w, h) => {
    p.cut(R(-4, h * .82, w + 8, h * .3), { fill: '#6b4330', lift: 3 })
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) p.cut(`M${w / 2 + s * (w * .5 - i * w * .055)} -4 L${w / 2 + s * (w * .5 - (i + 1) * w * .055)} -4 L${w / 2 + s * (w * .5 - (i + 1.2) * w * .05)} ${h * .86} L${w / 2 + s * (w * .5 - i * w * .05)} ${h * .86} Z`, { fill: i % 2 ? '#8c2b24' : '#6e1f1e', lift: 2 })
    const x = w / 2; p.cut(R(x - 2, h * .26, 4, h * .58), { fill: '#241318', lift: 2 }); p.cut(`M${x - 13} ${h * .85} L${x + 13} ${h * .85} L${x + 9} ${h * .79} L${x - 9} ${h * .79} Z`, { fill: '#241318', lift: 2 }); p.cut(E(x, h * .22, h * .085), { fill: '#ffe9a8', lift: 1 }); p.bloom(x, h * .22, h * .62, '#ffd98a', .75)
    for (let i = 0; i < 7; i++) { const u = w * (.2 + i * .1); p.cut(`M${u - 3} ${h * .98} L${u + 3} ${h * .98} L${u + 3} ${h * .9} L${u - 3} ${h * .9} Z`, { fill: '#f3e2bd', lift: 1 }); if (i < 5) p.bloom(u, h * .87, h * .2, '#ffb45a', .9) }
  },
  duchess: (p, w, h) => {
    p.cut(R(-4, h * .72, w + 8, h * .4), { fill: '#e9dcc0', lift: 3 }); for (let i = 0; i < 9; i++) p.cut(`M${w * i / 8 - w * .07} ${h * .74} Q${w * i / 8} ${h * .92} ${w * i / 8 + w * .07} ${h * .74} Z`, { fill: '#d8c8a2', lift: 1.5 })
    S.person(p.at(w * .5, h * 1.28, h / 150), { coat: '#7c2a52', ruff: '#fff6e0', hairKind: 'bun', hair: '#d9a441', look: -.5, rod: false, mouth: 'flat', brow: 6, l: [150, -40], holdL: q => q.at(0, 0, 1).cut('M-12 -6 L10 -10 L13 10 L-9 13 Z', { fill: '#fff6e0', lift: 2 }), extra: (q, y) => { for (const x of [-14, -5, 5, 14]) q.cut(E(x, y - 61 + Math.abs(x) * .22, 4), { fill: I.gamboge, lift: 1.5 }) } })
    for (const s of [-1, 1]) { const x = w * .5 + s * w * .33; p.cut(R(x - 3, h * .36, 6, h * .38), { fill: I.brass, lift: 2 }); p.cut(R(x - 4, h * .22, 8, h * .16), { fill: '#fff0cf', lift: 1.5 }); p.bloom(x, h * .18, h * .34, '#ffd08a', .95) }
  },
}
function poster(id, w, h) {
  return keep(`o|${id}|${w}|${h}`, 6, () => {
    const s = new P.Sheet({ x: 0, y: 0, w, h, pad: 0, seed: 31, k: Math.min(2, dpr) }), p = s.pen
    p.cut(R(-2, -2, w + 4, h + 4), { fill: id === 'duchess' ? '#3c4f4c' : id === 'house' ? '#2a1a2c' : '#2c4470', to: id === 'dragon' ? '#1a2446' : undefined, lift: 0, edge: 0 })
    if (SCENE[id]) SCENE[id](p, w, h)
    else S.wagon(p.at(w * .5, h * .96, h / 330), {})
    return s.light({ ambient: () => '#a898a8', lamps: () => [{ x: w / 2, y: h * .9, r: w * .7, i: .5, c: '#ffb878' }], back: () => null, foot: () => null, shadow: () => null }).el
  })
}
return { card, icon, puppet, wings, stage, poster, prop, roles: Object.keys(LOOK) }
})()
