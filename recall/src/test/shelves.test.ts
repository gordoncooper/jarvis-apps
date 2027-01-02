// Who can read what: three shelves, two doors, and the page with and without its password.
import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { embeddings, model } from "./stand-ins.ts";
import { feed, start, web, type Recall } from "./stage.ts";

const MINE = 0, APPS = 1, HOUSE = 2;
const running: { stop(): unknown }[] = [];
afterEach(async () => { for (const each of running.splice(0)) await each.stop(); });
const also = <T extends { stop(): unknown }>(each: T): T => { running.push(each); return each; };
const blob = (text: string) => new Blob([text]);

/** Everything someone without a password can ask the page, and what each door answers, for one query. Numbers made up afresh each time are left out. */
async function every(recall: Recall, q: string, docs: number[] = [], sources: number[] = []): Promise<Record<string, string>> {
  const guest = recall.device(), e = encodeURIComponent, out: Record<string, string> = {};
  for (const path of [`find?q=${e(q)}`, `find?typing=1&q=${e(q)}`, `find?kind=notes&q=${e(q)}`, `find?kind=files&q=${e(q)}`, `ask?q=${e(q)}`, "state", "things", "things?shelf=0", "things?shelf=1&kind=files", "things?kind=repo", "things?from=2&n=1", ...docs.flatMap((id) => [`doc/${id}`, `doc/${id}/places?q=${e(q)}`, `doc/${id}/original`]), ...(docs.length ? [`docs?ids=${docs.join()}`] : []), ...sources.flatMap((id) => [`docs?source=${id}`, `docs?source=${id}&name=${e(q)}`, `find?source=${id}&q=${e(q)}`]), "labels", "labels?kind=notes", "removed", `things?label=${e(q)}`, `find?label=house&q=${e(q)}`])
    out[`page ${path}`] = await (await guest.send(`/api/${path}`)).text();
  for (const [name, door] of [["apps", recall.apps], ["house", recall.house]] as const) for (const [tool, args] of [["search", { query: q }], ["search", { query: q, limit: 20 }], ["list", {}], ["list", { name: q }], ...docs.map((id) => ["read", { id: String(id) }] as const), ...sources.flatMap((source) => [["list", { source }], ["search", { query: q, source }]] as const)] as const)
    out[`${name} ${tool} ${JSON.stringify(args)}`] = JSON.stringify(await door.call(tool, args));
  // The marks round a quote, the ids, the clock, and what stands for all of them.
  for (const key in out) out[key] = out[key]!.replace(/<<<\w{6}|\w{6}>>>/g, "<>").replace(/"key":"[0-9a-f-]{36}"/g, "").replace(/\b\d{6,}\b/g, "#").replace(/"(?:ms|version)":[^,}]+/g, "");
  return out;
}

const HOUSEHOLD = ["Bins\n\nThe bins go out on Tuesday evening, the green one every other week.", "Boiler\n\nThe boiler is in the cellar. Keep the pressure at 1.3 bar.", "Pancakes\n\nThree eggs, two cups of flour, a pinch of salt.", "Ottoline\n\nThe cat is called Ottoline and has her pill at eight."];
const SECRETS = ["Payslip\n\nMy salary went up to 71200 in Marrakesh. Boiler money.", "Diagnosis\n\nThe rheumatologist said ankylosing, and Ottoline doesn't know.", "Surprise\n\nThe binnacle for Theodora's birthday, hidden behind the boiler.", "Bims\n\nBims, not bins. The pressurise button."];

