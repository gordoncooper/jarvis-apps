// Written words into spoken ones, for the voice. A person says "ten past nine", "about eleven and a half" and "node
// three", so that is what the voice is given; the page still shows what the model wrote.
import type { English } from "./english.ts";

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const ORDINALS: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };
const MONTHS = "January February March April May June July August September October November December".split(" ");

export function number(n: number, english: English): string {
  if (!Number.isFinite(n) || Math.abs(n) >= 1e15) return String(n);
  if (n < 0) return `minus ${number(-n, english)}`;
  const and = english === "en-US" ? " " : " and ";
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? and + number(n % 100, english) : ""}`;
  for (const [size, name] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]] as const) {
    if (n < size) continue;
    const rest = n % size;
    return `${number(Math.floor(n / size), english)} ${name}${rest ? (rest < 100 ? and : " ") + number(rest, english) : ""}`;
  }
  return String(n);
}
export function ordinal(n: number, english: English): string {
  const words = number(n, english), cut = Math.max(words.lastIndexOf("-"), words.lastIndexOf(" ")) + 1, last = words.slice(cut);
  return words.slice(0, cut).replace(/^one (?=hundredth|$)/, "") + (ORDINALS[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`));
}
// Figure by figure, as people read a phone number.
const figures = (text: string) => [...text].map((d) => (d === "0" ? "oh" : ONES[Number(d)])).join(" ");
// Four figures in pairs: a year, a port, a room. 1984, 2026, 8080, 1905, 1500.
function pairs(n: number, english: English): string {
  const high = Math.floor(n / 100), low = n % 100;
  if (n % 1000 < 10) return number(n, english);
  return low ? `${number(high, english)} ${low < 10 ? `oh ${ONES[low]}` : number(low, english)}` : `${number(high, english)} hundred`;
}
// "12", "1,204", "3.5", "0.25", "007"
function amount(text: string, english: English): string {
  const [whole, part] = text.replace(/,/g, "").split(".");
  if (whole.length > 15 || (whole.length > 1 && whole.startsWith("0"))) return figures(whole) + (part ? ` point ${figures(part)}` : "");
  const n = Number(whole);
  if (!part || !Number(part)) return number(n, english);
  if (part === "5" || part === "50") return n ? `${number(n, english)} and a half` : "half a";
  return `${number(n, english)} point ${figures(part)}`;
}
// The part of the day only where the text gives it: "half past two", or "two thirty", and "nine in the morning".
export function clock(hour: number, minute: number, half: string, english: English): string {
  const name = (h: number) => ONES[((h + 11) % 12) + 1];
  const when = !half ? "" : half[0] === "a" ? " in the morning" : hour % 12 === 0 ? "" : hour % 12 < 6 ? " in the afternoon" : hour % 12 < 9 ? " in the evening" : " at night";
  if (hour === 0 && minute === 0 && !half) return "midnight";
  if (hour % 12 === 0 && minute === 0 && half) return half[0] === "a" ? "midnight" : "noon";
  if (minute === 0) return `${name(hour)}${when || " o'clock"}`;
  const plainly = `${name(hour)} ${minute < 10 ? `oh ${ONES[minute]}` : number(minute, english)}${when}`;
  if (english === "en-US" || minute % 5) return plainly;
  if (minute === 15) return `quarter past ${name(hour)}${when}`;
  if (minute === 30) return `half past ${name(hour)}${when}`;
  if (minute === 45) return `quarter to ${name(hour + 1)}${when}`;
  return `${minute < 30 ? `${number(minute, english)} past ${name(hour)}` : `${number(60 - minute, english)} to ${name(hour + 1)}`}${when}`;
}

