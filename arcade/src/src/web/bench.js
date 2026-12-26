// What stands on the workshop floor while a game is built: the drawing, the timber, the paint, the dust
// sheet and Biscuit. It's told what is known and draws that, no more.
import { biscuit, cat, shadowed, shaving } from './draw/biscuit.js';
import { builder } from './draw/builder.js';
import { mix } from './draw/colour.js';
import { stand } from './draw/mount.js';
import { reel, retell } from './draw/reels.js';
import { html, put, raw } from './dom.js';

const SHADE = '#8F7F66',
  BOT = '#7C6C55';
const TIMBER =
  '<path d="M-96 -46L-70 -58H122L96 -46Z" fill="#F1D3A0"/><path d="M-96 -46H96V0H-96Z" fill="#E6BC7E"/><path d="M96 -46L122 -58V-12L96 0Z"' +
    ' fill="#B97F45"/>' +
  '<path d="M-96 -31H96M-96 -15H96" stroke="#D2A060" stroke-width="2.5"/>';
const NOTE =
  '<g transform="translate(6 -46)"><path d="M-34 -4L-10 -78" stroke="#8E5B2C" stroke-width="5"/><g transform="rotate(-5)"><path d="M-58' +
    ' -112H58V-46H-58Z" fill="#B97F45" transform="translate(4 3)"/>' +
  '<path d="M-58 -112H58V-46H-58Z" fill="#FFFDF6"/><text y="-84" font-family="Chicle" font-size="29" text-anchor="middle"' +
    ' fill="#C2331F">Back</text>' +
  '<text y="-57" font-family="Chicle" font-size="29" text-anchor="middle" fill="#C2331F">soon</text></g><path d="M44 -2L56 -30Q80 -38 104 -30L116' +
    ' -2Q80 -12 44 -2Z" fill="#fff"/><path d="M44 -2Q80 -12 116 -2L113 -10Q80 -20 47 -10Z" fill="#D8E4E4"/></g>';
export const WINDOW =
  '<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice"><rect width="320" height="200" fill="#CFE9EC"/><circle cx="250" cy="52" r="26"' +
    ' fill="#F8CA5E"/>' +
  '<path class="cloud" d="M20 80a18 18 0 0 1 34-10a22 22 0 0 1 40 4a15 15 0 0 1 4 28H22a11 11 0 0 1-2-22Z" fill="#fff"/><path class="cloud slow"' +
    ' d="M150 46a13 13 0 0 1 25-7a16 16 0 0 1 29 3a11 11 0 0 1 3 20h-55a8 8 0 0 1-2-16Z" fill="#fff"/>' +
  '<path d="M0 200V150Q60 110 130 146T320 128V200Z" fill="#6FA784"/><path d="M0 200V172Q90 140 180 170T320 160V200Z" fill="#4F8B69"/></svg>';
const CLOTH =
  '<svg class="cloth" viewBox="0 0 400 400" preserveAspectRatio="none"><path d="M60 0Q52 200 64 392M150 0Q158 190 146 390M248 0Q240 220 254' +
    ' 388M336 0Q344 200 330 390" stroke="#CDBB94" stroke-width="5" fill="none" opacity=".6"/></svg>';

const crate = (
  n,
  own,
) => html`<li class="crate${own ? ' own' : ''}"><svg viewBox="0 0 120 130" aria-hidden="true"><path d="M4 30L30 14H118L92 30Z"
  fill="#F1D3A0"/><path d="M92 30L118 14V108L92 126Z" fill="#B97F45"/>
  <path d="M4 30H92V126H4Z" fill="#E6BC7E"/><path d="M4 62H92M4 94H92" stroke="#B97F45" stroke-width="3"/><rect x="22" y="44" width="52"
  height="64" rx="3" fill="#FFFDF6"/>
  <text x="48" y="${n > 9 ? 88 : 92}" text-anchor="middle" font-family="Chicle" font-size="${n > 9 ? 36 : 48}" fill="${own ? '#C2331F' :
  '#26203A'}">${n}</text></svg>${own && html`<span>yours</span>`}</li>`;

