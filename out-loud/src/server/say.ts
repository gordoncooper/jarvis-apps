// Written words into spoken ones, for the voice. A person says "ten past nine", "about eleven and a half" and "node
// three", so that is what the voice is given; the page still shows what the model wrote.

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = "zero ten twenty thirty forty fifty sixty seventy eighty ninety".split(" ");
const ORDINALS: Record<string, string> = {
  one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth",
};
const MONTHS = "January February March April May June July August September October November December".split(" ");

export function number(n: number): string {
  if (n < 0) return `minus ${number(-n)}`;
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  if (n < 1000) return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` and ${number(n % 100)}` : ""}`;
  for (const [size, name] of [[1e12, "trillion"], [1e9, "billion"], [1e6, "million"], [1e3, "thousand"]] as const) {
    if (n < size) continue;
    const rest = n % size;
    return `${number(Math.floor(n / size))} ${name}${rest ? (rest < 100 ? " and " : " ") + number(rest) : ""}`;
  }
  return String(n);
}

export function ordinal(n: number): string {
  const words = number(n), cut = Math.max(words.lastIndexOf("-"), words.lastIndexOf(" ")) + 1, last = words.slice(cut);
  return words.slice(0, cut).replace(/^one (?=hundredth|$)/, "") + (ORDINALS[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`));
}

const digits = (text: string) => [...text].map((d) => (d === "0" ? "oh" : ONES[Number(d)])).join(" ");

// 1984, 2026, 1905; a plain number outside the range people say as a year.
function year(n: number): string {
  const high = Math.floor(n / 100), low = n % 100;
  if (n >= 2000 && n < 2010) return number(n);
  if (!low) return n % 1000 ? `${number(high)} hundred` : number(n);
  return `${number(high)} ${low < 10 ? `oh ${ONES[low]}` : number(low)}`;
}

// "12", "1,204", "3.5", "0.25", "007"
function amount(text: string): string {
  const [whole, part] = text.replace(/,/g, "").split(".");
  if (whole.length > 15 || (whole.length > 1 && whole.startsWith("0"))) return digits(whole) + (part ? ` point ${digits(part)}` : "");
  const n = Number(whole);
  if (!part || !Number(part)) return number(n);
  if (part === "5" || part === "50") return n ? `${number(n)} and a half` : "a half";
  return `${number(n)} point ${[...part].map((d) => (d === "0" ? "oh" : ONES[Number(d)])).join(" ")}`;
}

// The part of the day only where the text gives it: "half past two", "nine in the morning".
export function clock(hour: number, minute: number, half = ""): string {
  const name = (h: number) => ONES[((h + 11) % 12) + 1];
  const when = !half ? "" : half[0] === "a" ? " in the morning" : hour % 12 === 0 ? "" : hour % 12 < 6 ? " in the afternoon" : hour % 12 < 9 ? " in the evening" : " at night";
  if (hour === 0 && minute === 0 && !half) return "midnight";
  if (hour % 12 === 0 && minute === 0 && half) return half[0] === "a" ? "midnight" : "noon";
  if (minute === 0) return `${name(hour)}${when || " o'clock"}`;
  if (minute === 15) return `quarter past ${name(hour)}${when}`;
  if (minute === 30) return `half past ${name(hour)}${when}`;
  if (minute === 45) return `quarter to ${name(hour + 1)}${when}`;
  if (minute % 5 === 0) return `${minute < 30 ? `${number(minute)} past ${name(hour)}` : `${number(60 - minute)} to ${name(hour + 1)}`}${when}`;
  return `${name(hour)} ${minute < 10 ? `oh ${ONES[minute]}` : number(minute)}${when}`;
}

