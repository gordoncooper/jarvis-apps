// Every sort of screen a phone can show, with awkward names, on three sizes of phone, the smallest of
// them with its letters set to 130%. Needs Playwright and Chromium.
//
//   BUN=path/to/bun node test/phones.mjs [folder for screenshots]
//
// What it looks for: anything off the side or cut short, buttons too small for a thumb, something that
// isn't words, no room left for the screen itself, and more below without the page saying so.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { chromium } = createRequire(import.meta.url)('playwright')
const root = fileURLToPath(new URL('..', import.meta.url)), web = join(root, 'src/web'), [shots = mkdtempSync(join(tmpdir(), 'game-night-phones-'))] = process.argv.slice(2)
const { shelf, views } = JSON.parse(execFileSync(process.env.BUN ?? 'bun', [join(root, 'test/awkward.ts')], { maxBuffer: 1 << 26 }))
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
const browser = await chromium.launch()

/** What's wrong with the screen as it stands. Runs in the page. */
function look() {
  const wide = innerWidth, out = [], body = document.querySelector('#body'), dock = document.querySelector('#dock'), over = body.scrollHeight - body.clientHeight
  if (document.documentElement.scrollWidth > wide + 1) out.push(`the page is ${document.documentElement.scrollWidth} wide`)
  if (dock.classList.contains('further') !== (over > 24 && !body.querySelector('.stay, .tray'))) out.push(`${over} more below, and the page says otherwise`)
  if (dock.getBoundingClientRect().bottom > innerHeight + 2) out.push('the buttons are below the screen')
  if (body.getBoundingClientRect().height < 200) out.push(`only ${Math.round(body.getBoundingClientRect().height)} left for the screen`)
  const words = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT)
  for (let n; (n = words.nextNode());) if (/^(-?\d|undefined|null|NaN|true|false)$|\[object/.test(n.data.trim())) out.push(`not words: ${n.data}`)
  for (const el of document.querySelectorAll('#body *, #dock *, #top *')) {
    const q = el.getBoundingClientRect(), text = el.textContent.trim(), called = `${el.className || el.tagName} “${text.slice(0, 30)}”`
    if (!q.width || !q.height || getComputedStyle(el).visibility === 'hidden' || el.closest('.sr')) continue
    // A very long name ends in three dots, and what stands after it goes too.
    if (getComputedStyle(el.parentElement).textOverflow === 'ellipsis') continue
    if (text && (q.left < -2 || q.right > wide + 2)) out.push(`off the side: ${called}`)
    if (/BUTTON|INPUT|TEXTAREA/.test(el.tagName) && (q.height < 40 || q.width < 40)) out.push(`small for a thumb: ${called} ${Math.round(q.width)}×${Math.round(q.height)}`)
    if (text && !el.children.length && getComputedStyle(el).overflow !== 'visible' && el.scrollWidth > el.clientWidth + 2) out.push(`cut short: ${called}`)
  }
  return [...new Set(out)]
}

let bad = 0
async function phone(width, height, letters) {
  const name = `${width}x${height}${letters === 1 ? '' : ` at ${letters * 100}%`}`, folder = join(shots, name.replace(/ at |%/g, '-').replace(/-$/, ''))
  mkdirSync(folder, { recursive: true })
  const page = await (await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true })).newPage()
  page.on('pageerror', e => { bad++; console.log(name, 'ERROR', e.message) })
  await page.route('**/*', route => {
    const { pathname } = new URL(route.request().url()), file = join(web, pathname === '/ABCD' ? 'phone.html' : pathname)
    return existsSync(file) ? route.fulfill({ contentType: TYPES[extname(file)] ?? 'text/html', body: readFileSync(file) }) : route.fulfill({ status: 404 })
  })
  let line
  await page.routeWebSocket(/\/ws/, ws => { line = ws; ws.onMessage(() => {}) })
  await page.goto('http://phone/ABCD')
  while (!line) await page.waitForTimeout(50)
  await page.waitForTimeout(500)
  if (letters !== 1) await page.addStyleTag({ content: `html { font-size: ${100 * letters}% !important }` })
  for (const [i, { sort, view }] of views.entries()) {
    line.send(JSON.stringify({ t: 'view', v: view, shelf: view.at === 'foyer' ? shelf : undefined }))
    await page.waitForTimeout(80)
    // A whisper lies on top of the screen until it's been read.
    await page.evaluate(() => { for (let n = 0; n < 3 && document.querySelector('#letters').children.length; n++) T.tuck() })
    // And everything slides in, which takes a moment.
    await page.waitForTimeout(550)
    const wrong = await page.evaluate(look)
    if (wrong.length) { bad++; console.log(name, String(i).padStart(3, '0'), sort, wrong.slice(0, 4)) }
    await page.screenshot({ path: join(folder, `${String(i).padStart(3, '0')}.png`) })
  }
}
await Promise.all([phone(390, 844, 1), phone(360, 640, 1), phone(320, 568, 1.3)])
await browser.close()
console.log(`${views.length} screens on three phones, ${bad} to look at, and their pictures are in ${shots}`)
process.exit(bad ? 1 : 0)
