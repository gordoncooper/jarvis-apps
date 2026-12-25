// The words of a web page without what's around them, as plain Markdown. One pass, and nothing in the page is run.

const RAW = new Set(["script", "style", "noscript", "template", "textarea", "title", "iframe", "xmp", "noembed", "noframes"]);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const BLOCK = new Set(["p", "div", "section", "article", "main", "header", "footer", "aside", "nav", "h1", "h2", "h3", "h4", "h5", "h6", "ul", "ol", "li", "dl", "dt", "dd", "table", "thead", "tbody", "tfoot", "tr", "pre", "blockquote", "figure", "figcaption", "form", "fieldset", "details", "summary", "address", "hr", "body"]);
const SKIP = new Set(["nav", "footer", "button", "select", "dialog", "svg", "math", "object", "canvas", "audio", "video", "menu"]);
const ENDS: Record<string, string[]> = { li: ["li"], dt: ["dt", "dd"], dd: ["dt", "dd"], tr: ["tr", "td", "th"], td: ["td", "th"], th: ["td", "th"], option: ["option"], p: ["p"] };
const CLUTTER = /(?:^|[\s_-])(?:cookies?|consent|gdpr|breadcrumbs?|sidebar|share|sharing|social|newsletter|subscribe|related|promo|advert|ads|banner|pagination|skip-link|toolbar|popup|modal)(?:$|[\s_-])/i;
const ASIDE = /note|tip|warning|caution|admonition|callout|info/i;
const DEEP = 2000;

type Open = { name: string; skip: boolean; aside: boolean; main: boolean; pre: boolean };
type Block = { text: string; links: number; main: boolean; aside: boolean; table: number };
const CELL = "\u0001"; // begins one, until its row is whole

