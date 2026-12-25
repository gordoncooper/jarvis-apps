// Cuts a document into pieces: the passages search finds. In order they are the whole text again, so nothing is stored twice.

export type Type = "markdown" | "text" | "code" | "html" | "pdf" | "word";
/** `loc` is a line, or a page in a PDF. `at` is how many lines deep it lies when lines are 90 wide. */
export type Piece = { text: string; trail: string; loc: number; at: number };

const TARGET = 1000; // about 256 tokens
const LONGEST = 1500;
const SHORT = 160;

/** Text as it is kept: one kind of line end, no control characters, and nothing invisible that would split a word. */
export function clean(text: string): string {
  return text.toWellFormed().replace(/\r\n?/g, "\n").replace(/[\0-\x08\x0b\x0c\x0e-\x1f\x7f\u00ad\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g, (c) => (c === "\u2028" || c === "\u2029" || c === "\f" || c === "\v" ? "\n" : ""));
}

export function typeOf(name: string): Type | null {
  const file = name.slice(name.lastIndexOf("/") + 1).toLowerCase();
  const ext = file.includes(".") ? file.slice(file.lastIndexOf(".") + 1) : "";
  if (/^(md|markdown|mdx|rst|adoc|org)$/.test(ext) || /^(readme|changelog|contributing|authors)$/.test(file)) return "markdown";
  if (/^(html?|xhtml)$/.test(ext)) return "html";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "word";
  if (/^(txt|text|csv|tsv|log|srt|vtt|tex|license)$/.test(ext) || /^(license|copying|notice)$/.test(file)) return "text";
  if (/^(ts|tsx|js|jsx|mjs|cjs|py|pyi|sh|bash|zsh|fish|go|rs|c|h|cc|cpp|hpp|cs|java|kt|kts|swift|rb|php|pl|lua|r|jl|scala|clj|ex|exs|erl|hs|ml|sql|css|scss|less|vue|svelte|ya?ml|toml|json|jsonc|json5|ini|cfg|conf|properties|env|xml|proto|graphql|gql|tf|hcl|nix|cue|j2|tmpl|tpl|service|ps1|bat|asm|zig|dart|gradle|cmake|mk|patch|diff)$/.test(ext) || /^(dockerfile|makefile|justfile|vagrantfile|procfile|\.[a-z]+rc|\.gitignore|\.editorconfig)$/.test(file)) return "code";
  return null;
}

type Line = { start: number; end: number; blank: boolean; heading?: { level: number; text: string } };

/** Pieces of one document, or of one page of it with `page`. `many` is how many it has already: past 1,000 the short ones are joined. */
export function split(text: string, type: Type, opts: { page?: number; trail?: string[]; at?: number; many?: number } = {}): Piece[] {
  const trail: string[] = opts.trail ?? [];
  const pieces: Piece[] = [];
  const least = (opts.many ?? 0) + text.length / TARGET > 1000 ? TARGET / 2 : type === "code" ? TARGET / 2 : 0;
  let from = 0, soft = 0, line = 1, firstLine = 1, rows = opts.at ?? 0, firstRow = rows, fence = false, body = false, softLine = 1, softRow = rows;
  let above = trail.filter(Boolean).join(" › ");

  const cut = (to: number, nextLine: number, nextRow: number) => {
    if (to > from) pieces.push({ text: text.slice(from, to), trail: above, loc: opts.page ?? firstLine, at: firstRow });
    from = to; soft = to; firstLine = nextLine; firstRow = nextRow; softLine = nextLine; softRow = nextRow; body = false;
    above = trail.filter(Boolean).join(" › ");
  };

  let before: Line | null = null;
  for (const now of lines(text, type)) {
    const { start, end } = now;
    const raw = text.slice(start, Math.min(end, start + 200));
    if (type !== "code" && /^\s*(```|~~~)/.test(raw)) fence = !fence;
    const heading = fence ? undefined : now.heading;
    if (heading) {
      const size = start - from;
      if (body && (size >= least || size >= SHORT * 4)) cut(start, line, rows);
      trail.length = Math.min(trail.length, Math.max(0, heading.level - 1));
      while (trail.length < heading.level - 1) trail.push("");
      trail.push(heading.text);
      if (!body || from === start) above = trail.filter(Boolean).join(" › ");
    }
    // Before a line that would make the piece too long, cut at the last good spot.
    if (end - from > TARGET && start > from) {
      if (soft > from && soft - from >= SHORT && (soft < start || end - from > LONGEST)) cut(soft, softLine, softRow);
      if (end - from > LONGEST && start - from >= SHORT) cut(start, line, rows);
    }
    // One line that is too long by itself: at the ends of sentences, else between words, else where it must be.
    while (end - from > LONGEST) {
      const to = sentence(text, from + SHORT, from + TARGET);
      cut(to, line, rows + Math.floor(Math.max(0, to - start) / 90));
    }
    if (!now.blank && !heading) body = true;
    line++;
    rows += now.blank ? 1 : Math.max(1, Math.ceil((end - start) / 90));
    // A good spot to cut: after a blank line, or in code before a line that isn't indented.
    if (now.blank && !fence) { soft = end; softLine = line; softRow = rows; }
    else if (type !== "code" && before && !before.blank && end - from > TARGET * 0.75 && /[.!?:;|]\s*$/.test(raw)) { soft = end; softLine = line; softRow = rows; }
    before = now;
  }
  cut(text.length, line, rows);
  // A short end with no word of its own goes with the piece before it.
  const end = pieces.at(-1), last = pieces.at(-2);
  if (end && last && end.text.length < SHORT && !/[\p{L}\p{N}]/u.test(end.text)) { last.text += end.text; pieces.pop(); }
  if (type === "code") for (const piece of pieces) piece.trail = names(piece.text) || piece.trail;
  return pieces;
}

/** Where to cut in text[least, most): after a sentence, else after a space, else before a whole character. */
function sentence(text: string, least: number, most: number): number {
  const part = text.slice(least, most);
  let best = -1;
  for (const m of part.matchAll(/[.!?。！？][)"'’”\]]*(?:\s+|(?<=[。！？]))/g)) best = m.index + m[0].length;
  if (best < 0) best = part.lastIndexOf(" ") + 1 || part.lastIndexOf("\t") + 1;
  if (best > 0) return least + best;
  const code = text.charCodeAt(most);
  return code >= 0xdc00 && code <= 0xdfff ? most - 1 : most;
}

function* lines(text: string, type: Type): Generator<Line> {
  let held: Line | null = null, beforeBlank = true;
  for (let start = 0; start < text.length; ) {
    const nl = text.indexOf("\n", start);
    const end = nl < 0 ? text.length : nl + 1;
    const raw = text.slice(start, Math.min(end, start + 300)).trim();
    const now: Line = { start, end, blank: raw === "" };
    start = end;
    if (type !== "code" && raw) {
      const hash = /^(#{1,6})\s+(\S.*?)\s*#*$/.exec(raw);
      if (hash) now.heading = { level: hash[1].length, text: hash[2].replace(/[*_`]+/g, "").slice(0, 120) };
      else if (held && !held.blank && !held.heading && /^(={3,}|-{3,}|~{3,})$/.test(raw)) {
        const title = text.slice(held.start, held.end).trim();
        if (title.length < 100 && !/[|]/.test(title)) held.heading = { level: raw[0] === "=" ? 1 : raw[0] === "-" ? 2 : 3, text: title };
      }
    }
    if (held) {
      // Plain text has headings too: a short line alone, numbered or in capitals.
      if ((type === "text" || type === "pdf") && !held.heading && !held.blank && beforeBlank) held.heading = plainHeading(text.slice(held.start, held.end).trim(), now.blank);
      yield held;
      beforeBlank = held.blank;
    }
    held = now;
  }
  if (held) yield held;
}