describe("nothing of a shelf comes out where it may not be read", () => {
  test("whatever is asked, it's the same answer as from a library that never had it", async () => {
    const stand = also(web()), meaning = also(embeddings({ dims: 128, groups: [["money", "salary"], ["ill", "diagnosis"], ["cat", "ottoline"]] })), env = { RECALL_EMBEDDINGS: meaning.host, RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url };
    const poor = also(await start(env)), rich = also(await start(env));
    const hidden = { docs: [] as number[], sources: [] as number[] };
    /** It has said something else before, and there was another like it that's removed. */
    const change = async (recall: Recall, id: number, text: string) => { await recall.ask(`/api/note/${id}`, { text: "Theodora's salary." }); await recall.ask(`/api/note/${id}`, { text }); const { id: other } = await recall.ask("/api/note", { text, shelf: MINE, labels: ["71200"] }); await recall.ask(`/api/doc/${other}`, undefined, "DELETE"); };
    for (const recall of [poor, rich]) {
      // What only one of them has comes in between, so nothing gives it away by its order either.
      for (const [i, text] of HOUSEHOLD.entries()) {
        await recall.ask("/api/note", { text, shelf: HOUSE, labels: ["house"] });
        await Bun.sleep(2); // of two from the same millisecond a random number decides which is the newer
        if (recall === rich) { hidden.docs.push((await recall.ask("/api/note", { text: SECRETS[i], shelf: i % 2 ? APPS : MINE, labels: ["house", "marrakesh"] })).id); await change(recall, hidden.docs.at(-1)!, SECRETS[i]!); hidden.docs.push((await recall.ask(`/api/file?shelf=${MINE}&name=${i}-marrakesh.md`, blob(`# Marrakesh ${i}\n\nThe salary of the boiler man.`))).id); }
      }
      await recall.ask("/api/add", { address: `${stand.url}/howto-bleed-radiators.html`, shelf: HOUSE });
      if (recall === rich) hidden.sources.push((await recall.ask("/api/add", { address: "example/tidepool", shelf: MINE })).id, (await recall.ask("/api/add", { address: `${stand.url}/howto-condensation-and-mould.html`, shelf: APPS })).id, (await recall.source("notes", MINE)).id, (await recall.source("files", MINE)).id);
      await recall.settle(true);
      await recall.ask("/api/password", { password: "eucalyptus" });
    }
    // The apps' door may read My apps: what it's compared with has that too.
    const apart = ["marrakesh", "Marrakehs", "salary boiler", "71200", "71201", "rheumatologist", "binnacle", "bims", "bin", "bi", "pressurise", "press", "theodora ottoline", "money", "ill", "cat", "\"boiler money\"", "\"the boiler\"", "Bims bins", "MAX_WAITING_BATCHES", "condensation", "tide", "boiler", "radiator", "eggs flour zymurgy", "0"];
    for (const q of apart) {
      const [a, b] = await Promise.all([every(poor, q, [1, 100_001], [2]), every(rich, q, [1, 100_001], [2])]);
      for (const key in a) if (!key.startsWith("apps")) expect([q, key, b[key]]).toEqual([q, key, a[key]]);
    }
    // Asked for by their numbers, they aren't there, in the words for what never was. A number that's asked for by mistake is said again, so that is left out.
    const nothing = async (docs: number[], sources: number[]) => { const all = await every(rich, "marrakesh boiler", docs, sources); return Object.entries(all).filter(([key]) => /doc\/|ids=|source|read/.test(key)).map(([key, said]) => [key.replace(/\d{6,}/g, "#"), said]).filter(([key]) => !key!.startsWith("apps")); };
    expect(await nothing(hidden.docs, hidden.sources)).toEqual(await nothing(hidden.docs.map((_, i) => 123_000 + i), hidden.sources.map((_, i) => 123_000 + i)));
    for (const [key, said] of Object.entries(await every(rich, "marrakesh boiler", hidden.docs.filter((_, i) => i % 4 !== 2), hidden.sources.filter((_, i) => i !== 1)))) if (key.startsWith("apps")) expect([key, /marrakesh \d|71200|salary of|theodora|tidepool/i.test(said.replace(/“[^”]*”/g, ""))]).toEqual([key, false]);
  }, 60_000);

  test("the apps' door reads My apps and The house, the house's only The house, and neither says a word of the rest", async () => {
    const recall = also(await start());
    for (const [shelf, word] of [[MINE, "wombat"], [APPS, "numbat"], [HOUSE, "quokka"]] as const) await recall.ask("/api/note", { text: `A ${word}\n\nThe ${word} sleeps by day.`, shelf });
    const finds = async (door: Recall["apps"]) => [...(await door.tool("search", { query: "wombat numbat quokka sleeps", limit: 20 })).matchAll(/^The (\w+) sleeps/gm)].map((m) => m[1]).sort();
    expect([await finds(recall.apps), await finds(recall.house)]).toEqual([["numbat", "quokka"], ["quokka"]]);
    const says = async (door: Recall["apps"]) => { const post = async (method: string) => (await (await fetch(door.at, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: {} }) })).json()) as any; return JSON.stringify([await post("initialize"), await post("tools/list"), await door.call("list"), await door.call("search", { query: "wombat" }), await door.call("search", { query: "quokka" })]); };
    expect(await says(recall.house)).not.toMatch(/\bmine\b|my apps|shelf|shelves|isn't shared|private|signed in|password/i);
    expect(await says(recall.apps)).not.toMatch(/wombat sleeps|A wombat/);
    expect(await recall.apps.tool("list")).toMatch(/Notes \| My apps \| 1 document\n.*Notes \| The house \| 1 document/);
    expect(await recall.house.tool("list")).toMatch(/^source \d+ \| Notes \| 1 document$/);
  });

  test("someone who isn't signed in can't change what they can't see, nor tell that it's there", async () => {
    const stand = also(web()), recall = also(await start({ RECALL_TEST_HOSTS: stand.host })), address = `${stand.url}/howto-bleed-radiators.html`;
    const note = await recall.ask("/api/note", { text: "Payslip\n\nThe salary.", shelf: MINE }), file = await recall.ask(`/api/file?shelf=${APPS}&name=plan.md`, blob("The plan.")), page = await recall.ask("/api/add", { address, shelf: MINE });
    await recall.settle();
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(), before = JSON.stringify((await recall.ask("/api/state")).sources);
    const said = async (id: number, source: number) => JSON.stringify([await guest.ask(`/api/note/${id}`, { text: "Gone." }), await guest.ask(`/api/doc/${id}`, { shelf: HOUSE }), await guest.ask(`/api/doc/${id}`, undefined, "DELETE"), await guest.ask(`/api/source/${source}`, { shelf: HOUSE }), await guest.ask(`/api/source/${source}`, { refresh: true }), await guest.ask(`/api/source/${source}`, undefined, "DELETE")]);
    for (const { id } of [note, file]) expect(await said(id, page.id)).toBe(await said(123_456, 123_456));
    for (const [path, body] of [["note", { text: "Mine?", shelf: MINE }], ["note", { text: "Mine?" }], ["add", { address: "example.org", shelf: APPS }], ["password", { password: "mine now" }]] as const) expect([path, (await guest.ask(`/api/${path}`, body)).error !== undefined]).toEqual([path, true]);
    expect((await guest.ask(`/api/file?shelf=${MINE}&name=x.md`, blob("x"))).error).toContain("Sign in");
    expect(JSON.stringify((await recall.ask("/api/state")).sources)).toBe(before);
    // The same file and the same page, put on The house by someone who can't know that they're here: they're new, and so they are for them.
    expect(await guest.ask(`/api/file?shelf=${HOUSE}&name=plan.md`, blob("The plan."))).toMatchObject({ title: "plan.md", had: false });
    expect(await guest.ask("/api/add", { address, shelf: HOUSE })).toMatchObject({ had: false });
    await recall.settle();
    expect((await guest.find("bleed radiator")).results).toHaveLength(1);
    // Twice on their own shelf is once.
    expect([(await guest.ask(`/api/file?shelf=${HOUSE}&name=plan.md`, blob("The plan."))).had, (await guest.ask("/api/add", { address, shelf: HOUSE })).had]).toEqual([true, true]);
    // What's on The house is everyone's to put right.
    const { id } = await guest.ask("/api/note", { text: "Bins\n\nTeusday.", shelf: HOUSE });
    await guest.ask(`/api/note/${id}`, { text: "Bins\n\nTuesday." });
    expect((await guest.find("tuesday")).results).toHaveLength(1);
    await guest.ask(`/api/doc/${id}`, undefined, "DELETE");
    expect((await guest.find("tuesday")).results).toHaveLength(0);
  }, 30_000);
});

