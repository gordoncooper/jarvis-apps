// Every theme must carry everything the interface can show and do: a theme changes how it looks, never what is there.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { THEMES, themeOf } from '../src/themes/index.js';
import { HOOKS, CONTROLS, TIMELINE, PARTS } from '../src/themes/contract.js';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const count = (s, x) => s.split(x).length - 1;
const plain = (h) => h.replace(/<wbr>/g, '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

test('the first theme is the default, and an unknown choice falls back to it', () => {
  assert.equal(THEMES[0].id, 'default');
  assert.equal(themeOf('gone'), THEMES[0]);
  assert.equal(themeOf(null), THEMES[0]);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, THEMES.length);
});

// What a part gets but need not write out: flags, numbers it draws, and names for its own use.
const SILENT = new Set(['type', 'key', 'of', 'pick', 'metric', 'spark', 'max', 'x', 'i', 'tags.k', 'items.kind', 'clear']);
/** The attribute each thing in a part acts through, and the field it carries. */
const ACTS = { themes: ['settheme', 'id'], elevations: ['alt', 'i'], kpis: ['kpi', 'go'], results: ['result', 'i'], found: ['go', 'id'], devices: ['go', 'id'], uses: ['go', 'id'], rows: ['go', 'id'], more: ['go', 'id'], trace: ['go', 'id'], lenses: ['lens', 'id'] };

for (const t of THEMES) {
  test(`theme ${t.id}: the frame has every hook and control`, () => {
    assert.ok(t.name && typeof t.insets === 'function');
    for (const id of Object.keys(HOOKS)) assert.equal(count(t.frame, `id="${id}"`), 1, `id="${id}": ${HOOKS[id]}`);
    for (const c of CONTROLS) assert.ok(t.frame.includes(c), c);
    for (const k of TIMELINE) assert.equal(count(t.frame, `data-tl="${k}"`), 1, `data-tl="${k}"`);
    assert.equal(count(t.frame, 'data-act="themes"'), 1, 'one control opens the theme list');
    for (const m of ['cpu', 'temp', 'mem', 'net', 'power', 'disk']) assert.ok(t.colors.spark[m], `colors.spark.${m}`);
    assert.ok(t.colors.bad && t.colors.track && t.colors.none.length === 3);
  });

  test(`theme ${t.id}: every part shows all it is given`, () => {
    const html = (blocks) => blocks.map((b) => { assert.ok(t.parts[b.type], `a part for ${b.type}`); return t.parts[b.type](b, html); }).join('');
    for (const [name, data] of Object.entries(PARTS)) {
      assert.equal(typeof t.parts[name], 'function', `parts.${name}`);
      const out = plain(t.parts[name](data, html));
      const see = (v, what) => assert.ok(out.includes(String(v)), `parts.${name} leaves out ${what}: ${v}`);
      (function walk(v, key, parent) {
        if (v == null || typeof v === 'boolean' || SILENT.has(key) || SILENT.has(`${parent}.${key}`)) return;
        if (Array.isArray(v)) v.forEach((x) => walk(x, key, parent));
        else if (typeof v === 'object') for (const k in v) walk(v[k], k, key);
        else see(v, key);
      })(data, name);
      const act = ACTS[name];
      if (act) for (const x of data.items) see(`data-${act[0]}="${x[act[1]]}"`, 'its action');
    }
    const { card, crumbs, choice, layers, findings, incident, gpus } = Object.fromEntries(Object.keys(PARTS).map((k) => [k, t.parts[k](PARTS[k], html)]));
    for (const a of ['fly', 'xray', 'back', 'deselect', 'copy']) assert.ok(card.includes(`data-act="${a}"`), `card: ${a}`);
    assert.ok(card.includes('data-spark="0"') && /data-hold/.test(card), 'card: sparklines, and a live list that holds still');
    assert.ok(crumbs.includes('data-crumb="0"') && !crumbs.includes('data-crumb="1"'));
    for (const v of ['cpu', 'temp']) assert.ok(choice.includes(`data-mode="${v}"`));
    assert.ok(layers.includes('data-group="reach,dnsq"') && layers.includes('id="ly-reach"'));
    assert.ok(findings.includes('data-act="unpin"') && findings.includes('data-go="pod:a/b"') && findings.includes('data-go="det:flux"'));
    assert.ok(incident.includes('data-go="rt:a/b"') && incident.includes('data-act="copy"') && gpus.includes('data-go="pod:a/b"'));
    assert.ok(plain(t.parts.findings({ ...PARTS.findings, incidents: [] }, html)).includes(PARTS.findings.clear));
    assert.ok(t.parts.uses({ items: [], empty: 'No readings yet.' }, html).includes('No readings yet.'));
    assert.ok(t.parts.results({ items: [] }, html).length > 0, 'results: something to say when nothing matches');
  });

  test(`theme ${t.id}: its stylesheet stays inside it`, () => {
    assert.ok(read('shell/atlas.css').includes(`themes/${t.id}/theme.css`), 'imported in shell/atlas.css');
    const css = read(`themes/${t.id}/theme.css`).replace(/\/\*[^]*?\*\//g, ''), own = `.atlas-${t.id}`;
    const bare = css.replace(/@font-face\s*\{[^}]*\}/g, '').replace(/@keyframes\s+([\w-]+)\s*\{(?:[^{}]*\{[^}]*\})*\s*\}/g, (_, n) => { assert.ok(n.startsWith(`atlas-${t.id}-`), `@keyframes ${n}`); return ''; });
    for (const [, sel] of bare.matchAll(/([^{}]+)\{[^{}]*\}/g)) for (const s of sel.replace(/@(media|supports|container)[^{]*/g, '').split(/,(?![^(]*\))/)) assert.match(s.trim(), new RegExp(`^\\${own}(?![\\w-])`), s.trim());
    assert.doesNotMatch(bare, /\.(stage|labels|lb|tip|load)\b/, 'the world and its labels are not the theme\'s');
  });
}