const plural = (names: string) => Object.fromEntries(names.split(" ").map((pair) => { const [unit, one, many = `${one}s`] = pair.split(":"); return [unit.replace(/_/g, " "), [one.replace(/_/g, " "), many.replace(/_/g, " ")]]; }));
const UNITS: Record<string, string[]> = plural(
  "%:percent:percent °C:degree °F:degree_Fahrenheit:degrees_Fahrenheit °:degree KB:kilobyte MB:megabyte GB:gigabyte TB:terabyte KiB:kilobyte MiB:megabyte GiB:gigabyte TiB:terabyte Ki:kilobyte Mi:megabyte Gi:gigabyte Ti:terabyte " +
    "Mb/s:megabit_a_second:megabits_a_second MB/s:megabyte_a_second:megabytes_a_second GB/s:gigabyte_a_second:gigabytes_a_second Mbps:megabit_a_second:megabits_a_second Gbps:gigabit_a_second:gigabits_a_second " +
    "ms:millisecond s:second sec:second secs:second min:minute mins:minute h:hour hr:hour hrs:hour m:metre km:kilometre ″:inch:inches yd:yard mi:mile cm:centimetre mm:millimetre ft:foot:feet sq_ft:square_foot:square_feet km/h:kilometre_an_hour:kilometres_an_hour mph:mile_an_hour:miles_an_hour m/s:metre_a_second:metres_a_second " +
    "kg:kilo g:gram mg:milligram ml:millilitre mL:millilitre l:litre L:litre qt:quart gal:gallon fl_oz:fluid_ounce lb:pound lbs:pound oz:ounce kcal:calorie tbsp:tablespoon tsp:teaspoon W:watt kW:kilowatt kWh:kilowatt_hour V:volt Hz:hertz:hertz GHz:gigahertz:gigahertz MHz:megahertz:megahertz",
);
// What differs for an American, to whom degrees are Fahrenheit unless it's said.
const AMERICAN: Record<string, string[]> = { ...UNITS, ...plural("°C:degree_Celsius:degrees_Celsius °F:degree kg:kilogram") };
const anyOf = (units: object) => Object.keys(units).sort((a, b) => b.length - a.length).map((u) => u.replace(/[/°%]/g, "\\$&")).join("|");
const BY = { "en-GB": { units: UNITS, unit: anyOf(UNITS) }, "en-US": { units: AMERICAN, unit: anyOf(AMERICAN) } };
const MONEY: Record<string, [string, string, string]> = { $: ["dollar", "dollars", "cents"], "£": ["pound", "pounds", "pence"], "€": ["euro", "euros", "cents"] };
const SIZES: Record<string, string> = { k: "thousand", K: "thousand", M: "million", m: "million", bn: "billion", B: "billion" };
const PARTS: Record<string, [string, string]> = { 2: ["half", "halves"], 3: ["third", "thirds"], 4: ["quarter", "quarters"], 5: ["fifth", "fifths"], 8: ["eighth", "eighths"] };
const VULGAR: Record<string, string> = { "½": "1/2", "¼": "1/4", "¾": "3/4", "⅓": "1/3", "⅔": "2/3", "⅛": "1/8", "⅜": "3/8", "⅝": "5/8", "⅞": "7/8" };
const PHRASES: [RegExp, string][] = [
  [/\be\.g\.,?/gi, "for example"], [/\bi\.e\.,?/gi, "that is"], [/\betc\./gi, "and so on"], [/\bvs\.?(?=\s)/gi, "versus"], [/\bapprox\./gi, "about"], [/\band\/or\b/gi, "and or"],
  [/\bDr\.(?=\s[A-Z])/g, "Doctor"], [/\bMr\./g, "Mister"], [/\bMrs\./g, "Missus"], [/\bMt\.(?=\s[A-Z])/g, "Mount"], [/(?<=[A-Z][a-z']+ )St\b\.?(?! [A-Z][a-z]+'s)/g, "Street"], [/\bSt\.(?=\s[A-Z])/g, "Saint"], [/\bNo\.(?=\s?\d)/g, "number"],
  [/\bk8s\b/gi, "kubernetes"], [/\bk3s\b/gi, "k three s"], [/\bWi-?Fi\b/gi, "wifi"], [/\bC\+\+/g, "C plus plus"], [/\b([CF])#/g, "$1 sharp"], [/\b([A-F])\+(?!\w)/g, "$1 plus"], [/#(?=\d)/g, "number "],
  [/\b24\/7\b/g, "twenty-four seven"], [/\b50\/50\b/g, "fifty-fifty"], [/\b9\/11\b/g, "nine eleven"],
  [/(?:<|≤)\s?(?=[\d$£€])/g, "less than "], [/(?:>|≥)\s?(?=[\d$£€])/g, "more than "], [/²/g, " squared"], [/\s?±\s?/g, " plus or minus "],
];
const an = (word: string) => (/^(?:[aeiou]|hour)/.test(word) ? "an" : "a");
const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const re = (source: string, flags = "g") => new RegExp(source, flags);
const IN = /(?<![\w:$£€.,])((?:\d+ )?\d{1,3}(?:[./]\d+)?[½¼¾⅓⅔⅛⅜⅝⅞]?|[½¼¾⅓⅔⅛⅜⅝⅞])(?:-in\b(?!-)(?:\.(?= [a-z]|,))?| ?in(?:\.(?= [a-z]|,)|\b(?=\s*(?:$|[.,;:!?)]|[x×] ?\d|by \d|(?:(?:wide|long|tall|high|deep|thick|across)(?=$|[.,;:!?)]| (?:and|or|by|x|at|on|in|to)\b)|of (?:rain|snow)\b)))))/g;