describe("moving", () => {
  test("a note, a file, a page: found where it is now, and nowhere else", async () => {
    const stand = also(web()), meaning = also(embeddings({ dims: 64 })), recall = also(await start({ RECALL_TEST_HOSTS: stand.host, RECALL_EMBEDDINGS: meaning.host }));
    const long = Array.from({ length: 40 }, (_, i) => `# Part ${i}\n\nThe quokka of part ${i}. ${"It goes on. ".repeat(30)}`).join("\n\n");
    const note = (await recall.ask("/api/note", { text: "Quokka\n\nIt smiles." })).id, file = (await recall.ask("/api/file?shelf=0&name=quokka.md", blob(long))).id, page = (await recall.ask("/api/add", { address: `${stand.url}/howto-eye-splice.html`, shelf: MINE })).id;
    await recall.settle(true);
    const learned = meaning.texts, seen = async (door: Recall["apps"]) => [new Set([...(await door.tool("search", { query: "quokka", limit: 20 })).matchAll(/ id (\d+):/g)].map((m) => Number(m[1]))).size, (await door.tool("search", { query: "nylon tucks" })).includes("Nylon and polyester")];
    for (const [shelf, apps, house] of [[HOUSE, [2, true], [2, true]], [APPS, [2, true], [0, false]], [MINE, [0, false], [0, false]], [HOUSE, [2, true], [2, true]]] as const) {
      for (const id of [note, file]) expect(await recall.ask(`/api/doc/${id}`, { shelf })).toEqual({ id });
      await recall.ask(`/api/source/${page}`, { shelf });
      expect([shelf, await seen(recall.apps), await seen(recall.house), (await recall.find("quokka")).results.map((r: any) => r.shelf)]).toEqual([shelf, [...apps], [...house], [shelf, shelf]]);
    }
    // Its meaning goes along, and isn't worked out again.
    expect((await recall.settle(true)).unlearned).toBe(0); expect(meaning.texts - learned).toBeLessThan(20); // the questions above
  }, 60_000);

  test("while it's still being read, and while its meaning is worked out, it leaves nothing behind", async () => {
    const meaning = also(embeddings({ dims: 64, delay: 8 })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
    const { id } = await recall.ask(`/api/file?shelf=${HOUSE}&name=long.txt`, blob(Array.from({ length: 90_000 }, (_, i) => `Line ${i} of the long one says quokka${i % 5000} and marsupial.`).join("\n")));
    for (let i = 0; i < 200 && !(await recall.ask(`/api/doc/${id}?n=0`)).pieces; i++) await Bun.sleep(10);
    expect((await recall.ask(`/api/doc/${id}`, { shelf: MINE })).id).toBe(id);
    expect((await recall.ask(`/api/doc/${id}?n=0`)).state).toBe("reading");
    await recall.settle(); await Bun.sleep(1500);
    const house = await recall.house.call("search", { query: "quokka77 marsupial" });
    expect(house.content[0].text).toBe("Nothing here fits. Nowhere in here: “quokka77”, “marsupial”.");
    expect((await recall.find("quokka4999")).results).toHaveLength(1);
  }, 60_000);

  test("a move while someone searches: once it's made, no answer has it any more", async () => {
    const meaning = also(embeddings({ dims: 64 })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
    const { id } = await recall.ask("/api/note", { text: "Quokka\n\nThe quokka is nobody's business.", shelf: HOUSE });
    for (let i = 0; i < 60; i++) await recall.ask("/api/note", { text: `Bilby ${i}\n\nThe bilby of burrow ${i} knows a thing or two.`, shelf: HOUSE });
    await recall.settle(true);
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(), leaks: string[] = [], whole = new Set<string>();
    let hiddenAt = Infinity, going = true, asked = 0;
    const ask = async (name: string, run: () => Promise<string>) => { while (going) { const from = performance.now(), said = (await run()).replace(/“[^”]*”|"q":"[^"]*"/g, ""); asked++; const has = /quokka is nobody/.test(said); if (has && from > hiddenAt) leaks.push(name); if (name === "door") whole.add(`${has} ${/Nowhere in here/.test(said)}`); await Bun.sleep(1); } };
    const all = [ask("find", async () => await (await guest.send("/api/find?q=quokka+bilby")).text()), ask("typing", async () => await (await guest.send("/api/find?typing=1&q=quokk")).text()), ask("doc", async () => await (await guest.send(`/api/doc/${id}`)).text()), ask("door", () => recall.house.tool("search", { query: "quokka bilby" })), ask("ask", async () => await (await guest.send("/api/ask?q=quokka")).text())];
    for (let i = 0; i < 40; i++) { await recall.ask(`/api/doc/${id}`, { shelf: MINE }); hiddenAt = performance.now(); await Bun.sleep(15); hiddenAt = Infinity; await recall.ask(`/api/doc/${id}`, { shelf: HOUSE }); await Bun.sleep(10); }
    going = false; await Promise.all(all);
    expect(asked).toBeGreaterThan(200); expect(leaks).toEqual([]);
    // Each answer is of one moment: it never quotes a word and calls it unknown.
    expect(whole).toEqual(new Set(["true false", "false true"]));
  }, 60_000);

  test("onto a shelf that has the same already, it's one there", async () => {
    const stand = also(web()), recall = also(await start({ RECALL_TEST_HOSTS: stand.host })), address = `${stand.url}/howto-eye-splice.html`;
    const [a, b] = [await recall.ask("/api/file?shelf=0&name=plan.md", blob("The plan.")), await recall.ask("/api/file?shelf=2&name=plan.md", blob("The plan."))], other = await recall.ask("/api/file?shelf=1&name=plan.md", blob("Another plan.")), [p, q] = [await recall.ask("/api/add", { address, shelf: MINE }), await recall.ask("/api/add", { address, shelf: HOUSE })];
    await recall.settle();
    expect(await recall.ask(`/api/doc/${a.id}`, { shelf: HOUSE })).toEqual({ id: b.id });
    expect(await recall.ask(`/api/doc/${other.id}`, { shelf: HOUSE })).toEqual({ id: other.id });
    expect((await recall.ask(`/api/doc/${other.id}`)).key).toBe("plan (2).md");
    expect(await recall.ask(`/api/source/${p.id}`, { shelf: HOUSE })).toEqual({ id: q.id });
    const { sources } = await recall.settle();
    expect([sources.filter((s: any) => s.kind === "page").length, (await recall.find("plan")).results.length]).toEqual([1, 2]);
    expect(await (await recall.send(`/api/doc/${b.id}/original`)).text()).toBe("The plan.");
  }, 30_000);
});

describe("the password", () => {
  test("without one, everyone sees all of it, as before; with one, only a device that's signed in, and that stays so", async () => {
    let recall = also(await start());
    await recall.ask("/api/note", { text: "Payslip\n\nThe salary.", shelf: MINE }); await recall.ask("/api/note", { text: "Bins\n\nTuesday.", shelf: HOUSE });
    const phone = recall.device(), sees = async (device: Recall["device"] extends () => infer D ? D : never) => { const s = await device.ask("/api/state"); return [s.locked, s.all, s.docs, (await device.find("salary")).results.length]; };
    expect(await sees(phone)).toEqual([false, true, 2, 1]);
    const set = await recall.send("/api/password", { method: "POST", body: JSON.stringify({ password: "eucalyptus" }) });
    expect(set.headers.get("set-cookie")).toMatch(/^recall=[\w-]{43}; Path=\/; HttpOnly; SameSite=Strict; Max-Age=34560000$/);
    expect([await sees(recall as never), await sees(phone)]).toEqual([[true, true, 2, 1], [true, false, 1, 0]]);
    for (const wrong of ["Eucalyptus", "", { a: 1 }]) expect(await phone.ask("/api/session", { password: wrong })).toEqual({ error: "That isn't the password." });
    await phone.ask("/api/session", { password: "eucalyptus" });
    expect(await sees(phone)).toEqual([true, true, 2, 1]);
    // It outlives a restart, and nothing of it is in the open.
    await recall.stop();
    expect(readFileSync(join(recall.data, "password"), "utf8")).toMatch(/^\{"hash":"\$argon2id\$[^"]+","token":"[\w-]{43}"\}$/);
    recall = also(await start({}, recall.data));
    const [old, guest] = [recall.device(phone.cookie), recall.device()];
    expect([await sees(old), await sees(guest)]).toEqual([[true, true, 2, 1], [true, false, 1, 0]]);
    // Signing out is for this device; another password is for all the others.
    const desk = recall.device(); await desk.ask("/api/session", { password: "eucalyptus" }); await desk.ask("/api/session", undefined, "DELETE");
    expect([await sees(desk), await sees(old)]).toEqual([[true, false, 1, 0], [true, true, 2, 1]]);
    await desk.ask("/api/session", { password: "eucalyptus" }); await desk.ask("/api/password", { password: "banksia" });
    expect([await sees(desk), await sees(old)]).toEqual([[true, true, 2, 1], [true, false, 1, 0]]);
    // The README's way back in for whoever forgot it.
    rmSync(join(recall.data, "password"));
    expect(await sees(guest)).toEqual([false, true, 2, 1]);
  }, 30_000);

  test("one that's damaged lets nobody in, and a cookie someone else set doesn't count", async () => {
    const recall = also(await start());
    await recall.ask("/api/note", { text: "The salary.", shelf: MINE }); await recall.ask("/api/password", { password: "eucalyptus" });
    const cookie = recall.cookie, good = await Bun.file(join(recall.data, "password")).text(), docs = async (value: string) => (await recall.device(value).ask("/api/state")).docs;
    expect([await docs(cookie), await docs(`recall=x; ${cookie}`), await docs(`__Host-${cookie}`), await docs(cookie.slice(0, -1)), await docs("recall="), await docs(`other${cookie}`)]).toEqual([1, 1, 0, 0, 0, 0]);
    // Over https only the one that no other app's page can set.
    const safely = async (cookie: string) => (await (await recall.device(cookie).send("/api/state", { headers: { "x-forwarded-proto": "https" } })).json() as any).docs; expect([await safely(cookie), await safely(`__Host-${cookie}`)]).toEqual([0, 1]);
    for (const text of ["", "{}", '{"hash":"","token":""}', "nonsense", good.slice(0, 80)]) { writeFileSync(join(recall.data, "password"), text); expect([text, await docs(cookie), await docs("recall="), (await recall.device().ask("/api/session", { password: "" })).error]).toEqual([text, 0, 0, "That isn't the password."]); }
  });

  test("it's checked for every address there is", async () => {
    const recall = also(await start()), { id } = await recall.ask("/api/file?shelf=0&name=salary.md&label=the+salary", blob("# Salary\n\nThe salary."));
    await recall.settle(); await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(), source = (await recall.source("files")).id, server = readFileSync(join(import.meta.dir, "../src/server.ts"), "utf8"), cases = [...server.matchAll(/case "(GET|POST|DELETE) (\w+)":/g)].map((m) => `${m[1]} ${m[2]}`);
    // Every one the server has is tried here, so a new one has to be added to be let through.
    const tried: Record<string, string[]> = { "GET state": ["state"], "GET find": ["find?q=salary"], "GET ask": ["ask?q=salary"], "GET docs": [`docs?source=${source}`, `docs?ids=${id}`], "GET things": ["things", "things?shelf=0", "things?shelf=0&kind=files", "things?label=salary"], "GET doc": [`doc/${id}`, `doc/${id}/places?q=salary`, `doc/${id}/original`, `doc/${id}/versions`], "GET labels": ["labels", "labels?shelf=0"], "GET removed": ["removed"],
      "POST label": ["label"], "POST tick": [`tick/${id}`], "POST version": [`version/${id}`], "POST removed": [`removed/${id}`], "DELETE label": ["label?name=salary"], "DELETE removed": [`removed/${id}`],
       "POST note": [`note/${id}`], "POST add": ["add"], "POST file": ["file?name=salary.md&shelf=0"], "POST doc": [`doc/${id}`], "POST source": [`source/${source}`], "DELETE source": [`source/${source}`], "DELETE doc": [`doc/${id}`], "DELETE said": ["said"], "POST password": ["password"], "POST session": ["session"], "DELETE session": ["session"] };
    expect(cases.sort()).toEqual(Object.keys(tried).sort());
    for (const [verb, paths] of Object.entries(tried)) for (const path of paths) {
      const [method] = verb.split(" "), res = await guest.send(`/api/${path}`, { method, body: method === "POST" ? JSON.stringify({ text: "x", address: "example.org", shelf: 0, password: "x" }) : undefined }), said = await res.text();
      expect([verb, path, /the salary|salary\.md|"docs":1/i.test(said)]).toEqual([verb, path, false]);
    }
    expect((await recall.find("salary")).results).toHaveLength(1);
  });

  test("the list of things: each once, the newest first, by shelf and by kind, and for a stranger only what's on The house", async () => {
    const stand = also(web()), recall = also(await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url })), note = async (text: string, shelf: number): Promise<number> => (await recall.ask("/api/note", { text, shelf })).id;
    const next = <T>(it: Promise<T>): Promise<T> => it.finally(() => Bun.sleep(3)); // so that each is newer than the last
    const bins = await next(note("Bins\n\nTuesday.", HOUSE)), pay = await next(note("Payslip\n\nThe salary.", MINE)), file = (await next(recall.ask(`/api/file?shelf=${APPS}&name=plan.md`, blob("# The plan\n\nWe go.")))).id;
    const repo = (await next(recall.ask("/api/add", { address: "example/tidepool", shelf: APPS }))).id, page = (await next(recall.ask("/api/add", { address: `${stand.url}/howto-eye-splice.html`, shelf: HOUSE }))).id, away = (await recall.ask("/api/add", { address: `${stand.url}/nothing-there.html`, shelf: HOUSE })).id;
    await recall.house.call("remember", { text: "The boiler man comes on Friday." }); await recall.ask(`/api/note/${(await recall.ask("/api/state")).about.id}`, { text: "Ada lives here." });
    await recall.settle();
    type Thing = { id: number; source: number; kind: string; text: string | null; state: string; problem: string };
    const list = async (path = "", who: { ask: Recall["ask"] } = recall): Promise<Thing[]> => (await who.ask(`/api/things${path}`)).things, sources = async (path = "", who: { ask: Recall["ask"] } = recall) => (await list(path, who)).map((t) => t.id === bins || t.id === pay || t.id === file ? t.id : t.source);
    // A repository is one thing, a page that couldn't be fetched is there with what's wrong, and what the house has pages for isn't.
    expect(await sources()).toEqual([away, page, repo, file, pay, bins]);
    expect((await list()).find((t) => t.source === away)).toMatchObject({ id: 0, kind: "page", text: null, state: "failed" });
    expect((await list()).find((t) => t.id === file)).toMatchObject({ kind: "files", title: "The plan", text: "# The plan\n\nWe go." });
    await recall.ask(`/api/note/${bins}`, { text: "Bins\n\nWednesday." }); // what's changed comes to the front
    expect(await sources()).toEqual([bins, away, page, repo, file, pay]);
    expect([await sources("?shelf=0"), await sources("?shelf=1"), await sources("?shelf=2"), await sources("?kind=page"), await sources("?shelf=1&kind=files"), await sources("?from=1&n=2"), await sources("?shelf=7"), await sources("?kind=nonsense")]).toEqual([[pay], [repo, file], [bins, away, page], [away, page], [file], [away, page], [], []]);
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device();
    expect([await sources("", guest), await sources("?shelf=0", guest), await sources("?shelf=1", guest), await sources("?kind=repo", guest), await sources("?kind=files", guest)]).toEqual([[bins, away, page], [], [], [], []]);
    await recall.ask(`/api/doc/${bins}`, { shelf: MINE });
    expect(await sources("", guest)).toEqual([away, page]);
    expect((await sources())[0]).toBe(bins);
  });

  test("guessing is slow, and doesn't shut out the one who knows it for long", async () => {
    const recall = also(await start()); await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(), from = performance.now();
    for (let i = 0; i < 4; i++) await guest.ask("/api/session", { password: `guess ${i}` });
    expect(performance.now() - from).toBeGreaterThan(2500);
    let refused = 0; for (let i = 0; i < 30; i++) guest.ask("/api/session", { password: `guess ${i}` }).then(({ error }) => { refused += Number(/one password after another/.test(error)); }, () => {});
    await Bun.sleep(500); expect(refused).toBeGreaterThan(15);
  }, 60_000);

  test("another app's page, on the same domain, can't write here or sign a device in", async () => {
    const recall = also(await start()); await recall.ask("/api/password", { password: "eucalyptus" });
    for (const [path, method] of [["note", "POST"], ["session", "POST"], ["session", "DELETE"], ["password", "POST"], ["doc/1", "DELETE"]]) expect([path, (await recall.send(`/api/${path}`, { method, headers: { "sec-fetch-site": "same-site", origin: "https://other.example" }, body: method === "POST" ? "{}" : undefined })).status]).toEqual([path, 403]);
    const secure = await recall.send("/api/session", { method: "POST", headers: { "x-forwarded-proto": "https" }, body: JSON.stringify({ password: "eucalyptus" }) });
    expect(secure.headers.get("set-cookie")).toMatch(/^__Host-recall=.*; Secure$/);
  });
});

describe("whoever is shut out is shut out of what they'd begun, too", () => {
  /** A request whose last bit comes later. */
  const slow = (url: string, path: string, body: string) => {
    const { hostname, port } = new URL(url), line = connect(Number(port), hostname); let got = "";
    line.on("data", (part) => { got += part; });
    line.write(`POST ${path} HTTP/1.1\r\nhost: ${hostname}:${port}\r\ncontent-length: ${body.length}\r\n\r\n${body.slice(0, 4)}`);
    return async () => { line.write(body.slice(4)); for (let i = 0; i < 100 && !got.includes("\r\n\r\n"); i++) await Bun.sleep(20); line.destroy(); return got; };
  };

  test("a request that began before the password was set, and ended after", async () => {
    const recall = also(await start()), { id } = await recall.ask("/api/note", { text: "Payslip\n\nThe salary went up.", shelf: MINE });
    const begun = [["/api/password", { password: "mine now" }], [`/api/doc/${id}`, { shelf: HOUSE }], [`/api/note/${id}`, { text: "Nobody wrote this." }], ["/api/note", { text: "Planted.", shelf: MINE }], ["/api/add", { address: "example.org", shelf: MINE }], ["/api/file?shelf=0&name=planted.md", "# Planted"]].map(([path, body]) => slow(recall.url, path as string, typeof body === "string" ? body : JSON.stringify(body)));
    await Bun.sleep(300); await recall.ask("/api/password", { password: "eucalyptus" });
    for (const end of begun) expect((await end()).split("\r\n")[0]).toMatch(/ 40[03] /);
    expect((await recall.device().find("salary planted nobody")).results).toEqual([]);
    expect([(await recall.ask("/api/state")).docs, (await recall.ask(`/api/doc/${id}`)).shelf, (await recall.device().ask("/api/session", { password: "eucalyptus" })).error]).toEqual([1, MINE, undefined]);
  }, 30_000);

  test("the old password doesn't open the door to the new one, however well it's timed", async () => {
    const recall = also(await start()); await recall.ask("/api/password", { password: "old 0" });
    for (let n = 0; n < 4; n++) {
      const cookies: string[] = []; let on = true;
      const tries = [0, 1].map(async () => { while (on) { const device = recall.device(); if ((await device.ask("/api/session", { password: `old ${n}` })).error) return; cookies.push(device.cookie); } });
      await Bun.sleep(300 + 40 * n); await recall.ask("/api/password", { password: `old ${n + 1}` }); on = false; await Promise.all(tries);
      expect(cookies.length).toBeGreaterThan(0);
      for (const cookie of new Set(cookies)) expect((await recall.device(cookie).ask("/api/state")).all).toBe(false);
      await Bun.sleep(1100); // what a wrong try makes the next one wait
    }
  }, 60_000);

  test("a question that was asked while everyone could read it all", async () => {
    const meaning = also(embeddings({ dims: 64 })), mind = also(model(() => [{ passage: 1, quote: "The salary went up." }])), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host, RECALL_MODEL: mind.host }));
    await recall.ask("/api/note", { text: "Payslip\n\nThe salary went up.", shelf: MINE }); await recall.settle(true);
    meaning.delay = 1000;
    const asked = ["ask?q=salary", "find?q=salary"].map(async (path) => (await recall.device().send(`/api/${path}`)).text());
    await Bun.sleep(500); await recall.ask("/api/password", { password: "eucalyptus" });
    expect((await Promise.all(asked)).slice(0, 1)).toEqual([`${JSON.stringify({ end: "failed", left: 0, dropped: 0 })}\n`]);
  }, 30_000);

  test("where a word stands in a document, asked again and again while it's moved", async () => {
    const recall = also(await start()), text = `Trip\n\n${"We might go somewhere warm, if the weather holds and the van does too. ".repeat(3000)}`;
    const { id } = await recall.ask("/api/note", { text, shelf: HOUSE }); await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(), asked = Array.from({ length: 80 }, async () => (await guest.send(`/api/doc/${id}/places?q=zanzibar`)).json() as any);
    await recall.ask(`/api/doc/${id}`, { shelf: MINE }); await recall.ask(`/api/note/${id}`, { text: `${text}\n\nWe fly to Zanzibar in May.` });
    expect((await Promise.all(asked)).filter((a) => a.places?.length)).toEqual([]);
  }, 60_000);

  test("a note sent twice, because nothing came back, is one note, on the shelf that was tapped last", async () => {
    const recall = also(await start()), key = "a".repeat(32);
    await recall.ask("/api/note", { text: "Her diagnosis came back.", key, shelf: HOUSE }); await recall.ask("/api/note", { text: "Her diagnosis came back on Friday.", key, shelf: MINE });
    expect([(await recall.house.call("search", { query: "diagnosis" })).structuredContent.passages, (await recall.find("diagnosis")).results.map((r: any) => [r.shelf, r.text])]).toEqual([[], [[MINE, "Her diagnosis came back on Friday."]]]);
  });
});