export function readHtml(html: string): { title: string; text: string } {
  const stack: Open[] = [{ name: "", skip: false, aside: false, main: false, pre: false }];
  const blocks: Block[] = [];
  let title = "", h1 = "", text = "", links = 0, inLink = 0, prefix = "", tooDeep = 0, inRow = false, tables = 0;
  const top = () => stack[stack.length - 1];

  const flush = () => {
    const { main, aside, pre } = top();
    const cells = inRow ? text.split(CELL).slice(1).map((c) => c.replace(/\s+/g, " ").trim()) : [];
    inRow = false;
    if (cells.filter(Boolean).length > 1) { blocks.push({ text: `| ${cells.map((c) => c.replaceAll("|", "\\|")).join(" | ")} |`, links, main, aside, table: tables }); text = ""; links = 0; return; }
    text = text.replaceAll(CELL, " ");
    const body = pre ? text.replace(/^\n+|\s+$/g, "") : text.replace(/[ \t\n\r\f]+/g, " ").trim();
    if (body) {
      if (prefix === "# " && !h1) h1 = body;
      blocks.push({ text: pre ? "```\n" + body + "\n```" : prefix + body, links, main, aside, table: 0 });
      prefix = "";
    }
    text = ""; links = 0;
  };
  const close = (to: number) => {
    while (stack.length > to) {
      if (BLOCK.has(top().name)) { if (inRow && top().name !== "tr") text += " "; else flush(); }
      stack.pop();
    }
  };

  const open = new Set<string>(); // elements that never end, so their end is looked for only once
  for (let i = 0; i < html.length; ) {
    const lt = html.indexOf("<", i);
    const chars = html.slice(i, lt < 0 ? html.length : lt);
    if (chars && !top().skip && !tooDeep) {
      const words = entities(chars);
      text += words;
      if (inLink) links += words.trim().length;
    } else if (chars && tooDeep) text += entities(chars);
    if (lt < 0) break;
    if (html.startsWith("<!--", lt)) { const end = html.indexOf("-->", lt + 4); i = end < 0 ? html.length : end + 3; continue; }
    const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9:-]{0,40})/.exec(html.slice(lt, lt + 44));
    if (!m) {
      if (html[lt + 1] === "!" || html[lt + 1] === "?") { const end = html.indexOf(">", lt); i = end < 0 ? html.length : end + 1; }
      else { if (!top().skip) text += "<"; i = lt + 1; }
      continue;
    }
    const name = m[2].toLowerCase();
    const [attrs, end] = attributes(html, lt + m[0].length);
    i = end;
    if (m[1]) {
      if (name === "a" && inLink) inLink--;
      if (tooDeep && !VOID.has(name)) { tooDeep--; if (BLOCK.has(name)) text += "\n"; continue; }
      for (let at = stack.length - 1, looked = 0; at > 0 && looked < 60; at--, looked++) if (stack[at].name === name) { close(at); break; }
      continue;
    }
    if (RAW.has(name)) {
      const re = new RegExp(`</${name}[\\s>/]`, "ig");
      re.lastIndex = i;
      const stop = open.has(name) ? null : re.exec(html);
      if (!stop) open.add(name);
      if (name === "title" && !title && !top().skip) title = entities(html.slice(i, stop ? stop.index : html.length)).replace(/\s+/g, " ").trim().slice(0, 300);
      if (!stop) { if (name === "title") continue; break; }
      i = html.indexOf(">", stop.index) + 1 || html.length;
      continue;
    }
    if (ENDS[name]) {
      // An li, a row or a cell ends the one before it, though its end was never written.
      for (let at = stack.length - 1; at > 0; at--) {
        if (ENDS[name].includes(stack[at].name)) { close(at); if (name !== "tr") break; }
        else if (/^(ul|ol|dl|table|tbody|thead|div|section|article|blockquote)$/.test(stack[at].name)) break;
      }
    } else if (BLOCK.has(name) && top().name === "p") close(stack.length - 1);
    if (name === "br") { text += top().pre ? "\n" : " "; continue; }
    if (name === "hr") { flush(); continue; }
    if (VOID.has(name)) continue;
    // What stands in a cell stays in its row, unless it's a table made to lay out a page.
    if (inRow && text.length < 2000 && /^(?:p|div|ul|ol|li|dl|dt|dd|pre|address|blockquote|figure|figcaption)$/.test(name)) text += " ";
    else if (BLOCK.has(name)) flush();
    if (inRow && name !== "td" && name !== "th") { /* no line of its own, so no mark either */ }
    else if (/^h[1-6]$/.test(name)) prefix = "#".repeat(Number(name[1])) + " ";
    else if (name === "li") prefix = "- ";
    else if (name === "table") tables++;
    else if (name === "tr") inRow = true;
    else if (name === "td" || name === "th") text += inRow ? CELL : " ";
    if (name === "a" && !/\/>$/.test(html.slice(end - 2, end))) inLink++;
    if (html[end - 2] === "/" && !BLOCK.has(name)) continue;
    if (stack.length >= DEEP) { tooDeep++; continue; }
    const up = top();
    const skip = up.skip || SKIP.has(name) || hidden(attrs) || (name === "header" && !up.main) || /navigation|banner|contentinfo|search|dialog/.test(attrs.role ?? "");
    const aside = up.aside || (name === "aside" && !ASIDE.test(attrs.class ?? "")) || CLUTTER.test(`${attrs.class ?? ""} ${attrs.id ?? ""}`.slice(0, 300));
    stack.push({ name, skip, aside, main: up.main || name === "main" || name === "article" || attrs.role === "main", pre: up.pre || name === "pre" });
  }
  close(1);
  flush();

  // The page's own main part where it names one that holds something, else all of it without the lists of links.
  const size = (list: Block[]) => list.reduce((sum, b) => sum + b.text.length, 0);
  const main = blocks.filter((b) => b.main);
  let kept = size(main) >= 200 || size(main) > size(blocks) / 2 ? main : blocks.filter((b) => b.links < b.text.length * 0.6 || b.text.length > 200);
  const calm = kept.filter((b) => !b.aside);
  if (size(calm) >= size(kept) * 0.4) kept = calm;
  let out = "";
  kept.forEach((b, i) => {
    const list = /^- /.test(b.text) && /^- /.test(kept[i - 1]?.text ?? "");
    const row = b.table > 0 && b.table === kept[i - 1]?.table;
    out += (i ? (list || row ? "\n" : "\n\n") : "") + b.text + (b.table && !row ? `\n|${"---|".repeat(b.text.split(/(?<!\\)\|/).length - 2)}` : "");
  });
  if (h1 && (!title || fits(title, h1))) title = h1;
  return { title: title || h1, text: out };
}