const UNITS: Record<string, [string, string]> = {
  "%": ["percent", "percent"], "°C": ["degrees", "degrees"], "°F": ["degrees", "degrees"], "°": ["degree", "degrees"],
  KB: ["kilobyte", "kilobytes"], MB: ["megabyte", "megabytes"], GB: ["gigabyte", "gigabytes"], TB: ["terabyte", "terabytes"],
  KiB: ["kilobyte", "kilobytes"], MiB: ["megabyte", "megabytes"], GiB: ["gigabyte", "gigabytes"], TiB: ["terabyte", "terabytes"], Gi: ["gigabyte", "gigabytes"], Mi: ["megabyte", "megabytes"],
  "Mb/s": ["megabit a second", "megabits a second"], "MB/s": ["megabyte a second", "megabytes a second"], "GB/s": ["gigabyte a second", "gigabytes a second"], Mbps: ["megabit a second", "megabits a second"], Gbps: ["gigabit a second", "gigabits a second"],
  ms: ["millisecond", "milliseconds"], min: ["minute", "minutes"], mins: ["minute", "minutes"], hrs: ["hour", "hours"], hr: ["hour", "hours"],
  km: ["kilometre", "kilometres"], cm: ["centimetre", "centimetres"], mm: ["millimetre", "millimetres"], "km/h": ["kilometre an hour", "kilometres an hour"], mph: ["mile an hour", "miles an hour"],
  kg: ["kilo", "kilos"], g: ["gram", "grams"], ml: ["millilitre", "millilitres"], mL: ["millilitre", "millilitres"], l: ["litre", "litres"], L: ["litre", "litres"], lb: ["pound", "pounds"], lbs: ["pound", "pounds"], oz: ["ounce", "ounces"],
  W: ["watt", "watts"], kW: ["kilowatt", "kilowatts"], kWh: ["kilowatt hour", "kilowatt hours"], GHz: ["gigahertz", "gigahertz"], MHz: ["megahertz", "megahertz"], tbsp: ["tablespoon", "tablespoons"], tsp: ["teaspoon", "teaspoons"],
};
const UNIT = Object.keys(UNITS).sort((a, b) => b.length - a.length).map((u) => u.replace(/[/°%]/g, "\\$&")).join("|");
const MONEY: Record<string, [string, string, string]> = { $: ["dollar", "dollars", "cents"], "£": ["pound", "pounds", "pence"], "€": ["euro", "euros", "cents"] };
const SHORT: [RegExp, string][] = [
  [/\be\.g\.,?/gi, "for example"], [/\bi\.e\.,?/gi, "that is"], [/\betc\./gi, "and so on"], [/\bvs\.?(?=\s)/gi, "versus"], [/\bapprox\./gi, "about"],
  [/\bDr\.(?=\s[A-Z])/g, "Doctor"], [/\bMr\./g, "Mister"], [/\bMrs\./g, "Missus"], [/\bSt\.(?=\s[A-Z])/g, "Saint"], [/\bNo\.(?=\s?\d)/g, "number"],
  [/\bk8s\b/gi, "kubernetes"], [/\bk3s\b/gi, "k three s"], [/\bWi-?Fi\b/gi, "wifi"],
];
const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;

// Marks a voice would stumble on or read out. What a reader sees goes through this too.
export function plain(text: string): string {
  return text
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:[-*+•]|\d{1,2}[.)])\s+/gm, "")
    .replace(/^\s*#{1,6}\s*/gm, "")
    .replace(/(\*\*|__|\*|`|~~)(?=\S)|(?<=\S)(\*\*|__|\*|`|~~)/g, "")
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
    .replace(/([^\s.!?:;,])[ \t]*\n+\s*(?=\S)/g, "$1. ")
    .replace(/\s*\n+\s*/g, " ")
    .replace(/[ \t]{2,}/g, " ");
}

