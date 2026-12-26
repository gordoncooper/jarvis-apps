// The check a game passes before any browser runs it. The code is only read here, never run: a
// parser finds what a browser would trip over later, such as a word that means nothing, and puts a
// guard in every loop. What it can mend on its own it mends, so the model isn't asked for minutes.
import { Parser, type Node } from "../vendor/acorn.mjs";
import { GONE, WORDS, kit, lists } from "./kit.ts";
import { tame } from "./wall.ts";

export type Problem = { kind: string; message: string; line?: number | null; at?: number };
export type Settings = { title: string; how: string; view: string; controls: string; colors: Record<string, string> };
export type Verdict = { code: string; guarded: string; problems: Problem[]; settings: Settings };

type N = Node & Record<string, any>;
const LANGUAGE = new Set(
  (
    "undefined NaN Infinity Math Object Array Number String Boolean Symbol JSON Date RegExp Map Set WeakMap WeakSet Promise Proxy Reflect Intl BigInt Error TypeError RangeError " +
    "ReferenceError SyntaxError EvalError URIError parseInt parseFloat isNaN isFinite encodeURIComponent decodeURIComponent encodeURI decodeURI Int8Array Uint8Array Uint8ClampedArray Int16Array Uint16Array " +
    "Int32Array Uint32Array Float32Array Float64Array ArrayBuffer DataView Iterator arguments score time beat"
  ).split(" "),
);
const known = new Set([...WORDS, ...LANGUAGE]);

const kids = (n: N): N[] => {
  const out: N[] = [];
  for (const k in n) {
    if (k === "type" || k === "start" || k === "end" || k === "loc") continue;
    const v = n[k];
    if (Array.isArray(v)) out.push(...v.filter((x) => x && typeof x.type === "string"));
    else if (v && typeof v.type === "string") out.push(v);
  }
  return out;
};
const walk = (n: N, fn: (n: N) => void) => {
  fn(n);
  for (const k of kids(n)) walk(k, fn);
};
const bound = (p: N | null): string[] =>
  !p
    ? []
    : p.type === "Identifier"
      ? [p.name]
      : p.type === "ObjectPattern"
        ? p.properties.flatMap((x: N) => bound(x.type === "RestElement" ? x.argument : x.value))
        : p.type === "ArrayPattern"
          ? p.elements.flatMap(bound)
          : p.type === "AssignmentPattern"
            ? bound(p.left)
            : p.type === "RestElement"
              ? bound(p.argument)
              : [];

/** Names used but never declared, with the first line each is used on. */
function strangers(tree: N): Map<string, number> {
  const out = new Map<string, number>();
  const isFn = (n: N) => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);
  const vars = (n: N, set: Set<string>) => {
    // var and function reach the whole function
    for (const k of kids(n)) {
      if (k.type === "FunctionDeclaration") {
        if (k.id) set.add(k.id.name);
        continue;
      }
      if (isFn(k)) continue;
      if (k.type === "VariableDeclaration" && k.kind === "var") for (const d of k.declarations) bound(d.id).forEach((x) => set.add(x));
      vars(k, set);
    }
  };
  const lets = (list: N[], set: Set<string>) => {
    for (const s of list) {
      if (s.type === "VariableDeclaration") for (const d of s.declarations) bound(d.id).forEach((x) => set.add(x));
      if (/^(Class|Function)Declaration$/.test(s.type) && s.id) set.add(s.id.name);
    }
  };
  const visit = (n: N, scopes: Set<string>[]) => {
    if (n.type === "Identifier") {
      if (!known.has(n.name) && !scopes.some((s) => s.has(n.name)) && !out.has(n.name)) out.set(n.name, n.loc.start.line);
      return;
    }
    if (isFn(n)) {
      const s = new Set<string>();
      if (n.type === "FunctionExpression" && n.id) s.add(n.id.name);
      n.params.forEach((p: N) => bound(p).forEach((x) => s.add(x)));
      vars(n.body, s);
      if (n.body.type === "BlockStatement") lets(n.body.body, s);
      const inner = [...scopes, s];
      n.params.forEach((p: N) => pattern(p, inner));
      if (n.body.type === "BlockStatement") n.body.body.forEach((b: N) => visit(b, inner));
      else visit(n.body, inner);
      return;
    }
    if (n.type === "ClassDeclaration" || n.type === "ClassExpression") {
      const inner = [...scopes, new Set<string>(n.id ? [n.id.name] : [])];
      if (n.superClass) visit(n.superClass, inner);
      n.body.body.forEach((m: N) => {
        if (m.computed) visit(m.key, inner);
        if (m.value) visit(m.value, inner);
        if (m.type === "StaticBlock") visit({ ...m, type: "BlockStatement" } as N, inner);
      });
      return;
    }
    if (n.type === "MemberExpression") {
      visit(n.object, scopes);
      if (n.computed) visit(n.property, scopes);
      return;
    }
    if (n.type === "Property") {
      if (n.computed) visit(n.key, scopes);
      visit(n.value, scopes);
      return;
    }
    if (n.type === "LabeledStatement") return visit(n.body, scopes);
    if (n.type === "BreakStatement" || n.type === "ContinueStatement" || n.type === "MetaProperty") return; // labels, and new.target
    if (n.type === "VariableDeclarator") {
      pattern(n.id, scopes);
      if (n.init) visit(n.init, scopes);
      return;
    }
    if (n.type === "CatchClause") {
      const inner = [...scopes, new Set(bound(n.param))];
      visit(n.body, inner);
      return;
    }
    if (n.type === "BlockStatement" || n.type === "SwitchStatement" || /^For/.test(n.type)) {
      const s = new Set<string>(),
        inner = [...scopes, s];
      if (n.type === "BlockStatement") lets(n.body, s);
      else if (n.type === "SwitchStatement") n.cases.forEach((c: N) => lets(c.consequent, s));
      else {
        const h = n.type === "ForStatement" ? n.init : n.left;
        if (h?.type === "VariableDeclaration") lets([h], s);
      }
      kids(n).forEach((k) => visit(k, inner));
      return;
    }
    kids(n).forEach((k) => visit(k, scopes));
  };
  const pattern = (p: N, scopes: Set<string>[]) => {
    if (p.type === "AssignmentPattern") {
      pattern(p.left, scopes);
      visit(p.right, scopes);
    } else if (p.type === "ObjectPattern")
      p.properties.forEach((x: N) => {
        if (x.computed) visit(x.key, scopes);
        pattern(x.value ?? x.argument, scopes);
      });
    else if (p.type === "ArrayPattern") p.elements.forEach((x: N | null) => x && pattern(x, scopes));
  };
  const all = new Set<string>();
  vars(tree, all);
  lets(tree.body, all);
  tree.body.forEach((n: N) => visit(n, [all]));
  return out;
}

