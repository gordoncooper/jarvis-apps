// The TV's page in the browsers old TVs have inside. LG's sets from 2020 have Chromium 68, Samsung's
// from 2020 and 2021 have 69 and 76, so this runs 68, 80 and 85, which npm carries as small builds for
// a cloud's functions. Playwright can't drive anything that old, so there's a small driver here.
//
//   BUN=path/to/bun node test/old-browsers.mjs [folder for screenshots] [68|80|85 ...]
//
// It looks at the foyer, and at a sample evening with every socket refused. What it checks: the page
// starts, no script fails, the story is told and moves, and the letters are as wide as they should be. In these
// browsers a variable font's letters pile up on top of each other, which is why ours aren't.
import { execFileSync, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'

const BUILDS = { 68: '1.4.0', 80: '2.1.1', 85: '5.2.1' }
const [shots = mkdtempSync(join(tmpdir(), 'game-night-old-')), ...which] = process.argv.slice(2)
const root = fileURLToPath(new URL('..', import.meta.url)), bun = process.env.BUN ?? 'bun'
const PORT = Number(process.env.PORT ?? 18090), STAND = PORT + 1, base = `http://localhost:${PORT}`
const sleep = ms => new Promise(f => setTimeout(f, ms)), wrong = []
const check = (yes, what) => { console.log(yes ? '  ok   ' : '  WRONG', what); if (!yes) wrong.push(what) }
mkdirSync(shots, { recursive: true })

/** One of those builds, unpacked once and kept in the temporary folder. */
function browser(version) {
  const dir = join(tmpdir(), `chrome-aws-lambda-${version}`), exe = join(dir, 'chromium')
  if (existsSync(exe)) return exe
  mkdirSync(dir, { recursive: true })
  execFileSync('npm', ['pack', `chrome-aws-lambda@${version}`, '--silent'], { cwd: dir })
  execFileSync('tar', ['xzf', `chrome-aws-lambda-${version}.tgz`], { cwd: dir })
  const bin = join(dir, 'package/bin'), file = readdirSync(bin).find(f => /^chromium.*\.br$/.test(f))
  // From 80 on it draws through a library of its own, which has to lie beside it.
  if (existsSync(join(bin, 'swiftshader.tar.br'))) execFileSync('tar', ['xf', '-', '--one-top-level=swiftshader'], { cwd: dir, input: brotliDecompressSync(readFileSync(join(bin, 'swiftshader.tar.br'))) })
  writeFileSync(exe, brotliDecompressSync(readFileSync(join(bin, file))))
  chmodSync(exe, 0o755)
  return exe
}
/** Just enough of the DevTools protocol: send(method, params), and what a page threw. */
async function page(port) {
  const { webSocketDebuggerUrl } = await (await fetch(`http://127.0.0.1:${port}/json/new`)).json()
  const ws = new WebSocket(webSocketDebuggerUrl), waiting = new Map(), errors = []
  await new Promise((yes, no) => { ws.onopen = yes; ws.onerror = no })
  let n = 0
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (m.id) { waiting.get(m.id)(m.result ?? m.error); waiting.delete(m.id) }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
  }
  const send = (method, params = {}) => new Promise((yes, no) => { waiting.set(++n, yes); setTimeout(no, 60_000, new Error(`${method} was never answered`)); ws.send(JSON.stringify({ id: n, method, params })) })
  for (const domain of ['Page', 'Runtime']) await send(`${domain}.enable`)
  await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
  return {
    errors, send,
    ask: async expression => (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value,
    shot: async name => writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')),
  }
}
const up = async url => { for (let i = 0; i < 100; i++) { try { if ((await fetch(url)).ok) return } catch { /* not yet */ } await sleep(100) } throw new Error(`${url} never came up`) }
const until = async (p, expression, ms = 30_000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(200)) if (await p.ask(expression)) return true; return false }

/** How wide a few words are, in each of the three cuts. */
const WIDTHS = `document.fonts.ready.then(function () { var g = document.createElement('canvas').getContext('2d'); return ['900 164px Besley', '600 40px Caslon', '700 40px Caslon'].map(function (f) { g.font = f; return Math.round(g.measureText(f[0] === '9' ? 'BKTW' : 'or type these four letters').width) }) })`
const REAL = [643, 395, 405]
const REFUSE = `window.WebSocket = function () { var me = this, on = {}; me.readyState = 0; me.addEventListener = function (t, f) { on[t] = f }; me.close = me.send = function () {}; setTimeout(function () { me.readyState = 3; if (on.close) on.close({}); if (me.onclose) me.onclose({}) }, 40) }`

const run = (file, env) => spawn(bun, [join(root, file)], { env: { ...process.env, QUIET: '1', ...env }, stdio: ['ignore', 'ignore', 'inherit'] })
const mine = [run('test/standin.ts', { PORT: String(STAND) }), run('src/server.ts', { PORT: String(PORT), DATA_DIR: mkdtempSync(join(tmpdir(), 'game-night-data-')), MODEL: `localhost:${STAND}`, VOICE: `localhost:${STAND}`, STUDIO: '' })]
try {
  await up(`http://localhost:${STAND}/v1/models`); await up(`${base}/healthz`)
  for (const [i, old] of (which.length ? which : Object.keys(BUILDS)).entries()) {
    const port = PORT + 10 + i, b = spawn(browser(BUILDS[old]), ['--headless', '--no-sandbox', '--disable-gpu', '--autoplay-policy=no-user-gesture-required', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'old-'))}`, 'about:blank'], { stdio: 'ignore' })
    mine.push(b)
    await up(`http://127.0.0.1:${port}/json/version`)
    console.log((await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).Browser)
    const p = await page(port)
    await p.send('Page.navigate', { url: base })
    check(await until(p, `document.body && document.body.getAttribute('data-ready') === '1' && !!document.querySelector('.foyer .code')`), 'the foyer opens')
    const wide = await p.ask(WIDTHS)
    check(wide?.every((w, k) => Math.abs(w - REAL[k]) < REAL[k] * .04), `its letters are as wide as they should be (${wide})`)
    await sleep(2500); await p.shot(`${old}-foyer`)
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: REFUSE })
    await p.send('Page.navigate', { url: `${base}/?source=sample&adventure=dragon` })
    check(await until(p, `!!document.querySelector('.tale') && /[a-z]{3}/.test(document.querySelector('.tale').textContent)`, 40_000), 'a story starts without a socket')
    check(await until(p, `(function () { var t = document.querySelector('.tale p'); return Sound.said() > 2 && /[a-z]{3}/.test(t.textContent) })()`), 'somebody tells it')
    await sleep(15_000); await p.shot(`${old}-story`)
    const was = await p.ask(`document.querySelector('.tale').textContent`)
    check(await until(p, `document.querySelector('.tale').textContent !== ${JSON.stringify(was)}`, 40_000), 'and goes on')
    check(!p.errors.length, `no script fails ${p.errors.join(' | ')}`)
    b.kill()
  }
} finally { for (const p of mine) p.kill() }
console.log(wrong.length ? `${wrong.length} wrong` : 'all well', 'and the pictures are in', shots)
process.exit(wrong.length ? 1 : 0)