// Marks a voice would stumble on or read out. What a reader sees goes through this too.
export function plain(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:[-*+•]|\d{1,2}[.)])\s+/gm, "")
    .replace(/^\s*#{1,6}\s+/gm, "")
    .replace(/(\*\*|__|\*|`|~~)(?=\S)|(?<=\S)(\*\*|__|\*|`|~~)/g, "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/([^\s.!?:;,])[ \t]*\n+\s*(?=\S)/g, "$1. ")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/[ \t]{2,}/g, " ");
}

export function say(text: string, english: English = "en-GB"): string {
  const american = english === "en-US", { units, unit } = BY[english];
  const words = (n: number | string) => number(Number(n), english), nth = (n: number | string) => ordinal(Number(n), english), much = (n: string) => amount(n, english), year = (n: number | string) => pairs(Number(n), english);
  let t = plain(text).replace(/[’‘]/g, "'").replace(/[“”]/g, "").replace(/−/g, "-");
  t = t.replace(/\bhttps?:\/\/(?:www\.)?([^\s/),]+)\S*/gi, (_, host: string) => host.replace(/\./g, " dot "));
  t = t.replace(/(\d+)'(\d+)"/g, "$1 foot $2");
  // 12" and 6', where no quotes are open.
  if (!/(?:^|[^\d½¼¾⅓⅔⅛⅜⅝⅞])"/.test(t)) t = t.replace(/(?<!\d{3})([\d½¼¾⅓⅔⅛⅜⅝⅞])"(?!\w)/g, "$1 ″");
  if (!/(?:^|[^\w°])'/.test(t)) t = t.replace(/(?<!\d{3}|°\s?\d?)(\d)'(?!\w)/g, "$1 ft");
  // "12 in" is one too, but not in "12 in the morning", nor after a time or a price.
  if (american) t = t.replace(IN, "$1 ″");
  t = t.replace(/"/g, "");
  for (const [from, to] of PHRASES) t = t.replace(from, to);
  t = t.replace(/\b(World War|Part|Chapter|Act|Type|Phase|Class|Super Bowl) ([IVX]+)\b/g, (all, what, roman) => (ROMAN.includes(roman) ? `${what} ${words(ROMAN.indexOf(roman))}` : all));
  t = t.replace(/\b([A-Z][a-z]+) (II|III|IV|VI|VII|VIII|IX)\b/g, (_, name, roman) => `${name} the ${nth(ROMAN.indexOf(roman))}`);

  t = t.replace(/\b(\d+) ?h(?:rs?)? ?(\d+) ?m(?:ins?)?\b/g, (_, h, m) => `${h} hour${h === "1" ? "" : "s"} ${m} minute${m === "1" ? "" : "s"}`);

  // ---- times. Asked what time it is, nobody adds that it's the evening.
  t = t.replace(/\b([apAP])\.[mM]\.(?=\s+[A-Z]|\s*$)/g, "$1m.").replace(/\b([ap])\.m\./gi, "$1m").replace(/\b(it's|it is|time is)( \w+)? (\d{1,2}:\d{2}) ?[ap]m\b/gi, "$1$2 $3");
  t = t.replace(/\b(\d{4}-\d{2}-\d{2})T(?=\d)/g, "$1 at ").replace(/(\d(?: ?[ap]m)?) ?[-–—] ?(?=\d{1,2}(?::\d{2}| ?[ap]m\b))/gi, "$1 to ");
  t = t.replace(/\b(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([ap])m\b)?/gi, (all, h, m, half) => (Number(h) < 25 && Number(m) < 60 ? clock(Number(h) % 24, Number(m), half?.toLowerCase(), english) : all));
  t = t.replace(/\b(\d{1,2})\s*([ap])m\b/gi, (all, h, half) => (Number(h) <= 12 ? clock(Number(h), 0, half.toLowerCase(), english) : all));

  // ---- dates and years
  t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => (!MONTHS[m - 1] || d < 1 || d > 31 ? all : `${american ? `${MONTHS[m - 1]} ${nth(d)}` : `the ${nth(d)} of ${MONTHS[m - 1]}`}, ${year(y)}`));
  const month = `(${MONTHS.join("|")}|Sept|${MONTHS.map((m) => m.slice(0, 3)).join("|")})\\b(?:\\.(?=,| \\d| [a-z]))?`, full = (m: string) => MONTHS.find((each) => each.startsWith(m.slice(0, 3)))!;
  // "Monday 4 July 2026" is "Monday, July fourth, twenty twenty-six" to an American. "The 4th of July" stays that.
  if (american) {
    t = t.replace(re(`\\b(?:[Tt]he )?(\\d{1,2})(?:st|nd|rd|th)?( to | and | or | ?[-–] ?)(?:the )?(\\d{1,2})(?:st|nd|rd|th)? ${month}`), (_, from, joint, to, m) => `${full(m)} ${nth(from)}${/[-–]/.test(joint) ? " to " : joint}${nth(to)}`);
    t = t.replace(re(`(day,? )?\\b([Tt]he )?(\\d{1,2})(st|nd|rd|th)? ${month}(?= (\\d{4})\\b|)`), (_, day, its, d, end, m, y) => `${day ? "day, " : its && !end ? its : ""}${full(m)} ${nth(d)}${y ? "," : ""}`);
  }
  const the = american ? "" : "the ";
  t = t.replace(re(`\\b([Tt]he )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${month}`), (_, its, d, m) => `${its ?? "the "}${nth(d)} of ${full(m)}`);
  t = t.replace(re(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)? ?[-–] ?(\\d{1,2})\\b`), (_, m, from, to) => `${full(m)} ${the}${nth(from)} to ${the}${nth(to)}`);
  t = t.replace(re(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`), (_, m, d) => `${full(m)} ${the}${nth(d)}`);
  t = t.replace(/\b(\d{4}|\d0)'?s\b/g, (_, n: string) => `${(n.length > 2 ? year(n) : words(n)).replace(/y$/, "ie")}s`);

  t = t.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, "$1 $2 $3");

  // ---- read figure by figure: phone numbers, addresses, versions, countdowns
  t = t.replace(/(?<![\w.,])(\+?)1[ .-]?(?=(?:\(\d{3}\) ?|\d{3}[ .-])\d{3}[ .-]\d{4}\b)/g, (_, plus) => `${plus && "plus "}one, `);
  t = t.replace(/(?<![\d.,])\+?\d{2,5}(?: \d{3,4}){2,3}\b|(?:\(\d{3}\) ?|\b\d{3}-|\b)\d{3}-\d{4}\b|\b\d{3}\.\d{3}\.\d{4}\b/g, (phone) => phone.replace(/\D*(\d+)/g, (_, part) => ` ${american && part === "800" ? "eight hundred" : figures(part)},`).replace(/,$/, ""));
  t = t.replace(/\b((?:call|dial|ring|phone|text)(?:ing)? )(\d{3})\b(?![-\d])/gi, (_, call, n) => call + figures(n));
  t = t.replace(/\b(ZIP(?: codes?)?(?: is|:)? )(\d{5})(?:-(\d{4}))?\b/gi, (_, zip, n, more) => zip + figures(n) + (more ? `, ${figures(more)}` : ""));
  t = t.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => ip.split(".").map((part) => figures(part).replace(/\boh\b/g, "zero")).join(" dot "));
  t = t.replace(/\bv?(\d+(?:\.\d+){2,})\b/g, (_, v: string) => v.split(".").map(words).join(" point "));
  t = t.replace(/\bv(\d+(?:\.\d+)?)\b/g, (_, v: string) => `version ${v.split(".").map(words).join(" point ")}`);
  t = t.replace(/\b\d(?:-\d){2,}\b/g, (count) => count.replace(/-/g, ", "));

  // ---- sums, then ranges, which use the same dash
  t = t.replace(/(?<=[\d)] ?)[-–](?= ?\d[^.?!]*=)/g, " minus ").replace(/(\d) ?[x×*] ?(?=\d[^.?!]*=)/g, "$1 times ").replace(/(\d) ?[/÷] ?(?=\d[^.?!]*=)/g, "$1 divided by ").replace(/\s?=\s?/g, " is ");
  t = t.replace(/(?<=\s)\+(?=\s?\d)/g, "plus").replace(/(?<=\d)\s?\+(?=\s|$|[.,])/g, " or more").replace(/(\d(?: ″| ft)?)\s?[x×]\s?(?=\d)/g, "$1 by ").replace(/(\d+)x\b/g, "$1 times");
  t = t.replace(re(`([$£€])(${NUM})\\s?[-–]\\s?[$£€]?(?=\\d)`), "$2 to $1").replace(re(`((?:${NUM})(?: ″| ft)?)\\s?[-–—]\\s?(?=\\d)`), "$1 to ");
  t = t.replace(/(?<![\w.])-(?=\d)/g, "minus ").replace(/\s*[≈~]\s*(?=\d)/g, " about ");

  // ---- fractions, money and units
  t = t.replace(/(\d)?([½¼¾⅓⅔⅛⅜⅝⅞])/g, (_, whole, part) => (whole ? `${whole} ` : "") + VULGAR[part]);
  t = t.replace(re(`\\b(?:(\\d+) )?([1-7])/([23458])(?!\\w)(?:[ -](cup|glass|pint|pound|inch|hour|mile|${unit})(?!\\w))?`), (all, whole, n, d, of, at) => {
    // "3/5 are up" and "2/3 nodes" are counts, "2/3 of them" isn't.
    if (Number(n) >= Number(d) || (d === "5" && !whole) || (!whole && !of && /^ (?:are|is|were|up|nodes|pods|machines|apps|running|ready)\b/.test(t.slice(at + all.length)))) return all;
    const part = n === "1" ? (d === "2" ? "half" : `a ${PARTS[d][0]}`) : `${ONES[Number(n)]} ${PARTS[d][1]}`, one = units[of]?.[0] ?? of, a = an(one ?? "");
    if (whole) return `${words(whole)} and ${part === "half" ? "a half" : part}${of ? ` ${units[of]?.[1] ?? `${of}${of === "inch" ? "es" : "s"}`}` : ""}`;
    return of ? (part === "half" ? `half ${a} ${one}` : `${part} of ${a} ${one}`) : part;
  });
  t = t.replace(/\b(\d{3})\/(\d{2,3})\b/g, "$1 over $2").replace(/(\d+)\/(\d+)/g, "$1 out of $2").replace(/\/(?=(?:day|week|month|year|hour|minute|second|night|person|kilo|kg|litre)\b)/g, " a ").replace(/\/(gal|qt|lb|oz|yd|sq ft)\b/g, (_, of) => ` ${an(units[of]![0]!)} ${units[of]![0]}`);
  t = t.replace(re(`(\\b[Aa]n? )?([$£€])\\s?(${NUM})(?: ?(thousand|million|billion|k|K|M|m|bn|B)\\b)?(?= (\\w)|)`), (_, a = "", sign, n: string, size, next) => {
    // "A $5 bill" is a five dollar bill.
    const [one, many, small] = MONEY[sign], [whole, part] = n.replace(/,/g, "").split("."), bill = a && next;
    if (size) return `${a}${much(n)} ${SIZES[size] ?? size} ${bill ? one : many}`;
    const cents = part ? Number(part.padEnd(2, "0").slice(0, 2)) : 0;
    const coins = `${words(cents)} ${small === "pence" ? (cents > 1 ? small : "penny") : cents > 1 && !bill ? small : "cent"}`;
    if (!Number(whole) && cents) return a + coins;
    return `${a}${words(whole)} ${bill || Number(whole) === 1 ? one : many}${!cents ? "" : american ? ` and ${coins}` : ` ${words(cents)}`}`;
  });
  t = t.replace(/(\d)(k|M|bn)\b(?!\/)/g, (_, n, size) => `${n} ${SIZES[size]}`);
  t = t.replace(re(`\\b([Aa]n? )?(${NUM})([ -]?)(${unit})(?![\\w/])(?:\\.(?= [a-z]))?(?= (\\w+)|)`), (_, a = "", n: string, gap, of, next = "by") => {
    // "A 12 oz can" is a twelve ounce can, and "the 55″ screen" a fifty-five inch one.
    const one = a || [1, 0.5].includes(Number(n.replace(/,/g, ""))) || (of === "″" && !/^(?:by|wide|long|tall|high|deep|thick|across|apart|of|from|for|with|and|or|on|in|at|is|to)$/.test(next));
    const unit = units[of]![one ? 0 : 1]!;
    return `${a}${much(n).replace(/^half a$/, `half ${an(unit)}`)} ${unit}`;
  });
  t = t.replace(/\b(\d{1,3})(?:st|nd|rd|th)\b/g, (_, n) => nth(n));

  // ---- what's left: node3 and gpu-2 are "node three" and "gpu two", 8080 is read in pairs, the rest are numbers
  t = t.replace(/([A-Za-z])-?0*(\d+)\b/g, "$1 $2").replace(/(?<![\d,.])([1-9]\d{3})(?![\d,]*\d|\.\d)/g, (n) => year(n));
  t = t.replace(re(NUM), (n) => ` ${much(n).replace(/^half a$/, "a half")} `);
  t = t.replace(/&/g, " and ").replace(/@/g, " at ").replace(/\s?[—–]\s?/g, ", ").replace(/\s-\s/g, ", ").replace(/…|\.{3,}/g, "...");
  t = t.replace(/[/\\|_]/g, " ").replace(/[()[\]{}<>]/g, ", ").replace(/[#^*+~°]/g, " ");
  return t.replace(/\s+([,.;:!?])/g, "$1").replace(/([,;:])[,;:\s]*(?=[,.;:!?])/g, "").replace(/^[\s,;:]+/, "").replace(/-\s+|\s+-(?=\w)/g, " ").replace(/\s+/g, " ").trim();
}