/** The value of a plain literal, or undefined for anything that would have to be run. */
const literal = (n: N | undefined): any =>
  !n
    ? undefined
    : n.type === "Literal"
      ? n.value
      : n.type === "TemplateLiteral" && !n.expressions.length
        ? n.quasis[0].value.cooked
        : n.type === "UnaryExpression" && n.operator === "-"
          ? -literal(n.argument)
          : n.type === "ArrayExpression"
            ? n.elements.map(literal)
            : n.type === "ObjectExpression"
              ? Object.fromEntries(
                  n.properties
                    .filter((p: N) => p.type === "Property" && !p.computed)
                    .map((p: N) => [p.key.name ?? p.key.value, literal(p.value)]),
                )
              : undefined;

// These read whatever a model sends, so none of them may slow down on an odd answer: one pass, no going back.
/** What is left of an answer once its thinking is over. */
export const thought = (text: string) => text.split("</think>").at(-1)!;
const longest = (list: string[]) => list.reduce((a, b) => (b.length > a.length ? b : a), "");
const fenced = (text: string) => {
  const out: string[] = [];
  let block: string[] | null = null;
  for (const l of text.split("\n"))
    if (!l.trimStart().startsWith("```")) block?.push(l);
    else if (block) {
      out.push(block.join("\n"));
      block = null;
    } else block = [];
  if (block) out.push(block.join("\n"));
  return out;
};
const scripts = (text: string) => {
  const out: string[] = [],
    low = text.toLowerCase();
  for (let a = low.indexOf("<script"); a >= 0;) {
    const from = low.indexOf(">", a) + 1,
      to = from && low.indexOf("</script", from);
    if (!from || to < 0) break;
    out.push(text.slice(from, to));
    a = low.indexOf("<script", to);
  }
  return out;
};

/** Take the game out of whatever the model wrapped it in. */
export function unwrap(text: string): string {
  let t = thought(text.replace(/\r\n?/g, "\n"));
  t = longest(fenced(t)) || t;
  t = longest(scripts(t)) || t;
  return (
    t
      .replace(/^[ \t]*import\s[^\n]*\n/gm, "")
      .replace(/^export\s+(default\s+)?(?=function|const|let|class)/gm, "")
      .replace(/[\u200b\ufeff]/g, "")
      .trim() + "\n"
  );
}

