// A made-up library with the made-up house in it (house.ts), which answers the calls Jarvis makes of one. It finds
// things by their words alone: enough for a test, and for asking a real model about a home that nobody lives in.
import { createHouse } from "../src/server/house.ts";
import { ABOUT, NOTES, TOLD } from "./house.ts";

export const TITLE = "Almanac";                   // what it calls itself: no app has that name
type Kind = "told" | "note" | "file" | "about" | "repository";
interface Doc { id: number; kind: Kind; title: string; text: string; heard: string; changed: number }
class No extends Error {}

const SMALL = new Set("the and for with that this our your my their his her its it's is are was were be do does did has have had can could should would will shall may might not but too also about into out over under when what where which who whose how why all any some there here then than from you we they he she i me us them him to of in on at by as an a or if so no yes up down says say said tell told know long get go goes going take takes give time today tonight now".split(" "));
const words = (text: string) => (text.toLowerCase().replace(/[’‘]/g, "'").match(/\d+(?:[.:]\d+)*|[\p{L}'-]{2,}/gu) ?? []).map((word) => word.replace(/'s$/, "")).filter((word) => !SMALL.has(word)).map((word) => word.replace(/(?<=\w{3})(?:es|s|ed|ing|e)$/, ""));

export function createLibrary({ bare = false } = {}) {
  let ids = 0, server: Bun.Server<undefined> | null = null, clock = 0;
  const docs: Doc[] = [], now = () => (clock = Math.max(clock + 1, Date.now()));
  const add = (kind: Kind, title: string, text: string, heard = ""): Doc => { const doc = { id: ++ids, kind, title, text, heard, changed: now() }; docs.push(doc); return doc; };
  const page = add("about", "About this home", bare ? "" : ABOUT);
  const told = () => docs.filter(({ kind }) => kind === "told").sort((a, b) => b.changed - a.changed);
  const drop = (id: number) => { const [gone] = docs.splice(docs.findIndex((doc) => doc.id === id), 1); return gone!; };
  const data = (content: object, text = "") => ({ content: [{ type: "text", text }], structuredContent: content }), listed = (all: Doc[]) => data({ total: all.length, docs: all.map(({ id, title, changed }) => ({ id, title, date: changed })) });

  const does: Record<string, (given: any) => object> = {
    about: () => data({ text: page.text, date: page.changed }),
    search({ query, limit = 6 }) {
      const all = docs.flatMap((doc) => doc.text.split("\n---\n").map((text, n) => ({ doc, n, text, has: new Set(words(`${doc.title} ${text}`)), called: new Set(words(doc.title)) }))), asked = [...new Set(words(query))];
      const worth = (word: string) => Math.log(1 + all.length / (1 + all.filter(({ has }) => has.has(word)).length)), sum = (list: string[]) => list.reduce((so, word) => so + worth(word), 0);
      const found = all.map(({ has, called, ...each }) => ({ ...each, fit: asked.length ? sum(asked.filter((word) => has.has(word))) / sum(asked) : 0, name: asked.filter((word) => called.has(word)).length })).filter(({ fit }) => fit > 0).sort((a, b) => b.fit - a.fit || b.name - a.name);
      return data({ passages: found.slice(0, limit).map(({ doc, n, text, fit }) => ({ id: `${doc.id}:${n}`, title: doc.title, kind: doc.kind, page: 0, date: doc.changed, text, fit })) });
    },
    list({ source }) { return listed(/told/i.test(source) ? told() : docs.filter(({ kind }) => kind === "note").reverse()); },
    read({ id }) { const doc = docs.find((each) => each.id === Number(id)); if (!doc) throw new No("There's no such document."); return data({}, `${doc.title}\n<<<mark\n${doc.text}\nmark>>>\n`); },
    remember({ text, heard = "", instead }) {
      const line = String(text).replace(/\s+/g, " ").trim(), old = instead === undefined ? undefined : told().find(({ id }) => id === instead), same = told().find(({ text }) => text.toLowerCase() === line.toLowerCase());
      if (!/[\p{L}\p{N}]/u.test(line)) throw new No("There's nothing in it to write down.");
      if (instead !== undefined && !old) throw new No("That line isn't here any more.");
      if (old && same && old !== same) drop(old.id);
      const was = old && old !== same ? old.text : "", doc = same ?? old ?? add("told", line, line);
      if (doc.text !== line || !same) Object.assign(doc, { title: line, text: line, heard, changed: now() });
      return data({ id: doc.id, text: line, instead: was });
    },
    forget({ id }) { if (!told().some((doc) => doc.id === id)) throw new No("That line isn't here any more."); return data({ text: drop(id).text }); },
  };
  const it = {
    add, drop, page, told, lines: () => told().map(({ text }) => text),
    /** As it was at first: the four lines it was told, and no others. */
    reset() { for (const { id } of told()) drop(id); for (const [days, line, heard] of TOLD) { const doc = add("told", line, line, heard); doc.changed = Date.now() - days * 864e5; } },
    get at() { return server!.url.href; },
    start(port = 0) {
      server = Bun.serve({ port, hostname: "127.0.0.1", async fetch(request) {
        const { id, method, params } = (await request.json()) as any;
        try { return Response.json({ jsonrpc: "2.0", id, result: method === "initialize" ? { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: "almanac", title: TITLE, version: "1" } } : does[params.name]!(params.arguments ?? {}) }); } catch (error) { return Response.json({ jsonrpc: "2.0", id, result: { isError: true, content: [{ type: "text", text: error instanceof No ? error.message : "It broke." }] } }); }
      } });
      return it;
    },
    stop() { void server?.stop(true); },
  };
  if (!bare) { for (const [kind, title, text] of NOTES) add(kind, title, text); for (const [, line, heard] of TOLD) add("told", line, line, heard); }
  return it;
}
/** One that answers, and Jarvis's way to it. */
export async function home(how: Parameters<typeof createLibrary>[0] = {}) { const library = createLibrary(how).start(), house = createHouse(library.at); await house.meet?.(); return { library, house }; }   // 0.4.0, which compare.ts runs too, has no meet

// For e2e/run.mjs: where it is, until it's told to stop.
if (import.meta.main) { const { at } = createLibrary().start(); console.log(JSON.stringify({ library: at })); }
