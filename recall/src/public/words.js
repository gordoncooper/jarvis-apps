// @ts-check
// How text becomes the words search compares. The server indexes, ranks and marks with this file, and so does the
// page, so what is marked is always what matched.

const JOINED = /[\p{L}\p{N}\p{M}]{1,64}(?:(?:[._:/@'’-]|(?<=\d),(?=\d{3}(?!\d)))[\p{L}\p{N}\p{M}]{1,64}){0,9}|\p{Extended_Pictographic}/gu;
const PLAIN = /^(?:[A-Za-z]?[a-z]*|[A-Z]+|[0-9]+)$/;
const ASCII = /^[\x00-\x7f]*$/;
const CAMEL = /[a-z0-9][A-Z][a-z]|[a-z][A-Z]|[A-Z]{2}[a-z]{2}/;
// 18mm and LV450, which others write as 18 mm and LV 450. A code of one letter, E04, stays one word.
const MIXED = /^(?:(\d+)([A-Za-z]{1,4})|([A-Za-z]{2,5})(\d+[A-Za-z]?))$/;
const CAMEL_PART = /[A-Z]+(?![a-z])\d*|[A-Z]?[a-z]+\d*|\d+/g;
// Scripts written without spaces: every two neighbouring characters are a word.
const UNSPACED = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}ー]+/gu;
export const HAS_UNSPACED = new RegExp(UNSPACED.source, "u");
const ODD = { ß: "ss", ø: "o", æ: "ae", œ: "oe", ł: "l", đ: "d", ð: "d", þ: "th", ı: "i" };

/** Lower case, without accents. @param {string} s */
export function fold(s) {
  if (ASCII.test(s)) return s.toLowerCase();
  if (HAS_UNSPACED.test(s)) return s.normalize("NFKC").toLowerCase();
  return s.normalize("NFKD").replace(/\p{M}+/gu, "").toLowerCase().replace(/[ßøæœłđðþı]/g, (c) => ODD[/** @type {keyof typeof ODD} */ (c)]);
}

/**
 * Calls `fn(word, start, end, whole)` for each word. A joined one (min_bar, readBar, 3.1.1, BP-12, LV450) gives its
 * parts, then the whole with `whole` true, dashes and underscores out, so min_bar, min-bar and minBar are one word. A
 * number and its unit, or a maker's letters and a number, are one word too: 18 mm and LV 450. `loose` is for a query,
 * where letters may be the maker's though they're small.
 * @param {string} text @param {(word: string, start: number, end: number, whole: boolean) => void} fn @param {boolean} [loose]
 */
export function eachWord(text, fn, loose = false) {
  const at = new RegExp(JOINED);
  let raw = "", start = 0;
  for (let m; (m = at.exec(text)); ) {
    const now = m[0], from = m.index, to = from + now.length;
    if (PLAIN.test(now)) fn(now.toLowerCase(), from, to, false);
    else joined(now, from, fn);
    if (raw && from === start + raw.length + 1 && now.length < 12 && raw.length < 12 && /[ \u00a0\u202f]/.test(text[from - 1])) {
      const digits = /^\d/.test(now), before = /^[\d.,]+$/.test(raw);
      if ((before && /^[A-Za-zµ]{1,3}$/.test(now) && !STOP.has(now.toLowerCase())) || (digits && /^\d+[A-Za-z]?$/.test(now) && (loose ? /^[A-Za-z]{2,5}$/.test(raw) && !STOP.has(raw.toLowerCase()) : /^[A-Z]{2,5}$/.test(raw))))
        fn(fold(raw + now).replace(/,/g, ""), start, to, true);
    }
    raw = now; start = from;
  }
}

/** @param {string} raw @param {number} at @param {(word: string, start: number, end: number, whole: boolean) => void} fn */
function joined(raw, at, fn) {
  let parts = 0, start = at;
  /** @param {string} s @param {number} from */
  const part = (s, from) => { if (s) { parts++; fn(fold(s), from, from + s.length, false); } };
  for (const bit of raw.split(/[._:/@,-]/)) {
    const [word, skipped] = withoutApostrophe(bit);
    const from = start + skipped;
    start += bit.length + 1;
    let last = 0;
    for (const m of word.matchAll(UNSPACED)) {
      part(word.slice(last, m.index), from + last);
      const chars = m[0];
      for (let i = 0; i + 1 < chars.length; i++) part(chars.slice(i, i + 2), from + m.index + i);
      // The last one alone too, so a single character is found wherever it stands.
      part(chars.slice(-1), from + m.index + chars.length - 1);
      last = m.index + chars.length;
      parts = -Infinity; // no `whole` for these
    }
    const rest = word.slice(last), mixed = MIXED.exec(rest);
    if (mixed) { const a = mixed[1] ?? mixed[3], b = mixed[2] ?? mixed[4]; part(a, from + last); part(b, from + last + a.length); }
    else if (CAMEL.test(rest)) for (const m of rest.matchAll(CAMEL_PART)) part(m[0], from + last + m.index);
    else part(rest, from + last);
  }
  if (parts < 2) return;
  const whole = fold(raw.replace(/[-_'’,]/g, ""));
  if (whole.length > 64) return;
  fn(whole, at, at + raw.length, true);
  if (/^v\d/.test(whole)) fn(whole.slice(1), at + 1, at + raw.length, true);
}

/** boiler's is boiler, don't is dont, l'eau is eau. @param {string} s @returns {[string, number]} */
function withoutApostrophe(s) {
  const cut = s.search(/['’]/);
  if (cut < 0) return [s, 0];
  const tail = s.slice(cut + 1);
  if (/^s$/i.test(tail)) return [s.slice(0, cut), 0];
  if (/^(?:l|d|j|m|n|s|t|c|qu)$/i.test(s.slice(0, cut)) && tail.length > 2) return [tail, cut + 1];
  return [s.replace(/['’]/g, ""), 0];
}

// Porter's stemmer (1980), so that serviced finds service. Other languages lose little: the word itself is kept too.
const c = "[^aeiou]", v = "[aeiouy]", C = `${c}[^aeiouy]*`, V = `${v}[aeiou]*`;
const M0 = new RegExp(`^(${C})?${V}${C}`), M1 = new RegExp(`^(${C})?${V}${C}(${V})?$`), M2 = new RegExp(`^(${C})?${V}${C}${V}${C}`);
const HAS_V = new RegExp(`^(${C})?${v}`), CVC = new RegExp(`^${C}${v}[^aeiouwxy]$`);
const STEP2 = { ational: "ate", tional: "tion", enci: "ence", anci: "ance", izer: "ize", bli: "ble", alli: "al", entli: "ent", eli: "e", ousli: "ous", ization: "ize", ation: "ate", ator: "ate", alism: "al", iveness: "ive", fulness: "ful", ousness: "ous", aliti: "al", iviti: "ive", biliti: "ble", logi: "log" };
const STEP3 = { icate: "ic", ative: "", alize: "al", iciti: "ic", ical: "ic", ful: "", ness: "" };
const END2 = /^(.+?)(ational|tional|enci|anci|izer|bli|alli|entli|eli|ousli|ization|ation|ator|alism|iveness|fulness|ousness|aliti|iviti|biliti|logi)$/;
const END3 = /^(.+?)(icate|ative|alize|iciti|ical|ful|ness)$/;
const END4 = /^(.+?)(al|ance|ence|er|ic|able|ible|ant|ement|ment|ent|ou|ism|ate|iti|ous|ive|ize)$/;
/** @type {Map<string, string>} */
const stems = new Map();

/** @param {string} word lower case */
export function stem(word) {
  let s = stems.get(word);
  if (s === undefined) {
    if (stems.size > 50000) stems.clear();
    stems.set(word, (s = porter(word)));
  }
  return s;
}

/** @param {string} w */
function porter(w) {
  if (w.length < 3 || !/^[a-z]+$/.test(w)) return w;
  let m;
  const y = w[0] === "y";
  if (y) w = "Y" + w.slice(1);
  if (/(ss|i)es$/.test(w)) w = w.slice(0, -2);
  else if (/[^s]s$/.test(w)) w = w.slice(0, -1);
  if ((m = /^(.+?)eed$/.exec(w))) { if (M0.test(m[1])) w = w.slice(0, -1); }
  else if ((m = /^(.+?)(ed|ing)$/.exec(w)) && HAS_V.test(m[1])) {
    w = m[1];
    if (/(at|bl|iz)$/.test(w)) w += "e";
    else if (/([^aeiouylsz])\1$/.test(w)) w = w.slice(0, -1);
    else if (M1.test(w) && CVC.test(w)) w += "e";
  }
  if ((m = /^(.+?)y$/.exec(w)) && HAS_V.test(m[1])) w = m[1] + "i";
  if ((m = END2.exec(w)) && M0.test(m[1])) w = m[1] + STEP2[/** @type {keyof typeof STEP2} */ (m[2])];
  if ((m = END3.exec(w)) && M0.test(m[1])) w = m[1] + STEP3[/** @type {keyof typeof STEP3} */ (m[2])];
  if ((m = END4.exec(w))) { if (M2.test(m[1])) w = m[1]; }
  else if ((m = /^(.+?[st])ion$/.exec(w)) && M2.test(m[1])) w = m[1];
  if ((m = /^(.+?)e$/.exec(w)) && (M2.test(m[1]) || (M1.test(m[1]) && !CVC.test(m[1])))) w = m[1];
  if (/ll$/.test(w) && M2.test(w)) w = w.slice(0, -1);
  return y ? "y" + w.slice(1) : w;
}

/** The words of a text as the index keeps them: each word, and ~stem beside one that has another stem. @param {string} text */
export function indexed(text) {
  /** @type {string[]} */
  const out = [];
  eachWord(text, (word) => {
    out.push(word);
    const s = stem(word);
    if (s !== word) out.push("~" + s);
  });
  return out.join(" ");
}

const STOP = new Set(("a an and any are as at be been being but by can could did do does doing done for from had has have having he her hers him his how i if in into is it its " +
  "just me my not of on or our ours she should so some such than that the their theirs them then there these they this those to too us was we were what when where which who whom whose why will with would you your yours " +
  "about also am im ive id ill dont doesnt didnt isnt wasnt cant couldnt wont wouldnt lets please tell show find give know anyone anything something someone thing things got get gets " +
  "much many often ever again really actually need want like say says said mean means").split(" "));

/** @typedef {{w: string, s: string, whole: boolean, prefix: boolean, parts: number[], alts: string[], weight: number, idf: number, known: boolean, start: number, raw: string}} Term */
/** @typedef {{text: string, terms: Term[], phrases: string[]}} Query */

/**
 * What someone typed, as the terms worth looking for. `typing` says the last word may still be half a word.
 * @param {string} text @param {boolean} [typing] @returns {Query}
 */
export function parse(text, typing = false) {
  text = text.normalize("NFC").replace(/\s+/g, " ").slice(0, 600);
  const phrases = [...text.matchAll(/["“”]([^"“”]{2,200})["“”]/g)].map((m) => squash(m[1])).filter(Boolean);
  /** @type {Term[]} */
  let terms = [];
  eachWord(text, (w, start, end, whole) => {
    // Half a word while it's typed; and a single character of a script without spaces begins longer ones.
    const last = (typing && end === text.length) || (w.length === 1 && HAS_UNSPACED.test(w));
    const before = terms.at(-1);
    if (whole && before?.whole && before.w === `v${w}`) { before.alts.push(w); return; }
    /** @type {number[]} */
    const parts = [];
    if (whole) terms.forEach((t, i) => { if (t.start >= start && !t.whole) parts.push(i); });
    terms.push({ w, s: stem(w), whole, prefix: last, parts, alts: [], weight: 1, idf: 1, known: true, start, raw: text.slice(start, end) });
  }, true);
  // A stop word counts only where there is nothing else, but the word being typed may become another one.
  const kept = terms.filter((t) => !STOP.has(t.w));
  const chosen = kept.length ? kept : terms;
  /** @type {Map<string, Term>} */
  const once = new Map();
  for (const t of chosen) {
    t.parts = t.parts.map((i) => chosen.indexOf(terms[i])).filter((i) => i >= 0);
    const had = once.get(t.w);
    if (had) had.prefix ||= t.prefix;
    else once.set(t.w, t);
  }
  const list = [...once.values()].slice(0, 32);
  for (const t of list) t.parts = t.parts.map((i) => list.indexOf(/** @type {Term} */ (once.get(chosen[i].w)))).filter((i) => i >= 0);
  return { text, terms: list, phrases };
}

/** Folded text with every run of anything but letters and digits as one space. @param {string} s */
export function squash(s) {
  return fold(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