/** "Fixing a leak | The Plain Plumber" is the page "Fixing a leak". */
const fits = (title: string, h1: string) => title.length > h1.length && title.toLowerCase().includes(h1.toLowerCase());
const hidden = (a: Record<string, string>) => "hidden" in a || a["aria-hidden"] === "true" || /display\s*:\s*none|visibility\s*:\s*hidden|font-size\s*:\s*0(?![.\d])|opacity\s*:\s*0(?![.\d])/i.test(a.style ?? "");

/** The attributes this file asks about, and where the tag ends. */
function attributes(html: string, at: number): [Record<string, string>, number] {
  const out: Record<string, string> = {};
  for (;;) {
    while (at < html.length && /[\s/]/.test(html[at])) at++;
    if (at >= html.length) return [out, at];
    if (html[at] === ">") return [out, at + 1];
    const from = at;
    while (at < html.length && !/[\s=>/]/.test(html[at])) at++;
    if (at === from) { at++; continue; }
    const name = at - from < 20 ? html.slice(from, at).toLowerCase() : "";
    while (at < html.length && /\s/.test(html[at])) at++;
    let value = "";
    if (html[at] === "=") {
      at++;
      while (at < html.length && /\s/.test(html[at])) at++;
      const quote = html[at];
      if (quote === '"' || quote === "'") {
        const end = html.indexOf(quote, at + 1);
        value = html.slice(at + 1, Math.min(end < 0 ? html.length : end, at + 400));
        at = end < 0 ? html.length : end + 1;
      } else {
        const start = at;
        while (at < html.length && !/[\s>]/.test(html[at])) at++;
        value = html.slice(start, Math.min(at, start + 400));
      }
    }
    if (/^(?:class|id|role|style|hidden|aria-hidden)$/.test(name) && !(name in out)) out[name] = value;
  }
}

const LATIN = "nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave uacute ucirc uuml yacute thorn yuml".split(" ");
const NAMED: Record<string, string> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", sbquo: "‚", bdquo: "„", bull: "•", euro: "€", trade: "™", larr: "←", rarr: "→", uarr: "↑", darr: "↓", harr: "↔",
  ensp: " ", emsp: " ", thinsp: " ", zwnj: "", zwj: "", prime: "′", Prime: "″", permil: "‰", lsaquo: "‹", rsaquo: "›", minus: "−", ne: "≠", le: "≤", ge: "≥", asymp: "≈", infin: "∞", sum: "∑", radic: "√", check: "✓", OElig: "Œ", oelig: "œ", Scaron: "Š", scaron: "š",
  ...Object.fromEntries(LATIN.map((name, i) => [name, i === 0 ? " " : String.fromCharCode(160 + i)])),
  ...Object.fromEntries("alpha beta gamma delta epsilon zeta eta theta iota kappa lambda mu nu xi omicron pi rho sigmaf sigma tau upsilon phi chi psi omega".split(" ").flatMap((name, i) => [[name, String.fromCharCode(945 + i)], [name[0].toUpperCase() + name.slice(1), String.fromCharCode(913 + i)]])),
};

export function entities(s: string): string {
  if (!s.includes("&")) return s;
  return s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,30}));?/g, (all, dec, hex, name) => {
    if (name) return Object.hasOwn(NAMED, name) ? NAMED[name] : all;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff) ? String.fromCodePoint(code) : "";
  });
}