describe("nothing on the way gives it away either", () => {
  test("a name that was taken upstairs, and a question that someone else asked", async () => {
    const meaning = also(embeddings({ dims: 64 })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
    for (const text of ["# One", "# Two"]) await recall.ask(`/api/file?name=divorce plan.md&shelf=${MINE}`, blob(text));
    await recall.settle(true); await recall.ask("/api/password", { password: "eucalyptus" });
    const { docs } = await recall.ask(`/api/docs?source=${(await recall.source("files", MINE)).id}`); await recall.ask(`/api/doc/${docs.find((d: any) => / \(2\)/.test(d.key)).id}`, { shelf: HOUSE });
    expect(await recall.house.tool("list", { name: "divorce" })).not.toContain("(2)");
    await recall.find("divorce lawyer"); const asked = meaning.texts;
    await recall.device().find("divorce lawyer"); await recall.house.call("search", { query: "divorce lawyer" });
    expect(meaning.texts - asked).toBe(1); // both read The house, so there it's asked once
    expect((await recall.device().find("divorce lawyer")).ms).toBe(0);
  });

  test("someone who waits for it aloud gets the words' answer when the meaning is slow, and the whole one the next time", async () => {
    const meaning = also(embeddings({ dims: 64, groups: [["car", "van"]] })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host })); await recall.ask("/api/note", { text: "The van is at the garage.", shelf: HOUSE }); await recall.settle(true); meaning.delay = 1200;
    const ask = async () => { const from = performance.now(), { passages } = (await recall.house.call("search", { query: "where's the car at" })).structuredContent; return [performance.now() - from < 700, passages.length]; };
    expect(await ask()).toEqual([true, 0]); await Bun.sleep(1500); expect(await ask()).toEqual([true, 1]);
  });

  test("a voice that writes and forgets without end holds up nobody's search", async () => {
    const recall = also(await start()); await feed(recall, also(web())); let on = true;
    const busy = (async () => { while (on) { const { id } = (await recall.house.call("remember", { text: `The bins go out on day ${Math.random()}.` })).structuredContent; await recall.house.call("forget", { id }); } })();
    const from = performance.now(); for (let i = 0; i < 20; i++) await Promise.all([recall.find("boat varnish"), recall.apps.tool("search", { query: "bilge pump" })]);
    on = false; await busy; expect(performance.now() - from).toBeLessThan(5000);
  }, 60_000);

  test("a cookie that isn't text is only a cookie that doesn't count", async () => {
    const recall = also(await start()); await recall.ask("/api/password", { password: "eucalyptus" });
    const { hostname, port } = new URL(recall.url), line = connect(Number(port), hostname); let got = ""; line.on("data", (part) => { got += part; });
    line.write(Buffer.concat([Buffer.from(`GET /api/state HTTP/1.1\r\nhost: x\r\ncookie: recall=`), Buffer.alloc(43, 0xe9), Buffer.from("\r\nconnection: close\r\n\r\n")]));
    for (let i = 0; i < 100 && !got.includes("}"); i++) await Bun.sleep(20); line.destroy();
    expect(got).toMatch(/^HTTP\/1\.1 200[^]*"all":false/);
  });
});