export function say(text: string): string {
  let t = plain(text).replace(/[’‘]/g, "'").replace(/[“”"]/g, "");
  t = t.replace(/\bhttps?:\/\/(?:www\.)?([^\s/),]+)\S*/gi, (_, host: string) => host.replace(/\./g, " dot "));
  for (const [from, to] of SHORT) t = t.replace(from, to);

  // Times and dates first: their digits mean something else on their own.
  // Asked what time it is, nobody adds that it's the evening.
  t = t.replace(/\b([ap])\.m\.(?=\s+[A-Z]|\s*$)/gi, "$1m.").replace(/\b([ap])\.m\./gi, "$1m").replace(/\b(it's|it is|time is)( \w+)? (\d{1,2}:\d{2}) ?[ap]m\b/gi, "$1$2 $3");
  t = t.replace(/\b(\d{4}-\d{2}-\d{2})T(?=\d)/g, "$1 at ");
  t = t.replace(/\b(\d{1,2}):(\d{2})(?::\d{2})?(?:\s*([ap])m\b)?/gi, (all, h, m, half) => (Number(h) < 25 && Number(m) < 60 ? clock(Number(h) % 24, Number(m), half?.toLowerCase()) : all));
  t = t.replace(/\b(\d{1,2})\s*([ap])m\b/gi, (all, h, half) => (Number(h) <= 12 ? clock(Number(h), 0, half.toLowerCase()) : all));
  t = t.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (all, y, m, d) => (MONTHS[m - 1] && d > 0 && d < 32 ? `the ${ordinal(Number(d))} of ${MONTHS[m - 1]}, ${year(Number(y))}` : all));
  const month = `(${MONTHS.join("|")}|${MONTHS.map((m) => m.slice(0, 3)).join("|")})\\b\\.?`;
  const full = (m: string) => MONTHS.find((each) => each.startsWith(m.slice(0, 3)))!;
  t = t.replace(new RegExp(`\\b(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${month}`, "g"), (_, d, m) => `the ${ordinal(Number(d))} of ${full(m)}`);
  t = t.replace(new RegExp(`\\b${month} (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:)`, "g"), (_, m, d) => `${full(m)} the ${ordinal(Number(d))}`);
  t = t.replace(/\b(in|since|by|from|until|of|and|year|In|Since|By|From|Until|January|February|March|April|May|June|July|August|September|October|November|December|(?:first|second|third|\w+th),)( |, )(1[1-9]\d\d|20\d\d)\b(?![\d,.]*\d|\s?%)/g, (_, before, space, y) => before + space + year(Number(y)));

  // A phone number, an address or a version is read figure by figure.
  t = t.replace(/(?<![\d.,])\+?\d{2,5}(?: \d{3,4}){2,3}\b/g, (phone) => phone.replace(/\D*(\d+)/g, (_, part) => ` ${digits(part)},`).replace(/,$/, ""));
  t = t.replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, (ip) => ip.split(".").map((part) => digits(part).replace(/\boh\b/g, "zero")).join(" dot "));
  t = t.replace(/\bv?(\d+(?:\.\d+){2,})\b/g, (_, v: string) => v.split(".").map((part) => number(Number(part))).join(" point "));
  t = t.replace(/\bv(\d+(?:\.\d+)?)\b/g, (_, v: string) => `version ${v.split(".").map((part) => number(Number(part))).join(" point ")}`);

  t = t.replace(new RegExp(`([$£€])\\s?(${NUM})(?: (thousand|million|billion))?`, "g"), (_, sign, n: string, size) => {
    const [one, many, small] = MONEY[sign], [whole, part] = n.replace(/,/g, "").split(".");
    if (size) return `${amount(n)} ${size} ${many}`;
    const cents = part ? Number(part.padEnd(2, "0").slice(0, 2)) : 0;
    if (!Number(whole) && cents) return `${number(cents)} ${small}`;
    return `${number(Number(whole))} ${Number(whole) === 1 ? one : many}${cents ? ` ${number(cents)}` : ""}`;
  });
  t = t.replace(/(?<![\w.])-(?=\d)/g, "minus ").replace(/\s*[≈~]\s*(?=\d)/g, " about ");
  t = t.replace(new RegExp(`(${NUM})\\s?[-–—]\\s?(${NUM})`, "g"), "$1 to $2");
  t = t.replace(/(\d)\s?[x×*]\s?(\d+)(?=\s?=)/g, "$1 times $2").replace(/(\d)\s?[x×]\s?(?=\d)/g, "$1 by ").replace(/(\d+)x\b/g, "$1 times").replace(/(?<=\s)\+(?=\s?\d)/g, "plus").replace(/\s=\s/g, " is ").replace(/(?<=\d)\s?\+(?=\s|$)/g, " or more");
  t = t.replace(/\b(\d+)\s1\/2\b/g, (_, n) => `${number(Number(n))} and a half`).replace(/\b1\/2\b/g, "half").replace(/\b1\/4\b/g, "a quarter").replace(/\b3\/4\b/g, "three quarters");
  t = t.replace(/½/g, " and a half").replace(/\b(\d+) of (\d+)\b/g, "$1 of $2").replace(/(\d+)\/(\d+)/g, "$1 out of $2");
  t = t.replace(/\b(\d{1,3})(?:st|nd|rd|th)\b/g, (_, n) => ordinal(Number(n)));
  t = t.replace(new RegExp(`(${NUM})\\s?(${UNIT})(?![\\w])`, "g"), (_, n: string, unit) => {
    const value = Number(n.replace(/,/g, ""));
    return `${amount(n)} ${UNITS[unit][value === 1 ? 0 : 1]}`;
  });
  // node3 and gpu-2 are "node three" and "gpu two"
  t = t.replace(/([A-Za-z])-?(\d+)\b/g, "$1 $2").replace(new RegExp(`(?<![\\w])(${NUM})(?![\\w])`, "g"), (n) => amount(n));
  t = t.replace(/(\d+)/g, (n) => ` ${amount(n)} `);

  t = t.replace(/&/g, " and ").replace(/@/g, " at ").replace(/\s?[—–]\s?/g, ", ").replace(/\s-\s/g, ", ").replace(/…|\.{3,}/g, "...");
  t = t.replace(/[/\\|_]/g, " ").replace(/[()[\]{}<>]/g, ", ").replace(/[#^*=+~]/g, " ");
  return t.replace(/\s+([,.;:!?])/g, "$1").replace(/([,;:])[,;:\s]*(?=[,.;:!?])/g, "").replace(/^[\s,;:]+/, "").replace(/\s+/g, " ").trim();
}
