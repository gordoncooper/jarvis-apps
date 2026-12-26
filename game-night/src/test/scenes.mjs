// Draws scenes in a headless browser, as the TV hangs them, and says how long each took and how
// many sheets it's made of. For whoever is cutting one. Needs Playwright and Chromium.
//
//   node test/scenes.mjs <folder> [scene, or story, ...]      node test/scenes.mjs /tmp/shots dragon/yard
//
// BURNT=6 shows it with one candle left; BARE=1 leaves out the hero, the goat and the proscenium.
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const web = fileURLToPath(new URL('../src/web/', import.meta.url))
const [out, ...want] = process.argv.slice(2), burnt = Number(process.env.BURNT ?? 1), bare = !!process.env.BARE
mkdirSync(out, { recursive: true })
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const PAGE = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/kit/theatre.css"><div id="stage"></div><div id="house"></div>${['kit/paper', 'kit/scenery', 'kit/theatre', 'kit/scene', 'scenes/dragon', 'scenes/house', 'scenes/duchess'].map(f => `<script src="/${f}.js"></script>`).join('')}`

const browser = await chromium.launch()
let failed = false
const open = async () => {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
  page.on('pageerror', e => { failed = true; console.log('  ERROR', e.message) })
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url()), file = join(web, pathname)
    return pathname === '/' ? route.fulfill({ contentType: 'text/html', body: PAGE }) : existsSync(file) ? route.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) }) : route.fulfill({ status: 404 })
  })
  await page.goto('http://stage/')
  await page.evaluate(() => document.fonts.load('900 20px Besley'))
  return page
}
let page = await open()
const ids = (await page.evaluate(() => Object.keys(Scenes))).filter(id => !want.length || want.some(w => id === w || id.startsWith(`${w}/`)))
for (const id of ids) {
  const did = await page.evaluate(({ id, burnt, bare }) => {
    const stage = document.getElementById('stage'), P = Paper, S = Scenery, T = Theatre, t = performance.now()
    const b = Stage.build(id, { candles: 7, burnt }), ms = Math.round(performance.now() - t)
    const put = x => { x.el.style.setProperty('--dx', x.drift || 0); stage.appendChild(x.el); return x }
    b.sheets.forEach(put)
    if (!bare) {
      const lead = new P.Sheet({ x: b.spot[0] - 115, y: b.spot[1] - 330, w: 230, h: 364, pad: 44, z: .02, seed: 11, cls: 'puppet' })
      S.person(lead.pen.at(b.spot[0], b.spot[1], 1.2), { coat: '#f4e2ba', to: '#d8b27e', cape: S.INK.madder, hat: 'feather', ruff: '#fff6e0', belt: S.INK.umber, mouth: 'smile', hairKind: 'long', hair: '#6b3a22', look: .7 })
      lead.light(b.rig); put(lead)
      if (b.goat) { const g = new P.Sheet({ x: b.goat.x - 110, y: b.goat.y - 210, w: 260, h: 240, pad: 44, z: .1, seed: 8 }); S.goat(g.pen.at(b.goat.x, b.goat.y, b.goat.s || 1), {}); g.light(b.rig); put(g) }
      T.frontOfHouse({ put, stage, house: document.getElementById('house'), lights: b.lights, rig: b.rig, open: Stage.OPEN, company: [], as: a => a, cast: {}, motto: '', card: false })
    }
    return { ms, sheets: b.sheets.length }
  }, { id, burnt, bare })
  await page.waitForTimeout(250)
  await page.screenshot({ path: join(out, `${id.replace('/', '-')}.png`) })
  console.log(id.padEnd(20), `${did.ms} ms`, `${did.sheets} sheets`)
  await page.close(); page = await open()
}
await browser.close()
process.exit(failed ? 1 : 0)
