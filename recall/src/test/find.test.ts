import { afterAll, beforeAll, expect, test } from "bun:test";
import { distance } from "../src/find.ts";
import { embeddings } from "./stand-ins.ts";
import { start, web, type Recall } from "./stage.ts";

let recall: Recall;
const stand = web(), meaning = embeddings({ dims: 256, groups: [["hut", "boathouse", "shed"], ["money", "price", "cost"]] });
const titles = async (q: string, more = "") => (await recall.find(q, more)).results.map((r: any) => r.title);

beforeAll(async () => {
  recall = await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, RECALL_EMBEDDINGS: meaning.host });
  for (const text of [
    "Boiler\n\nBoiler pressure sits at 1.2 bar when it's cold.", "Boathouse\n\nThe spare key hangs under the second cleat.", "Regatta\n\nLunch for forty, no nuts.",
    "Kubernetes notes\n\nRestart the kubelet on node3, then drain it.", "Van\n\nTyres at 2.9 bar in front.", "Pump\n\nThe price of a BP-12 seal is 28.40.", "Tides\n\nLow water at 14:32.",
  ]) await recall.ask("/api/note", { text });
  await recall.settle(true);
}, 30_000);
afterAll(async () => { await recall.stop(); stand.stop(); meaning.stop(); });

test("a note is found the moment it's kept, and gone the moment it's removed", async () => {
  const { id } = await recall.ask("/api/note", { text: "The quokka enclosure closes at four." });
  expect((await recall.find("quokka")).results.map((r: any) => r.doc)).toEqual([id]);
  await recall.ask(`/api/note/${id}`, { text: "The wallaby enclosure closes at four." });
  expect(await titles("quokka")).toEqual([]);
  expect(await titles("wallaby")).toHaveLength(1);
  await recall.ask(`/api/doc/${id}`, undefined, "DELETE");
  expect(await titles("wallaby")).toEqual([]);
});

test("half a word, a slip, another form of it and a joined word all find it", async () => {
  expect((await titles("kubern", "&typing=1"))[0]).toBe("Kubernetes notes");
  const slip = await recall.find("kuberntes");
  expect([slip.results[0].title, slip.instead]).toEqual(["Kubernetes notes", [["kuberntes", "kubernetes"]]]);
  expect((await titles("restarting"))[0]).toBe("Kubernetes notes");
  for (const q of ["BP-12", "bp12", "BP 12"]) expect((await titles(q))[0]).toBe("Pump");
  expect((await titles("14:32"))[0]).toBe("Tides");
});

test("a number and its unit, a maker's letters and theirs, however they're written", async () => {
  const written = { "Drill\n\nAn 18 mm bit.": ["18mm", "18 mm"], "Filter\n\nFor the LV450 only.": ["LV 450", "lv 450", "LV-450"], "Disk\n\nA 4TB one.": ["4 TB", "4tb"], "Flour\n\nTake 500g of rye.": ["500 g", "500g rye"], "Roof\n\nIt came to £1,250.": ["1250", "£1,250"], "Paint\n\nRAL9010, matt.": ["RAL 9010"], "鍵\n\n合鍵は朝に渡す。": ["鍵", "朝"], "Cake 🎂\n\nThree eggs.": ["🎂"], "Ключи\n\nКлючи у соседа.": ["ключ", "ключы"], "Police\n\nHaftpflichtversicherung läuft im Mai aus.": ["Haftpflicht"] };
  const ids: number[] = [];
  for (const [text, queries] of Object.entries(written)) {
    const { id } = await recall.ask("/api/note", { text });
    ids.push(id);
    for (const q of queries) { const { results } = await recall.find(q); expect([q, results[0]?.doc, results[0]?.missing]).toEqual([q, id, []]); }
  }
  for (const id of ids) await recall.ask(`/api/doc/${id}`, undefined, "DELETE");
});

test("a phrase in quotes has to be there", async () => {
  expect(await titles('"spare key"')).toEqual(["Boathouse"]);
  expect(await titles('"key spare"')).toEqual([]);
});

test("it says why: the words found and missing, where they are, and what matched by meaning", async () => {
  const [best] = (await recall.find("boiler pressure valve")).results;
  expect([best.found, best.missing, best.marks.map(([s, e]: number[]) => best.text.slice(s, e))]).toEqual([["boiler", "pressure"], ["valve"], ["Boiler", "Boiler", "pressure"]]);
  const { results, meaning } = await recall.find("hut");
  expect([meaning, results[0].title, results[0].by, results[0].found]).toEqual([true, "Boathouse", "meaning", []]);
});

test("meaning has a say in the order, and where in a document the words are", async () => {
  const ids = [(await recall.ask("/api/note", { text: "Key of the piano\n\nThe key sticks." })).id, (await recall.ask("/api/note", { text: "Shed\n\nIts key hangs there." })).id];
  await recall.settle(true);
  const first = async (q: string) => (await recall.find(q)).results.map((r: any) => r.doc).find((d: number) => ids.includes(d));
  expect([await first("key"), await first("hut key")]).toEqual(ids);
  const { id } = await recall.ask("/api/note", { text: Array.from({ length: 9 }, (_, i) => `## Part ${i}\n\n${i % 4 ? "Nothing." : "The kubelet stops."} ${"Filler goes here. ".repeat(15)}`).join("\n\n") });
  const at = async (q: string) => { const { places, half } = await recall.ask(`/api/doc/${id}/places?q=${q}`); return [places.map((p: any) => p.seq), half]; };
  expect([await at("kubelet"), await at("kubel"), await at("kubelet+stops"), await at("zymurgy")]).toEqual([[[0, 4, 8], false], [[0, 4, 8], true], [[0, 4, 8], false], [[], true]]);
  for (const each of [...ids, id]) await recall.ask(`/api/doc/${each}`, undefined, "DELETE");
});

test("another app's search gets its turn, however much the page asks", async () => {
  const order: string[] = [], page = Array.from({ length: 40 }, (_, i) => recall.find(`boiler ${i}`).then(() => order.push("page")));
  await Bun.sleep(5);
  await Promise.all([...page, recall.apps.tool("search", { query: "boiler" }).then(() => order.push("app"))]);
  expect(order.indexOf("app")).toBeLessThan(30);
});

test("what isn't in here gives nothing", async () => { expect(await titles("zymurgy xylophone")).toEqual([]); });

test("only one kind, with the count of every kind", async () => {
  await recall.ask("/api/add", { address: `${stand.url}/howto-bleed-radiators.html` });
  await recall.settle(true);
  const { results, kinds } = await recall.find("boiler or radiator", "&kind=page");
  expect(new Set(results.map((r: any) => r.kind))).toEqual(new Set(["page"]));
  expect([kinds.notes, kinds.page]).toEqual([1, 1]);
});

test("odd queries are only queries", async () => {
  for (const q of ['"', '""', "AND OR NOT", "title:boiler", "*", "a*", "(", "{body} : x", "NEAR(a b)", "\\", "%_", "'; DROP TABLE docs; --", "🧭", "\u202e", "x".repeat(5000), "- - -", "NULL"])
    expect(Array.isArray((await recall.find(q)).results)).toBe(true);
  expect((await titles("boiler"))[0]).toBe("Boiler");
});

test("slips between two words", () => {
  expect([distance("boiler", "boiler", 2), distance("boiler", "bolier", 2), distance("boiler", "boler", 2), distance("boiler", "toaster", 2)]).toEqual([0, 1, 1, 3]);
});