export function bench(el) {
  put(
    el,
    html`<div class="window" aria-hidden="true">${raw(WINDOW)}</div><ol class="queue" aria-hidden="true"></ol>
    <svg class="worker" viewBox="-120 -232 260 240" aria-hidden="true"></svg>
    <div class="job" aria-hidden="true"><div class="plan"></div><div class="mount"></div></div>
    <svg class="pet" viewBox="-96 -62 192 72" aria-hidden="true">${raw(shaving(-84, -2, 0.9) + shaving(62, -4, 1.1) + shaving(-30, 4, 0.7,
    '#B97F45') + cat + shaving(20, 2, 0.8))}</svg>
    <div class="rope" aria-hidden="true"></div>
    <div class="sheet" aria-hidden="true"><div class="shades"></div>${raw(CLOTH)}<div class="pegs"><i></i><i></i><i></i><i></i></div></div><div
    class="puff" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`,
  );
  const $ = (q) => el.querySelector(q),
    mount = $('.mount'),
    worker = $('.worker');
  let b = null,
    done = [],
    spec = null,
    key = '',
    lit = null;
  const act = (name, ...args) => {
    if (!done.some((d) => JSON.stringify(d) === JSON.stringify([name, args]))) done.push([name, args]);
    b?.[name](...args);
    return me;
  };

  const me = {
    get known() {
      return !!spec;
    },
    pose(p) {
      if (worker.dataset.pose === p) return;
      worker.dataset.pose = p;
      const seat = p === 'sip' || p === 'away';
      worker.innerHTML = p === 'away' ? TIMBER + NOTE : seat ? `${TIMBER}<g transform="translate(0 -12)">${biscuit(p)}</g>` : biscuit(p);
    },
    queue(place, line) {
      // up to four crates, mine among them
      const from = Math.max(1, Math.min(place - 1, line - 3)),
        many = Math.max(place, Math.min(line, from + 3)) - from + 1;
      const now = `${place} ${line}`;
      if ($('.queue').dataset.now === now) return;
      $('.queue').dataset.now = now;
      put($('.queue'), html`${[...Array(many)].map((_, i) => crate(from + i, from + i === place))}`);
    },
    /** Draw the cabinet as it's known now. The parts already in place stay in place. */
    show(next) {
      const now = JSON.stringify([next.title, next.view, next.controls, next.colors, next.cast, next.plate, next.shape]);
      if (now === key) return;
      key = now;
      spec = next;
      const c = stand(mount, spec, { bench: true, patches: 3, picture: null });
      b = builder(mount);
      mount.classList.add('still');
      for (const [name, args] of done) b[name](...args);
      requestAnimationFrame(() => mount.classList.remove('still'));
      el.style.setProperty('--wide', c.box[2].toFixed(0));
      el.style.setProperty('--tall', c.box[3].toFixed(0));
      const box = `viewBox="${c.box.map((n) => n.toFixed(1)).join(' ')}"`,
        g = c.glass,
        u = (n) => `calc(var(--u) * ${n.toFixed(1)})`;
      $('.plan').innerHTML = `<svg ${box}><g fill="none" stroke="#DCEBFF" stroke-width="1.8" stroke-linejoin="round">${c.lines}</g></svg>`;
      $('.shades').innerHTML =
        `<svg class="shade-bot" viewBox="-120 -232 260 240">${shadowed(biscuit('play'), BOT)}</svg><div class="shade-cab"><svg ${box}><g
        fill="${SHADE}">${shadowed(c.shadowOf, SHADE)}</g></svg>` +
        `<div class="glow" style="left:${u(g.x - c.box[0])};top:${u(g.y -
        c.box[1])};width:${u(g.w)};height:${u(g.h)};transform:skewX(${g.skew.toFixed(2)}deg);background:${mix(c.pal.sky, '#F3E6C8', 0.35)}">` +
        `${['hero', 'good', 'gold', 'foe'].map((n) => `<i style="--g:${c.pal[n]}"></i>`).join('')}<canvas width="9"
        height="16"></canvas></div></div>`;
    },
    act,
    /** The glass while code arrives: the backdrop, and only those who have turned up. */
    glass(cast, backdrop) {
      if (!spec) return;
      const cv = mount.querySelector('canvas'),
        more = { ...spec, cast, backdrop };
      if (lit === cv) retell(cv, more);
      else reel(cv, more);
      lit = cv;
      b.light();
    },
    dark() {
      b?.light(false);
    },
    /** A look at the robot's game through the sheet: a few pixels, stretched, so only its colours show. */
    peek(pic) {
      const cv = $('.glow canvas'),
        g = cv?.getContext('2d');
      if (g) {
        g.imageSmoothingQuality = 'high';
        g.drawImage(pic, 0, 0, cv.width, cv.height);
        cv.classList.add('on');
      }
      pic.close();
    },
  };
  return me;
}
