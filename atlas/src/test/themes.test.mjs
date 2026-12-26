// Every theme must carry everything the interface can show and do: a theme changes how it looks, never what is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEMES, themeOf } from '../src/themes/index.js';
import { HOOKS, CONTROLS, TIMELINE, PARTS } from '../src/themes/contract.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const count = (s, x) => s.split(x).length - 1;
/** A selector list, cut at the commas that are not inside parentheses. */
const selectors = (s) => { let d = 0; return [...s].map((c) => { d += (c === '(') - (c === ')'); return c === ',' && !d ? '\n' : c; }).join('').split('\n').map((x) => x.trim()).filter(Boolean); };
const plain = (h) => h.replace(/<wbr>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('the first theme is the default, and an unknown choice falls back to it', () => {
  assert.equal(THEMES[0].id, 'default');
  assert.equal(themeOf('gone'), THEMES[0]);
  assert.equal(themeOf(null), THEMES[0]);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
});

// What a part gets but need not write out: flags, numbers it draws, and names for its own use.
const SILENT = new Set(['type', 'key', 'of', 'pick', 'metric', 'spark', 'max', 'x', 'i', 'tags.k', 'items.kind', 'clear']);
// Atlas's own codes, never a name from the cluster: these alone may go into HTML as they are.
const OURS = new Set(['type', 'key', 'pick', 'css', 'shapes', 's', 'sev', 'go', 'ks', 'devices.k', 'lenses.id', 'layers.id', 'switch.id', 'switches.id']);
/** The attribute each thing in a part acts through, and the field it carries. */
const ACTS = { themes: ['settheme', 'id'], elevations: ['alt', 'i'], kpis: ['kpi', 'go'], results: ['result', 'i'], found: ['go', 'id'], devices: ['go', 'id'], uses: ['go', 'id'], rows: ['go', 'id'], more: ['go', 'id'], trace: ['go', 'id'], lenses: ['lens', 'id'] };

for (const t of THEMES) {
  test(`theme ${t.id}: the frame has every hook and control`, () => {
    assert.ok(t.name && typeof t.insets === 'function');
    for (const id of Object.keys(HOOKS)) assert.equal(count(t.frame, `id="${id}"`), 1, `id="${id}": ${HOOKS[id]}`);
    for (const c of CONTROLS) assert.ok(t.frame.includes(c), c);
    for (const k of TIMELINE) assert.equal(count(t.frame, `data-tl="${k}"`), 1, `data-tl="${k}"`);
    assert.equal(count(t.frame, 'data-act="themes"'), 1, 'one control opens the theme list');
    assert.equal(count(t.frame, 'data-fold="timeline"'), 1, 'one button collapses the timeline');
    for (const m of ['cpu', 'temp', 'mem', 'net', 'power', 'disk']) assert.ok(t.colors.spark[m], `colors.spark.${m}`);
    assert.ok(t.colors.bad && t.colors.track && t.colors.none.length === 3);
    const hex = /^#[0-9a-f]{6}$/, { sky, haze, grid, glow } = t.backdrop;
    assert.ok(sky.length === 3 && [...sky, haze, glow[0]].every((c) => hex.test(c)) && glow[1] >= 0 && glow[1] <= 1, 'backdrop');
    assert.ok(grid.length === 2 && grid.flat().length === 6 && grid.flat().every((v) => v >= 0), 'backdrop.grid');
  });

  test(`theme ${t.id}: every part shows all it is given`, () => {
    const html = (blocks) => blocks.map((b) => { assert.ok(t.parts[b.type], `a part for ${b.type}`); return t.parts[b.type](b, html); }).join('');
    for (const [name, data] of Object.entries(PARTS)) {
      assert.equal(typeof t.parts[name], 'function', `parts.${name}`);
      const out = plain(t.parts[name](data, html));
      const see = (v, what) => assert.ok(out.includes(String(v)), `parts.${name} leaves out ${what}: ${v}`);
      (function walk(v, key, parent) {
        if (v == null || typeof v === 'boolean' || SILENT.has(key) || SILENT.has(`${parent}.${key}`)) return;
        if (name === 'contents' && v === 'zones') return;      // no rows, nothing to open: its id does nothing
        if (Array.isArray(v)) v.forEach((x) => walk(x, key, parent));
        else if (typeof v === 'object') for (const k in v) walk(v[k], k, key);
        else see(v, key);
      })(data, name);
      const act = ACTS[name];
      if (act) for (const x of data.items) see(`data-${act[0]}="${x[act[1]]}"`, 'its action');
    }
    const { card, crumbs, choice, layers, findings, details, contents, incident, gpus } = Object.fromEntries(Object.keys(PARTS).map((k) => [k, t.parts[k](PARTS[k], html)]));
    for (const a of ['fly', 'xray', 'back', 'deselect', 'copy']) assert.ok(card.includes(`data-act="${a}"`), `card: ${a}`);
    assert.ok(card.includes('data-spark="0"') && /data-hold/.test(card), 'card: sparklines, and a live list that holds still');
    assert.ok(crumbs.includes('data-crumb="0"') && !crumbs.includes('data-crumb="1"'));
    for (const v of ['cpu', 'temp']) assert.ok(choice.includes(`data-mode="${v}"`));
    assert.ok(layers.includes('data-group="reach,dnsq"') && layers.includes('id="ly-reach"'));
    assert.ok(findings.includes('data-act="unpin"') && findings.includes('data-go="pod:a/b"'));
    assert.ok(details.includes('data-act="unpin"') && details.includes('data-sec="hosts"') && details.includes('data-go="svc:a/b"'));
    assert.ok(/data-details="hosts"[^>]*aria-expanded="true"/.test(contents) && /data-details="policy"[^>]*aria-expanded="false"/.test(contents) && !contents.includes('data-details="zones"'), 'contents: a button for what has rows');
    assert.ok(incident.includes('data-go="rt:a/b"') && incident.includes('data-act="copy"') && gpus.includes('data-go="pod:a/b"'));
    const off = (x) => t.parts.offline({ ...PARTS.offline, ...x }, html);
    assert.ok(/data-act="offline"[^>]*aria-expanded="true"/.test(off({})) && off({}).includes('data-go="pod:a/b"'));
    assert.ok(/aria-expanded="false"/.test(off({ open: false })) && !off({ open: false }).includes('data-go'), 'offline: closed, one line');
    assert.ok(!off({ open: false, groups: [] }).includes('data-act'), 'offline: nothing to open, no button');
    assert.ok(plain(t.parts.findings({ ...PARTS.findings, incidents: [] }, html)).includes(PARTS.findings.clear));
    assert.ok(t.parts.uses({ items: [], empty: 'No readings yet.' }, html).includes('No readings yet.'));
    assert.ok(t.parts.results({ items: [] }, html).length > 0, 'results: something to say when nothing matches');
  });

  test(`theme ${t.id}: its stylesheet stays inside it`, () => {
    assert.ok(read('shell/atlas.css').includes(`themes/${t.id}/theme.css`), 'imported in shell/atlas.css');
    const css = read(`themes/${t.id}/theme.css`).replace(/\/\*[^]*?\*\//g, ''), own = `.atlas-${t.id}`;
    const bare = css.replace(/@font-face\s*\{[^}]*\}/g, '').replace(/@keyframes\s+([\w-]+)\s*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, (_, n) => { assert.ok(n.startsWith(`atlas-${t.id}-`), `@keyframes ${n}`); return ''; });
    for (const [, sel] of bare.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const s of selectors(sel.replace(/\s+/g, ' '))) assert.match(s, new RegExp(`^\\${own}(?![\\w-])`), s);
    assert.doesNotMatch(bare, /\.(stage|labels|lb|tip|load)\b/, 'the world and its labels are not the theme\'s');
  });

  test(`theme ${t.id}: a hidden checkbox stays with its label`, () => {
    // without a positioned label the browser scrolls the whole panel to reach the box it focuses
    const css = read(`themes/${t.id}/theme.css`).replace(/\/\*[^]*?\*\//g, ''), rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sel, body]) => selectors(sel).map((s) => [s, body]));
    const hidden = rules.filter(([s, body]) => / input$/.test(s) && /position:\s*absolute/.test(body)).map(([s]) => s.replace(/ input$/, ''));
    assert.ok(hidden.length);
    for (const label of hidden) assert.ok(rules.some(([s, body]) => s === label && /position:\s*relative/.test(body)), `${label} needs position:relative`);
  });

  test(`theme ${t.id}: it only draws`, () => {
    const dir = new URL(`../src/themes/${t.id}/`, import.meta.url), js = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => read(`themes/${t.id}/${f}`)).join('\n');
    for (const [, from] of js.matchAll(/^(?:import\b|export\s*[{*])[^'";]*['"]([^'"]+)['"]/gm)) assert.match(from, /^(\.\/|\.\.\/default\/|\.\.\/shared\.js$|\.\.\/\.\.\/core\/util\.js$)/, `imports ${from}: a theme is handed all it needs`);
    assert.doesNotMatch(js, /\b(document|window|localStorage|sessionStorage)\.|\b(fetch|addEventListener|setInterval|setTimeout|import)\(/, 'behavior is the shell\'s');
    assert.doesNotMatch(t.frame, /<(script|style|link|iframe|img)\b|\son\w+=/, 'the frame is markup only');
  });

  test(`theme ${t.id}: a name from the cluster cannot become HTML`, () => {
    const html = (blocks) => blocks.map((b) => t.parts[b.type](b, html)).join('');
    const spoil = (v, k, part) => {
      if (typeof v === 'string') return OURS.has(k) || OURS.has(`${part}.${k}`) || /^#[0-9a-f]{6}$/.test(v) ? v : v + '<q>';
      if (Array.isArray(v)) return v.map((x) => spoil(x, k, part));
      return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([q, x]) => [q, spoil(x, q, v.type ?? part)])) : v;
    };
    for (const [name, data] of Object.entries(PARTS)) assert.ok(!t.parts[name](spoil(data, name, name), html).includes('<q>'), `parts.${name}: esc() every text`);
  });

  test(`theme ${t.id}: no filters, Chrome repaints them with every reading`, () => {
    assert.doesNotMatch(read(`themes/${t.id}/theme.css`).replace(/\/\*[\s\S]*?\*\//g, ''), /[\s;{-]filter\s*:/);
    for (const f of fs.readdirSync(new URL(`../src/themes/${t.id}/`, import.meta.url)).filter((x) => x.endsWith('.js'))) assert.doesNotMatch(read(`themes/${t.id}/${f}`), /<filter|\bfilter\s*[:=]/, f);
  });

  test(`theme ${t.id}: it brings its own files`, () => {
    const css = read(`themes/${t.id}/theme.css`), at = `themes/${t.id}/fonts`, has = fs.existsSync(new URL(`../src/${at}`, import.meta.url));
    for (const [, u] of css.matchAll(/url\(\s*['"]?([^'")]+)/g)) assert.match(u, /^(\.\.?\/fonts\/[\w.-]+\.woff2$|\.\/img\/[\w.-]+\.avif$|data:|#)/, `${u}: Atlas runs without the internet`);
    assert.doesNotMatch(css, /@import/);
    if (has) assert.ok(fs.readdirSync(new URL(`../src/${at}`, import.meta.url)).some((f) => /^(OFL|LICENSE)/.test(f)), `${at}: the fonts' license beside them`);
  });
}

test('fonts: one name, one file, one license', () => {
  const at = (d) => new URL('../src/' + d, import.meta.url), dirs = ['shell/fonts', 'themes/fonts', ...THEMES.map((t) => `themes/${t.id}/fonts`)].filter((d) => fs.existsSync(at(d)));
  const files = dirs.flatMap((d) => fs.readdirSync(at(d))).filter((f) => f.endsWith('.woff2'));
  assert.equal(new Set(files).size, files.length, 'the bundle puts them in one folder');
  assert.ok(fs.existsSync(at('themes/fonts/OFL.txt')));
  // a @font-face reaches every theme, whoever declares it
  const faces = new Map();
  for (const t of THEMES) for (const [, face] of read(`themes/${t.id}/theme.css`).matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const of = (k) => face.match(new RegExp(`${k}:\\s*([^;]+)`))?.[1].trim(), key = `${of('font-family')} ${of('font-weight')}`, file = of('src').match(/([\w.-]+\.woff2)/)[1];
    assert.equal(faces.get(key) ?? file, file, `${t.id} declares ${key} again, from another file`); faces.set(key, file);
  }
});