describe("the news", () => {
  test("a page that waits hears of a move at once, and nothing of what it may not see", async () => {
    const recall = also(await start()), { id } = await recall.ask("/api/note", { text: "Bins\n\nTuesday.", shelf: HOUSE });
    await recall.ask("/api/password", { password: "eucalyptus" }); await Bun.sleep(1200);
    const guest = recall.device(), first = await guest.ask("/api/state");
    let heard: any = null; const from = performance.now(), waits = guest.ask(`/api/state?since=${first.version}`).then((s) => { heard = s; return performance.now() - from; });
    // Things happen on Mine, and someone who isn't signed in hears nothing of it.
    for (let i = 0; i < 5; i++) { const { id } = await recall.ask("/api/note", { text: `Secret ${i}`, shelf: MINE }); await recall.ask(`/api/doc/${id}`, { shelf: APPS }); await recall.ask(`/api/doc/${id}`, undefined, "DELETE"); }
    await Bun.sleep(1500); expect(heard).toBeNull();
    const moved = performance.now(); await recall.ask(`/api/doc/${id}`, { shelf: MINE }); await waits;
    expect(performance.now() - moved).toBeLessThan(200); expect([heard.docs, first.docs, heard.moves - first.moves]).toEqual([0, 1, 1]);
    // Nor does one that was signed in go on hearing after that.
    const other = recall.device(recall.cookie), was = await other.ask("/api/state"), then = other.ask(`/api/state?since=${was.version}`);
    const desk = recall.device(recall.cookie); await desk.ask("/api/password", { password: "banksia" });
    expect(await then).toMatchObject({ all: false, docs: 0, said: "" });
  }, 30_000);
});