function plainHeading(raw: string, blankAfter: boolean): Line["heading"] {
  if (raw.length > 80 || raw.length < 3 || /[,;|]$/.test(raw)) return undefined;
  const numbered = /^(\d{1,2}(?:\.\d{1,2}){0,3})[.)]?\s+\p{Lu}[^.]*$/u.exec(raw);
  if (numbered) return { level: 1 + numbered[1].split(".").length, text: raw };
  if (/^(?:chapter|part|section|appendix|kapitel|abschnitt)\s+[\dIVXA-D]+\b/i.test(raw)) return { level: 2, text: raw };
  if (/\p{Lu}{3}/u.test(raw) && raw === raw.toUpperCase() && !/^[A-Z]{0,3}[\d\s.:/-]+$/.test(raw)) return { level: 2, text: raw };
  if (blankAfter && !/[.!?:]$/.test(raw) && raw.length < 60 && /^\p{Lu}/u.test(raw) && raw.split(/\s+/).length <= 8) return { level: 3, text: raw };
  return undefined;
}

const NAMED = /^([ \t]*)(?:export\s+|default\s+|public\s+|private\s+|protected\s+|static\s+|async\s+|abstract\s+|final\s+|pub(?:\([a-z]+\))?\s+)*(?:function\*?|class|def|fn|func|interface|type|struct|enum|trait|impl|module|namespace|const|let|var)\s+(?:\([^)]*\)\s*)?([A-Za-z_$][\w$]*)/gm;

/** What a piece of code defines, by name: its first few. */
function names(text: string): string {
  const found: string[] = [];
  for (const m of text.matchAll(NAMED)) if (m[1].length <= 4 && !found.includes(m[2])) found.push(m[2]);
  return found.slice(0, 4).join(", ");
}

/** The look of a page from afar, 44 rows: how far each reaches (0 to 9), h for a heading, a space for none. */
export class Outline {
  private rows: string[] = [];
  private every = 1;
  private n = 0;
  total = 0;
  add(text: string): void {
    for (const line of text.split("\n")) {
      const long = line.trimEnd().length;
      const shape = !long ? " " : /^#{1,6}\s/.test(line) ? "h" : "";
      for (let left = long; ; left -= 90) {
        this.total++;
        if (this.n++ % this.every === 0) this.rows.push(shape || String(Math.min(9, Math.floor(Math.min(left, 90) / 10))));
        if (left <= 90) break;
      }
      if (this.rows.length > 4000) { this.rows = this.rows.filter((_, i) => i % 2 === 0); this.every *= 2; }
    }
  }
  toString(): string {
    if (this.rows.length <= 44) return this.rows.join("");
    return Array.from({ length: 44 }, (_, i) => this.rows[Math.floor((i * this.rows.length) / 44)]).join("");
  }
}
