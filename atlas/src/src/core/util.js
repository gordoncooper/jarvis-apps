// core/util.js: small helpers shared by the world and the interface (no DOM): escaping, numbers, the
// status words and the utilization ramp.
export const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Escape, and allow line breaks after . / : so long hostnames wrap. */
export const wb = (v) => esc(v).replace(/([./:])/g, '$1<wbr>');
/** A list's share of a long reason, cut at a word. The object's card has all of it. */
/** Map: what f says of each, and those it says it of. */
export const groupBy = (xs, f) => { const m = new Map(); for (const x of xs) { const k = f(x); m.has(k) ? m.get(k).push(x) : m.set(k, [x]); } return m; };
export const clip = (t, n = 140) => (t && t.length > n ? t.slice(0, n).replace(/\s+\S*$/, '') + ' …' : t);
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A rate in Gb/s, in the unit that says something: [value, unit]. */
export const rate = (g) => (g >= 1 ? [g.toFixed(2), 'Gb/s'] : g >= 0.01 || !g ? [String(Math.round(g * 1e3)), 'Mb/s'] : g >= 0.001 ? [(g * 1e3).toFixed(1), 'Mb/s'] : [String(Math.round(g * 1e6)), 'kb/s']);
export const rateText = (g) => rate(g).join(' ');

/* status words */
export const STATUS_TEXT = { ok: 'OK', warn: 'Warn', bad: 'Critical', down: 'Down', locate: 'Locating' };

/* utilization ramp: green → amber → orange → red */
const RAMP = [[0, [61, 220, 132]], [0.5, [255, 194, 51]], [0.75, [255, 138, 31]], [1, [255, 77, 94]]];
export function rampRGB(x) {
  x = clamp(x, 0, 1);
  for (let i = 1; i < RAMP.length; i++) if (x <= RAMP[i][0]) {
    const [a, ca] = RAMP[i - 1], [b, cb] = RAMP[i], t = (x - a) / (b - a);
    return ca.map((v, k) => Math.round(v + (cb[k] - v) * t));
  }
  return RAMP.at(-1)[1];
}
export const rampCSS = (x) => `rgb(${rampRGB(x).join(',')})`;
export const rampGradient = () => `linear-gradient(90deg,${[0, 0.5, 0.75, 1].map(rampCSS).join(',')})`;

/** How long ago a live cluster was read, and whether it's old: three of the feed's own intervals with nothing new. What
    Atlas shows is then the last it was told, not how things are. */
export function sinceRead(source, now = Date.now()) {
  const at = source?.readAt ?? Date.parse(source?.fetchedAt), s = Math.max(0, Math.round((now - at) / 1000)) || 0;
  return { s, t: s < 60 ? 'just now' : `${s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`} ago`, old: source?.kind === 'live' && s > 3 * (source.ttlSeconds || 300) };
}