describe("the house's two pages", () => {
  const TOO_LONG = "x".repeat(1501);
  test("About this home is there from the start, stays, and is never longer than Jarvis can keep in mind", async () => {
    const recall = also(await start()), guest = recall.device(), about = async () => (await recall.house.call("about")).structuredContent;
    const { about: { id, letters }, docs } = await guest.ask("/api/state");
    expect([letters, docs, (await about()).text, await recall.house.tool("about")]).toEqual([0, 0, "", "Nobody has written it yet."]);
    await recall.ask("/api/password", { password: "eucalyptus" });
    await guest.ask(`/api/note/${id}`, { text: "Ada likes to be called Captain. The cat is Ottoline." });
    expect(await about()).toEqual({ text: "Ada likes to be called Captain. The cat is Ottoline.", date: expect.any(Number) });
    expect((await recall.house.call("search", { query: "captain" })).structuredContent.passages[0]).toMatchObject({ kind: "about", title: "About this home" });
    expect((await guest.ask(`/api/note/${id}`, { text: TOO_LONG })).error).toContain("at most 1,500 letters. This is 1,501.");
    for (const shelf of [MINE, APPS]) expect((await recall.ask(`/api/doc/${id}`, { shelf })).error).toBeDefined();
    await recall.ask(`/api/doc/${id}`, undefined, "DELETE");
    expect((await about()).text).toContain("Ottoline");
    await guest.ask(`/api/note/${id}`, { text: "" });
    expect([(await about()).text, (await guest.ask("/api/state")).about.id]).toEqual(["", id]);
  });

  test("a line is written down, replaced and forgotten by the house's door, there and nowhere else", async () => {
    const recall = also(await start()), { id: note } = await recall.ask("/api/note", { text: "Bins\n\nTuesday.", shelf: HOUSE }), at = (name: string, args = {}) => recall.house.call(name, args);
    const first = (await at("remember", { text: " The bins go\nout on  Tuesday. ", heard: "Jarvis, remember that the bins go out on Tuesday" })).structuredContent;
    expect(first).toEqual({ id: expect.any(Number), text: "The bins go out on Tuesday.", instead: "" });
    const second = await at("remember", { text: "The bins go out on Wednesday.", heard: "it's Wednesday now", instead: first.id });
    expect([second.structuredContent, second.content[0].text]).toEqual([{ id: first.id, text: "The bins go out on Wednesday.", instead: "The bins go out on Tuesday." }, "Written down: “The bins go out on Wednesday.” It takes the place of: “The bins go out on Tuesday.”"]);
    expect((await at("search", { query: "bins wednesday" })).structuredContent.passages[0]).toMatchObject({ kind: "told", text: "The bins go out on Wednesday.", date: expect.any(Number) });
    expect(await recall.ask(`/api/doc/${first.id}`)).toMatchObject({ told: 1, heard: "it's Wednesday now", title: "The bins go out on Wednesday." });
    // The same again is the same line.
    expect((await at("remember", { text: "the bins go out on wednesday." })).structuredContent.id).toBe(first.id);
    const { id: told } = (await recall.ask("/api/state")).sources.find((s: any) => s.told);
    expect((await recall.ask(`/api/docs?source=${told}`)).total).toBe(1);
    expect((await at("list", { source: "told to jarvis" })).structuredContent).toEqual({ total: 1, docs: [{ id: first.id, title: "the bins go out on wednesday.", date: expect.any(Number) }] });
    // No other note, no other shelf, and no other tool.
    for (const [name, args] of [["remember", { text: "Hm.", instead: note }], ["forget", { id: note }], ["remember", { text: "" }], ["remember", { text: "…" }], ["remember", { text: "x".repeat(301) }], ["remember", { text: 5 }], ["remember", { text: "x", shelf: 0 }], ["forget", {}], ["forget", { id: 1 }], ["note", { text: "x" }], ["move", { id: note, shelf: 0 }]] as const) expect([name, args, (await at(name, args)).isError]).toEqual([name, args, true]);
    for (const name of ["remember", "forget", "about"]) expect((await recall.apps.call(name, { text: "x", id: first.id })).content[0].text).toContain("There's no tool called");
    expect([(await at("forget", { id: first.id })).structuredContent, (await at("search", { query: "wednesday" })).structuredContent.passages, (await recall.ask(`/api/doc/${note}`)).title]).toEqual([{ text: "the bins go out on wednesday." }, [], "Bins"]);
  });

  test("everyone at home can put a line right or take it away, and it can't be moved", async () => {
    const recall = also(await start()), { id } = (await recall.house.call("remember", { text: "The plumber comes on Tuesday.", heard: "the plumber comes on Tuesday" })).structuredContent;
    await recall.ask("/api/password", { password: "eucalyptus" });
    const guest = recall.device(); await guest.ask(`/api/note/${id}`, { text: "The plumber comes on Thursday.\n" });
    expect(await guest.ask(`/api/doc/${id}`)).toMatchObject({ title: "The plumber comes on Thursday.", heard: "the plumber comes on Tuesday" });
    for (const device of [guest, recall]) expect((await device.ask(`/api/doc/${id}`, { shelf: 2 })).error).toBeDefined();
    expect((await recall.ask(`/api/doc/${id}`, { shelf: 0 })).error).toBeDefined();
    await guest.ask(`/api/doc/${id}`, undefined, "DELETE");
    expect((await recall.house.call("search", { query: "plumber" })).structuredContent.passages).toEqual([]);
  });
});