/** One line of plain words: no line breaks, and no marks that hide text or turn it round. */
export const words = (v: unknown, max: number) =>
  [
    ...String(v ?? "")
      .replace(/[\p{Cc}\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim(),
  ]
    .slice(0, max)
    .join("")
    .trim();
const oneOf = (v: unknown, list: string[], or: string) => (typeof v === "string" && kit.near(v, list)) || or;

export function inspect(raw: string): Verdict {
  const code = tame(unwrap(raw)), // read as the page will run it
    problems: Problem[] = [],
    none: Settings = { title: "Untitled", how: "", view: "tall", controls: "tap", colors: kit.palettes.dusk };
  if (code.length < 80 || !/\bfunction\b|=>|\bgame\s*\(/.test(code))
    return {
      code,
      guarded: code,
      settings: none,
      problems: [{ kind: "empty", message: "There is no game in the answer: send the whole JavaScript file in one ```js block." }],
    };
  if (code.length > 120_000)
    return {
      code,
      guarded: code,
      settings: none,
      problems: [{ kind: "long", message: "The file is far too long. Keep it under 300 lines." }],
    };
  let tree: N;
  try {
    const p = new (Parser as any)({ ecmaVersion: "latest", sourceType: "script", locations: true }, code);
    p.strict = true; // the page's script is
    tree = p.parse();
  } catch (e: any) {
    const line = e.loc?.line ?? null,
      cut = line && line >= code.trimEnd().split("\n").length && /Unexpected token|Unterminated/.test(e.message);
    return {
      code,
      guarded: code,
      settings: none,
      problems: [
        {
          kind: cut ? "cut" : "syntax",
          line,
          message: cut
            ? "The file stops before it is finished. Write a shorter one, to the end."
            : `SyntaxError: ${String(e.message).replace(/ \(\d+:\d+\)$/, "")}`,
        },
      ],
    };
  }

  for (const [name, line] of strangers(tree)) {
    if (problems.length >= 6) break;
    if (GONE.includes(name))
      problems.push({
        kind: "unknown",
        line,
        message: `"${name}" doesn't exist here. ${/Frame|EventL/.test(name) ? "The kit calls update() and draw(), and input has the controls." : /Audio/.test(name) ? "Use sfx(), note() and music()." : "There is no web page: draw with the kit, or with ctx."}`,
      });
    else {
      const near = kit.near(
        name,
        [...known].filter((w) => w.length > 2),
        2,
      );
      problems.push({
        kind: "unknown",
        line,
        message: `"${name}" is not defined anywhere: not in this file, and not in the kit.${near ? ` Did you mean ${near}?` : ""}`,
      });
    }
  }

  let settings = none,
    ends = false,
    scores = false,
    called = false;
  const top = new Set<string>();
  for (const s of tree.body as N[]) {
    if (s.type === "FunctionDeclaration") top.add(s.id.name);
    if (s.type === "VariableDeclaration") for (const d of s.declarations) bound(d.id).forEach((x) => top.add(x));
  }
  const loops: N[] = [];
  walk(tree, (n) => {
    if (/^(For|While|DoWhile|ForIn|ForOf)Statement$/.test(n.type)) loops.push(n.body);
    if (n.type === "CallExpression" && n.callee.type === "Identifier") {
      const f = kit.also[n.callee.name] ?? n.callee.name;
      if (f === "gameOver" || f === "win") ends = true;
      if (f === "addScore") scores = true;
      if (f === "game" && !called) {
        called = true;
        const o = literal(n.arguments[0]) ?? {},
          colors = o.colors ?? o.palette;
        settings = {
          title: words(o.title, 28) || "Untitled",
          how: words(o.how, 120),
          view: oneOf(o.view, lists.views, "tall"),
          controls: oneOf(o.controls, lists.controls, "tap"),
          colors:
            colors && typeof colors === "object"
              ? {
                  ...kit.palettes.dusk,
                  ...(Object.fromEntries(
                    Object.entries(colors).filter(([k, v]) => k in kit.palettes.dusk && /^#[0-9a-f]{6}$/i.test(String(v))),
                  ) as Record<string, string>),
                }
              : kit.palettes[oneOf(colors, lists.palettes, "dusk")],
        };
      }
    }
    if ((n.type === "AssignmentExpression" && n.left.name === "score") || (n.type === "UpdateExpression" && n.argument.name === "score"))
      scores = true;
  });
  if (!problems.length) {
    if (!top.has("draw"))
      problems.push({ kind: "empty", message: "There is no draw() at the top level of the file. Write function draw() { ... } there." });
    else if (!top.has("update"))
      problems.push({
        kind: "empty",
        message: "There is no update(dt) at the top level of the file. Write function update(dt) { ... } there.",
      });
    else if (!ends)
      problems.push({ kind: "endless", message: "The game never ends. Call gameOver() when the player loses, or win() when they finish." });
    else if (!scores)
      problems.push({
        kind: "scoreless",
        message: "Nothing gives points. Call addScore(n, x, y) when the player does well: people compare scores.",
      });
  }

  // A loop that never ends would hang the player's browser, so each one counts its turns.
  const puts: [number, string][] = loops.flatMap((b): [number, string][] =>
    b.type === "BlockStatement"
      ? [[b.start + 1, "$loop();"]]
      : [
          [b.start, "{$loop();"],
          [b.end, "}"],
        ],
  );
  let guarded = "",
    from = 0;
  for (const [at, text] of puts.sort((a, z) => a[0] - z[0])) {
    guarded += code.slice(from, at) + text;
    from = at;
  }
  guarded += code.slice(from);
  return { code, guarded, problems, settings };
}