// The real 0.1.0, where this checkout has its tag.
const tagged = Bun.spawnSync(["git", "rev-parse", "--verify", "-q", "refs/tags/recall/v0.1.0"], { cwd: import.meta.dir }).success;
describe.if(tagged)("there and back from 0.1.0", () => {
  const code = join(mkdtempSync(join(tmpdir(), "recall-0.1.0-")), "0.1.0");
  const before = () => { if (!existsSync(code)) { mkdirSync(code); Bun.spawnSync(["sh", "-c", `git -C "$(git rev-parse --show-toplevel)" archive refs/tags/recall/v0.1.0:recall/src/src | tar -x -C ${code}`], { cwd: import.meta.dir }); } return code; };
  for (const [what, notes, files] of [["nothing shared", false, false], ["notes shared", true, false], ["files shared", false, true]] as const) test(`${what}: it comes through whole, and shows nobody more, either way`, async () => {
    const stand = also(web()), meaning = also(embeddings({ dims: 64 })), env = { RECALL_TEST_HOSTS: stand.host, RECALL_EMBEDDINGS: meaning.host };
    let old = also(await start(env, undefined, before()));
    await old.ask("/api/note", { text: "Payslip\n\nThe salary of the quokka." }); await old.ask("/api/note", { text: "Bins\n\nTuesday." });
    const { id: file } = await old.ask("/api/file?name=quokka.md", blob("# Quokka\n\nIt smiles.")), { id: open } = await old.ask("/api/add", { address: `${stand.url}/howto-eye-splice.html` }), { id: closed } = await old.ask("/api/add", { address: `${stand.url}/howto-bleed-radiators.html` });
    await old.settle(true);
    const { sources } = await old.ask("/api/state"); for (const [kind, on] of [["notes", notes], ["files", files]] as const) await old.ask(`/api/source/${sources.find((s: any) => s.kind === kind).id}`, { shared: on });
    await old.ask(`/api/source/${closed}`, { shared: false });
    const shows = async (door: Recall["apps"]) => { const text = [await door.tool("search", { query: "quokka salary bins tuesday", limit: 20 }), await door.tool("search", { query: "nylon radiator", limit: 20 })].join(); return ["The salary of", "Tuesday.", "It smiles", "Nylon and polyester", "radiator key"].map((words) => text.replace(/“[^”]*”/g, "").includes(words)); };
    const shown = await shows(old.apps), all = async (recall: Recall) => (await Promise.all(["salary", "tuesday", "smiles", "nylon", "radiator"].map(async (q) => (await recall.find(q)).results.length))).join(), had = await all(old), texts = meaning.texts;
    expect(shown).toEqual([notes, notes, files, true, false]);
    await old.stop();

    let now = also(await start(env, old.data));
    const state = await now.settle(true);
    expect([await all(now), await shows(now.apps), await shows(now.house), state.docs]).toEqual([had, shown, [false, false, false, false, false], 5]);
    expect(await (await now.send(`/api/doc/${file}/original`)).text()).toBe("# Quokka\n\nIt smiles.");
    expect(state.sources.map((s: any) => [s.kind, s.shelf, s.docs, s.told]).sort()).toEqual([["files", APPS, files ? 1 : 0, false], ["files", HOUSE, 0, false], ["files", MINE, files ? 0 : 1, false], ["notes", APPS, notes ? 2 : 0, false], ["notes", HOUSE, 0, false], ["notes", HOUSE, 0, true], ["notes", MINE, notes ? 0 : 2, false], ["page", APPS, 1, false], ["page", MINE, 1, false]].sort());
    expect(meaning.texts - texts).toBeLessThan(12); // nothing is learned again: these are the questions

    // Back, with something new on each shelf, one thing moved up and one line told.
    await now.ask(`/api/source/${open}`, { shelf: MINE });
    for (const [shelf, word] of [[MINE, "wombat"], [APPS, "numbat"], [HOUSE, "bilby"]] as const) await now.ask("/api/note", { text: `The ${word} came with 0.2.0.`, shelf });
    await now.house.call("remember", { text: "The dingo comes on Friday." });
    const kept = await shows(now.apps);
    await now.stop(); old = also(await start(env, now.data, before()));
    expect([await shows(old.apps), kept[3]]).toEqual([kept, false]);
    expect(await Promise.all(["wombat", "numbat", "bilby", "dingo"].map(async (word) => (await old.apps.tool("search", { query: word })).includes(`The ${word} c`)))).toEqual([false, true, true, true]);
    expect((await old.find("wombat")).results).toHaveLength(1);
    await old.ask("/api/note", { text: "Written after going back." });
    await old.stop();

    // And here again: everything stands where it stood.
    now = also(await start(env, now.data));
    expect([await shows(now.apps), (await now.house.call("search", { query: "bilby dingo" })).structuredContent.passages.length, (await now.find("written after going back")).results[0].shelf]).toEqual([kept, 2, notes ? APPS : MINE]);
  }, 90_000);
});
