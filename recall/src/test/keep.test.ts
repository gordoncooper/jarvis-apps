import { afterEach, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { firstOf, isPrivate } from "../src/net.ts";
import { whatIs } from "../src/keeper.ts";
import { embeddings } from "./stand-ins.ts";
import { LIBRARY, start, web, type Recall } from "./stage.ts";

const running: { stop(): unknown }[] = [];
afterEach(async () => { for (const each of running.splice(0)) await each.stop(); });
const also = <T extends { stop(): unknown }>(each: T): T => { running.push(each); return each; };
const file = (recall: Recall, name: string, text: string | Uint8Array) => recall.ask(`/api/file?name=${encodeURIComponent(name)}`, new Blob([text as BlobPart]));

test("what someone pastes: a repository, a folder of one, or a page", () => {
  const is = (text: string) => { const { kind, key } = whatIs(text); return `${kind} ${key}`; };
  expect(is("example/tidepool")).toBe("repo example/tidepool");
  expect(is(" https://github.com/example/tidepool.git ")).toBe("repo example/tidepool");
  expect(is("github.com/example/tidepool/tree/main/docs/adr")).toBe("repo example/tidepool@main:docs/adr");
  expect(is("https://github.com/example/tidepool/blob/main/docs/a b.md")).toBe("page https://raw.githubusercontent.com/example/tidepool/main/docs/a%20b.md");
  expect(is("example.org/a?b=1#c")).toBe("page https://example.org/a?b=1");
  expect(is("https://user:secret@example.org/")).toBe("page https://example.org/");
  for (const no of ["", "3.14", "hello there", "file:///etc/passwd", "javascript:alert(1)", "ftp://example.org"]) expect(() => whatIs(no)).toThrow();
});

test("addresses nobody outside could reach", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "::ffff:a9fe:a9fe"]) expect([ip, isPrivate(ip)]).toEqual([ip, true]);
  for (const ip of ["93.184.215.14", "172.32.0.1", "100.128.0.1", "2606:2800:21f:cb07:6820:80da:af6b:8b2c"]) expect([ip, isPrivate(ip)]).toEqual([ip, false]);
});

test("of a site's addresses the first to answer is it, and a slow one isn't given up for a silent one", async () => {
  const asked: number[] = [], way = (n: number, ms: number, fails = false) => (signal: AbortSignal) => { asked.push(n); return new Promise<string>((done, fail) => { const t = setTimeout(() => (fails ? fail(new Error(`no ${n}`)) : done(`answer ${n}`)), ms); signal.addEventListener("abort", () => { clearTimeout(t); fail(new Error(`stopped ${n}`)); }); }); };
  const never = 1e6;
  expect(await firstOf([way(1, 120), way(2, never), way(3, never)], 40)).toBe("answer 1");
  expect(await firstOf([way(1, never), way(2, 10)], 40)).toBe("answer 2");
  expect(await firstOf([way(1, 5, true), way(2, 5)], never)).toBe("answer 2");
  expect(await firstOf([way(1, 5, true), way(2, 5, true)], 40).catch((e) => e.message)).toBe("no 2");
  asked.length = 0;
  expect([await firstOf([way(1, 5), way(2, 5)], 40), asked]).toEqual(["answer 1", [1]]);
});

test("a repository that didn't change costs one small request; one that did costs only its changes", async () => {
  const copy = mkdtempSync(join(tmpdir(), "recall-repo-"));
  cpSync(join(LIBRARY, "repo"), copy, { recursive: true });
  const stand = also(web({ repo: copy })), meaning = also(embeddings({ dims: 64 }));
  const recall = also(await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, RECALL_EMBEDDINGS: meaning.host }));
  const { id } = await recall.ask("/api/add", { address: "example/tidepool" });
  const before = (await recall.settle(true)).pieces;
  const again = async () => { stand.asked.length = 0; meaning.texts = 0; await recall.ask(`/api/source/${id}`, { refresh: true }); return recall.settle(true); };

  await again();
  expect([stand.asked.length, meaning.texts]).toEqual([1, 0]);

  stand.commit = "b".repeat(40);
  writeFileSync(join(copy, "docs/new-page.md"), "# Quokkas\n\nThey smile.\n");
  rmSync(join(copy, "scripts/rotate_tokens.sh"));
  const { pieces } = await again();
  expect(meaning.texts).toBe(1);
  expect(pieces).toBeLessThan(before + 1);
  expect((await recall.find("quokkas smile")).results[0].url).toBe(`https://github.com/example/tidepool/blob/${"b".repeat(40)}/docs/new-page.md?plain=1#L1`);
  expect((await recall.ask(`/api/docs?source=${id}&name=rotate_tokens`)).total).toBe(0);
  rmSync(copy, { recursive: true });
}, 60_000);

test("each source is due again within a day and a half, and they don't all come at once", async () => {
  const stand = also(web()), pages = Array.from({ length: 6 }, (_, i) => `howto-bleed-radiators.html?${i}`);
  const recall = also(await start({ RECALL_TEST_HOSTS: stand.host }));
  for (const page of pages) await recall.ask("/api/add", { address: `${stand.url}/${page}` });
  await recall.settle();
  const db = new Database(join(recall.data, "recall.db"), { readonly: true });
  const due = (db.query("SELECT next FROM sources WHERE kind = 'page'").all() as { next: number }[]).map((s) => s.next);
  db.close();
  expect(due.map((at) => at - Date.now()).filter((ms) => ms > 11.9 * 3600_000 && ms < 36.1 * 3600_000)).toHaveLength(pages.length);
  // Each has its own minute of the day, by its number, so two may share one now and then, but not all of them.
  expect(new Set(due.map((at) => Math.floor(at / 60_000))).size).toBeGreaterThan(1);
}, 30_000);

test("a changed note learns only what changed in it", async () => {
  const meaning = also(embeddings({ dims: 64 })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
  const text = Array.from({ length: 8 }, (_, i) => `# Part ${i}\n\nThe quokka said ${i} things. ${"It went on for long. ".repeat(20)}`);
  const { id } = await recall.ask("/api/note", { text: text.join("\n\n") });
  await recall.settle(true);
  meaning.texts = 0;
  text[5] = text[5]!.replace("quokka", "wallaby");
  await recall.ask(`/api/note/${id}`, { text: text.join("\n\n") });
  await recall.settle(true);
  expect(meaning.texts).toBe(1);
  expect((await recall.find("wallaby")).results[0].doc).toBe(id);
}, 30_000);

test("no address leads to a private network, not even by way of another", async () => {
  const inside = also(Object.assign(Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("The secret quokka of the house.") }), {}));
  const outside = also(Object.assign(Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => Response.redirect(`http://127.0.0.1:${inside.port}/`, 302) }), {}));
  const recall = also(await start({ RECALL_TEST_HOSTS: `127.0.0.1:${outside.port}` }));
  for (const address of [`http://127.0.0.1:${inside.port}/`, `http://127.0.0.1:${outside.port}/`, "http://localhost/", "http://[::1]/", "http://169.254.169.254/latest"]) {
    const { id } = await recall.ask("/api/add", { address });
    const s = (await recall.settle()).sources.find((x: any) => x.id === id);
    expect([address, s.state, s.problem]).toEqual([address, "failed", "That's an address on a private network. Recall can only read public ones."]);
  }
  expect((await recall.find("quokka")).results).toEqual([]);
}, 30_000);

test("a page that can't be reached again stays as it was, and says so", async () => {
  const pages = mkdtempSync(join(tmpdir(), "recall-pages-"));
  writeFileSync(join(pages, "a.html"), "<title>Quokkas</title><p>They smile a great deal, and nobody knows why they do.");
  const stand = also(web({ pages }));
  const recall = also(await start({ RECALL_TEST_HOSTS: stand.host }));
  const { id } = await recall.ask("/api/add", { address: `${stand.url}/a.html` });
  await recall.settle();
  rmSync(join(pages, "a.html"));
  await recall.ask(`/api/source/${id}`, { refresh: true });
  const source = (await recall.settle()).sources.find((s: any) => s.id === id);
  expect([source.state, source.problem, source.title]).toEqual(["ready", "There's nothing at that address (404).", "Quokkas"]);
  expect((await recall.find("quokkas")).results).toHaveLength(1);
}, 30_000);

test("another model behind the same name is noticed, and everything is learned again", async () => {
  const meaning = also(embeddings({ dims: 64 }));
  let recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
  for (let i = 0; i < 30; i++) await recall.ask("/api/note", { text: `Note ${i}\n\nThe quokka said ${i} things.` });
  await recall.settle(true);
  const restart = async () => { await recall.stop(); meaning.texts = 0; recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }, recall.data)); await Bun.sleep(400); return recall.settle(true); };
  await restart();
  expect(meaning.texts).toBe(1);
  // One that gives as many numbers, and one that gives more.
  for (const other of [{ salt: "another" }, { salt: "a third", dims: 96 }]) {
    Object.assign(meaning, other);
    await restart();
    expect(meaning.texts).toBeGreaterThan(30);
  }
  expect((await recall.find("quokka")).meaning).toBe(true);
}, 60_000);

test("a text too long for the model is cut until it fits, and nothing waits behind it", async () => {
  const meaning = also(embeddings({ dims: 64 }));
  meaning.most = 400;
  const recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
  await recall.ask("/api/note", { text: `Long\n\n${"The quokka smiles at length. ".repeat(100)}` });
  await recall.ask("/api/note", { text: "Short\n\nThe wallaby doesn't." });
  expect((await recall.settle(true, 20_000)).unlearned).toBe(0);
}, 30_000);

test("stopped in the middle, it carries on where it was and ends up the same", async () => {
  const stand = also(web()), meaning = also(embeddings({ dims: 64, delay: 3 }));
  const env = { RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url, RECALL_EMBEDDINGS: meaning.host };
  const fill = async (recall: Recall) => {
    await recall.ask("/api/add", { address: "example/tidepool" });
    await file(recall, "long.txt", Array.from({ length: 60_000 }, (_, i) => `Line ${i} of the long one says quokka${i}.`).join("\n"));
  };
  const whole = also(await start(env));
  await fill(whole);
  const want = await whole.settle();
  let recall = also(await start(env));
  await fill(recall);
  for (const signal of ["SIGKILL", "SIGTERM", "SIGTERM", "SIGKILL", "SIGTERM"] as const) { await Bun.sleep(150 + Math.random() * 500); await recall.stop(signal); recall = also(await start(env, recall.data)); }
  const got = await recall.settle();
  expect([got.pieces, got.docs, got.sources.map((s: any) => s.problem).join("")]).toEqual([want.pieces, want.docs, ""]);
  for (const n of [0, 31_000, 59_999]) expect((await recall.find(`quokka${n}`)).results[0].title).toBe("long.txt");
  expect((await recall.ask(`/api/doc/${(await recall.find("quokka59999")).results[0].doc}`)).note).toBe("");
}, 120_000);

test("asked to stop while it reads and copies, it has nothing to say, and nor has the copy when Recall is gone", async () => {
  const SAYS = join(mkdtempSync(join(tmpdir(), "recall-says-")), "stderr"), long = Array.from({ length: 60_000 }, (_, i) => `# Part ${i}\n\nThe quokka said ${i} things about the weather.\n`).join("\n");
  for (const [i, signal] of (["SIGTERM", "SIGTERM", "SIGKILL", "SIGTERM", "SIGTERM", "SIGKILL"] as const).entries()) {
    const recall = also(await start({ SAYS, RECALL_COPY_MS: "200" }));
    await file(recall, "long.md", long); await Bun.sleep(600 + i * 120);
    const began = Date.now(); await recall.stop(signal); rmSync(recall.data, { recursive: true, force: true });
    expect(Date.now() - began).toBeLessThan(2500);
    await Bun.sleep(600);
    expect(readFileSync(SAYS, "utf8")).toBe("");
  }
}, 60_000);

test("the same file twice is one, two files of one name are two, and an original comes back as it was", async () => {
  const recall = also(await start());
  const first = await file(recall, "manual.txt", "The quokka manual."), same = await file(recall, "manual.txt", "The quokka manual."), other = await file(recall, "manual.txt", "The wallaby manual.");
  expect([same.id === first.id, same.had, other.title]).toEqual([true, true, "manual (2).txt"]);
  await recall.settle();
  const res = await fetch(`${recall.url}/api/doc/${other.id}/original`);
  expect([await res.text(), res.headers.get("content-disposition"), res.headers.get("content-security-policy")]).toEqual(["The wallaby manual.", "attachment; filename*=UTF-8''manual%20(2).txt", "sandbox; default-src 'none'"]);
  await recall.ask(`/api/doc/${other.id}`, undefined, "DELETE"); await recall.ask(`/api/removed/${other.id}`, undefined, "DELETE");
  for (let i = 0; i < 40 && readdirSync(join(recall.data, "files")).length > 1; i++) await Bun.sleep(50);
  expect(readdirSync(join(recall.data, "files"))).toHaveLength(1);
}, 30_000);

test("full means full: it says so and goes on finding", async () => {
  const recall = also(await start({ RECALL_MAX_PIECES: "50" }));
  await recall.ask("/api/note", { text: "The quokka came first." });
  const { id } = await file(recall, "big.txt", Array.from({ length: 4000 }, (_, i) => `Sentence number ${i} is about nothing at all.`).join("\n"));
  await recall.settle();
  const { problem, note } = await recall.ask(`/api/doc/${id}`);
  expect(`${problem}${note}`).toContain("Recall is full");
  expect((await recall.find("quokka")).results).toHaveLength(1);
  expect((await recall.ask("/api/note", { text: Array.from({ length: 60 }, (_, i) => `# Part ${i}\n\nOf something long. ${"It goes on. ".repeat(20)}`).join("\n\n") })).error).toContain("Recall is full");
}, 30_000);

test("a damaged library goes back to the newest copy and says so", async () => {
  const recall = also(await start({ RECALL_COPY_MS: "300" }));
  const { id } = await recall.ask("/api/note", { text: "The quokka was copied in time.", shelf: 2 });
  await recall.ask("/api/password", { password: "eucalyptus" });
  const copies = join(recall.data, "copies");
  for (let i = 0; i < 100 && readdirSync(copies).filter((f) => f.endsWith(".db")).length < 3; i++) { await recall.ask("/api/note", { text: `Note ${i}.` }); await Bun.sleep(100); }
  await Bun.sleep(1500);
  expect(readdirSync(copies).filter((f) => f.endsWith(".db")).length).toBeLessThanOrEqual(3);
  expect(await recall.house.tool("search", { query: "quokka" })).toContain("copied in time");
  // Moved to Mine after the copy: that must not come undone.
  await recall.ask(`/api/doc/${id}`, { shelf: 0 });
  await recall.stop();
  writeFileSync(join(copies, "part"), "half a copy");
  for (const end of ["-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  const db = Bun.file(join(recall.data, "recall.db")), bytes = await db.bytes();
  crypto.getRandomValues(bytes.subarray(8192, 8192 + 40_000));
  await Bun.write(db, bytes);
  const back = also(await start({}, recall.data)), guest = back.device(), owner = back.device(recall.cookie);
  const { said, shut, locked, all } = await owner.ask("/api/state");
  expect([said.includes("this is the copy made"), said.includes("Until you open them again"), shut, locked, all, readdirSync(copies).includes("part")]).toEqual([true, true, true, true, true, false]);
  expect((await owner.find("quokka")).results[0]).toMatchObject({ doc: id, shelf: 2 });
  expect(readdirSync(recall.data).filter((f) => /^recall\.db\.damaged-[\dT-]+$/.test(f))).toHaveLength(1);
  // Till someone signed in has looked it over, nobody else reads or writes anything.
  const closed = async () => [(await guest.find("quokka")).results.length, (await guest.ask("/api/state")).docs, (await guest.ask("/api/note", { text: "Hello?", shelf: 2 })).error?.includes("look it over first"), (await guest.ask("/api/said", undefined, "DELETE")).error, ...(await Promise.all([back.house, back.apps].map((door) => door.tool("search", { query: "quokka" })))).map((text) => /closed to other apps/.test(text)), (await back.house.tool("remember", { text: "The numbat sleeps." })).includes("closed")];
  expect(await closed()).toEqual([0, 0, true, "Sign in first.", true, true, true]);
  await owner.ask(`/api/doc/${id}`, { shelf: 0 });
  await owner.ask("/api/said", undefined, "DELETE");
  expect(await owner.ask("/api/state")).toMatchObject({ said: "", shut: false });
  expect([await back.house.tool("search", { query: "quokka" }), (await guest.find("quokka")).results.length]).toEqual(["Nothing here fits. Nowhere in here: “quokka”.", 0]);
}, 60_000);

test("a database that's empty where it wasn't, or gone, goes back to a copy too", async () => {
  let recall = also(await start({ RECALL_COPY_MS: "200" }));
  await recall.ask("/api/note", { text: "The quokka was copied in time." });
  await Bun.sleep(2200);
  await recall.stop();
  for (const end of ["-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  await Bun.write(join(recall.data, "recall.db"), "");
  recall = also(await start({}, recall.data));
  expect((await recall.find("quokka")).results).toHaveLength(1);
  await recall.stop();
  for (const end of ["", "-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  recall = also(await start({}, recall.data));
  expect((await recall.find("quokka")).results).toHaveLength(1);
  expect((await recall.ask("/api/state")).said).toStartWith("The library was gone, so this is the copy made");
}, 30_000);

test("what's removed for good is out of every copy too, and a copy from a wrong clock stands in nobody's way", async () => {
  const recall = also(await start({ RECALL_COPY_MS: "200" })), folder = join(recall.data, "copies");
  const holding = () => readdirSync(folder).filter((f) => f.endsWith(".db") && readFileSync(join(folder, f)).includes("quokka")).length;
  const { id } = await recall.ask("/api/note", { text: "The quokka is nobody's business." });
  const until = async (done: () => boolean) => { for (let i = 0; i < 150 && !done(); i++) await Bun.sleep(100); return done(); };
  expect(await until(() => holding() === 3)).toBe(true);
  writeFileSync(join(folder, "recall-2099-01-01T00-00-00.db"), "quokka");
  await recall.ask(`/api/doc/${id}`, undefined, "DELETE"); await recall.ask(`/api/removed/${id}`, undefined, "DELETE");
  expect(await until(() => holding() === 0)).toBe(true);
  expect(readdirSync(folder).filter((f) => f.endsWith(".db"))).toHaveLength(3);
}, 40_000);

test("a source removed while it's being read leaves nothing behind", async () => {
  const stand = also(web());
  const recall = also(await start({ RECALL_TEST_HOSTS: stand.host, RECALL_TEST_GITHUB: stand.url }));
  for (const wait of [0, 30, 80, 150]) {
    const { id } = await recall.ask("/api/add", { address: "example/tidepool" });
    await Bun.sleep(wait);
    await recall.ask(`/api/source/${id}`, undefined, "DELETE");
    for (let i = 0; i < 60 && (await recall.ask("/api/add", { address: "example/tidepool-x" })).error; i++) await Bun.sleep(50);
    for (let i = 0; i < 100; i++) { const { error } = await recall.ask("/api/add", { address: "example/tidepool" }); if (!error) break; await Bun.sleep(50); }
    const again = (await recall.settle()).sources.find((s: any) => s.key === "example/tidepool");
    expect((await recall.find("MAX_WAITING_BATCHES")).results).toHaveLength(1);
    await recall.ask(`/api/source/${again.id}`, undefined, "DELETE");
    for (let i = 0; i < 100 && (await recall.ask("/api/state")).pieces; i++) await Bun.sleep(50);
    expect((await recall.ask("/api/state")).pieces).toBe(0);
  }
}, 60_000);

test("a site that's away for long is still looked at when it's back", async () => {
  const pages = mkdtempSync(join(tmpdir(), "recall-pages-"));
  const stand = also(web({ pages }));
  const recall = also(await start({ RECALL_TEST_HOSTS: stand.host }));
  const { id } = await recall.ask("/api/add", { address: `${stand.url}/a.html` });
  const look = async () => { const s = await recall.settle(); return s.sources.find((x: any) => x.id === id); };
  await look();
  await recall.stop();
  const db = new Database(join(recall.data, "recall.db"));
  let last = recall;
  for (let i = 0; i < 7; i++) {
    db.run("UPDATE sources SET next = 1 WHERE kind = 'page'");
    if (i === 6) writeFileSync(join(pages, "a.html"), "<title>Quokkas</title><p>They smile a great deal, and nobody knows why.");
    last = also(await start({ RECALL_TEST_HOSTS: stand.host }, recall.data));
    await Bun.sleep(150);
    const s = (await last.settle()).sources.find((x: any) => x.id === id);
    expect([i, s.state]).toEqual([i, i === 6 ? "ready" : "failed"]);
    await last.stop();
  }
  db.close();
}, 60_000);

test("a download that broke off is fetched whole the next time, though it's the same", async () => {
  const stand = also(web());
  let short = true;
  const github = also(Object.assign(Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path.endsWith("HEAD.tar.gz")) return Response.redirect(`http://127.0.0.1:${github.port}/tar/${stand.commit}`, 302);
    const body = await (await fetch(`${stand.url}/tar/${stand.commit}`)).bytes();
    return new Response(short ? body.slice(0, body.length * 0.7) : body);
  } }), {}));
  const recall = also(await start({ RECALL_TEST_HOSTS: `127.0.0.1:${github.port}`, RECALL_TEST_GITHUB: `http://127.0.0.1:${github.port}` }));
  const { id } = await recall.ask("/api/add", { address: "example/tidepool" });
  const first = (await recall.settle()).sources.find((s: any) => s.id === id);
  expect([first.note.includes("damaged"), first.docs < 55]).toEqual([true, true]);
  short = false;
  await recall.ask(`/api/source/${id}`, { refresh: true });
  const then = (await recall.settle()).sources.find((s: any) => s.id === id);
  expect([then.note, then.docs]).toEqual(["", 55]);
}, 30_000);

test("an embeddings server that says 429 for a while costs nothing for good", async () => {
  let up = true;
  const real = also(embeddings({ dims: 64 }));
  const gate = also(Object.assign(Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: async (req) => (up ? fetch(`http://${real.host}/v1/embeddings`, { method: "POST", body: await req.text() }) : new Response("slow down", { status: 429 })) }), {}));
  const recall = also(await start({ RECALL_EMBEDDINGS: `127.0.0.1:${gate.port}` }));
  await recall.ask("/api/note", { text: "First." });
  await recall.settle(true);
  up = false;
  for (let i = 0; i < 20; i++) await recall.ask("/api/note", { text: `Note ${i}` });
  await Bun.sleep(1500);
  expect((await recall.ask("/api/state")).unlearned).toBe(20);
  up = true;
  expect((await recall.settle(true, 20_000)).unlearned).toBe(0);
  const db = new Database(join(recall.data, "recall.db"), { readwrite: true });
  expect(db.query("SELECT count(*) AS n FROM vectors").get()).toEqual({ n: 21 });
  db.close();
}, 40_000);

test("one that fails longer texts for a while isn't given up on", async () => {
  const meaning = also(embeddings({ dims: 64 })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
  await recall.ask("/api/note", { text: "First." });
  await recall.settle(true);
  meaning.most = 80;
  for (let i = 0; i < 5; i++) await recall.ask("/api/note", { text: `Note ${i}\n\n${"The quokka smiles at length. ".repeat(12)}` });
  await Bun.sleep(1500);
  expect((await recall.ask("/api/state")).unlearned).toBe(5);
  meaning.most = 0;
  expect((await recall.settle(true, 25_000)).unlearned).toBe(0);
  const db = new Database(join(recall.data, "recall.db"), { readonly: true });
  expect(db.query("SELECT count(*) AS n FROM vectors").get()).toEqual({ n: 6 });
  db.close();
}, 40_000);

test("a text the embeddings server won't take is counted where it's from, until it's changed or the model is", async () => {
  const meaning = also(embeddings({ dims: 64 })), recall = also(await start({ RECALL_EMBEDDINGS: meaning.host }));
  meaning.never = "numbat";
  const { id } = await recall.ask("/api/note", { text: "The numbat eats termites." });
  await recall.ask("/api/note", { text: "The quokka smiles." });
  await file(recall, "numbat.txt", "Another numbat.");
  const refused = async () => { const s = await recall.settle(true, 20_000); return [s.unlearned, ...["notes", "files"].map((kind) => s.sources.find((x: any) => x.kind === kind).refused)]; };
  expect(await refused()).toEqual([0, 1, 1]);
  expect((await recall.find("termites")).results).toHaveLength(1);
  await recall.ask(`/api/note/${id}`, { text: "The bilby eats termites." });
  expect(await refused()).toEqual([0, 0, 1]);
  Object.assign(meaning, { never: "", salt: "another" });
  await recall.stop();
  const again = also(await start({ RECALL_EMBEDDINGS: meaning.host }, recall.data));
  for (let i = 0; i < 100 && (await again.ask("/api/state")).sources.some((s: any) => s.refused); i++) await Bun.sleep(100);
  const s = await again.settle(true, 20_000);
  expect([s.unlearned, s.sources.filter((x: any) => x.refused)]).toEqual([0, []]);
}, 60_000);

test("a page that gives a sign-in form in place of its text keeps the text, until it's back", async () => {
  const pages = mkdtempSync(join(tmpdir(), "recall-pages-")), write = (body: string, title = "Guide") => writeFileSync(join(pages, "a.html"), `<title>${title}</title><main>${body}</main>`);
  const guide = `<p>${"The stopcock is behind the washing machine. ".repeat(30)}</p>`;
  write(guide);
  const stand = also(web({ pages })), recall = also(await start({ RECALL_TEST_HOSTS: stand.host }));
  const { id } = await recall.ask("/api/add", { address: `${stand.url}/a.html` });
  await recall.settle();
  const again = async () => { await recall.ask(`/api/source/${id}`, { refresh: true }); const s = (await recall.settle()).sources.find((x: any) => x.id === id); const [found] = (await recall.find("stopcock")).results; return [s.state, s.title, s.note.replace(/Since \d{4}-\d\d-\d\d the/, "Since … the"), Boolean(found)]; };
  write("<p>Sign in to go on.</p>", "Sign in");
  const kept = ["ready", "Guide", "Since … the page gives something much shorter, so the text from before is kept. To have the new one, remove the page and add it again.", true];
  expect(await again()).toEqual(kept);
  expect(await again()).toEqual(kept);
  write(guide + "<p>And the fuse box is upstairs.</p>");
  expect(await again()).toEqual(["ready", "Guide", "", true]);
  expect((await recall.find("fuse box")).results).toHaveLength(1);
}, 30_000);

test("a branch with a slash in it, and a file deleted while there's no room for the rest", async () => {
  const copy = mkdtempSync(join(tmpdir(), "recall-repo-"));
  cpSync(join(LIBRARY, "repo"), copy, { recursive: true });
  const stand = also(web({ repo: copy })), asked: string[] = [];
  const github = also(Object.assign(Bun.serve({ port: 0, hostname: "127.0.0.1", async fetch(req): Promise<Response> {
    const { pathname } = new URL(req.url);
    asked.push(pathname);
    if (pathname === "/example/tidepool/archive/fix/123.tar.gz") return Response.redirect(`http://127.0.0.1:${github.port}/tar/${stand.commit}`, 302);
    return pathname.startsWith("/tar/") ? new Response(await (await fetch(`${stand.url}${pathname}`)).bytes()) : new Response("no", { status: 404 });
  } }), {}));
  const env = { RECALL_TEST_HOSTS: `127.0.0.1:${github.port}`, RECALL_TEST_GITHUB: `http://127.0.0.1:${github.port}` };
  let recall = also(await start(env));
  const { id } = await recall.ask("/api/add", { address: "https://github.com/example/tidepool/tree/fix/123/docs" });
  const of = async () => (await recall.settle()).sources.find((s: any) => s.id === id);
  const { state, key, docs, pieces } = await of();
  expect([state, key, docs > 5]).toEqual(["ready", "example/tidepool@fix/123:docs", true]);
  // The next time it asks for the right one at once.
  asked.length = 0;
  await recall.ask(`/api/source/${id}`, { refresh: true });
  await of();
  expect(asked[0]).toBe("/example/tidepool/archive/fix/123.tar.gz");
  // Full, it can't take in the new file, and still lets go of the deleted one.
  await recall.stop();
  const gone = readdirSync(join(copy, "docs")).find((f) => f.endsWith(".md"))!;
  rmSync(join(copy, "docs", gone));
  writeFileSync(join(copy, "docs/aaa-new.md"), "# New\n\n" + Array.from({ length: 60 }, (_, i) => `## Part ${i}\n\nThe numbat of part ${i}. ${"More of it. ".repeat(20)}`).join("\n\n"));
  stand.commit = "c".repeat(40);
  recall = also(await start({ ...env, RECALL_MAX_PIECES: String(pieces + 5) }, recall.data));
  await recall.ask(`/api/source/${id}`, { refresh: true });
  expect((await of()).problem).toContain("Recall is full");
  const { docs: all } = await recall.ask(`/api/docs?source=${id}`);
  expect(all.some((d: any) => d.key === `docs/${gone}`)).toBe(false);
  rmSync(copy, { recursive: true });
}, 40_000);

test("a note sent twice is one, and two people's changes to one are never lost in silence", async () => {
  const recall = also(await start()), key = "ab".repeat(16);
  const first = await recall.ask("/api/note", { text: "The gate code is 4471.", key }), second = await recall.ask("/api/note", { text: "The gate code is 4471.", key });
  expect(second.id).toBe(first.id);
  const { changed: was } = await recall.ask(`/api/doc/${first.id}`);
  await Bun.sleep(5);
  expect((await recall.ask(`/api/note/${first.id}`, { text: "The gate code is 9920.", was })).id).toBe(first.id);
  expect(await recall.ask(`/api/note/${first.id}`, { text: "The gate code is 1111.", was })).toEqual({ error: "This note was changed somewhere else since you opened it.", conflict: true });
  expect((await recall.ask(`/api/doc/${first.id}`)).text[0].text).toBe("The gate code is 9920.");
  // The same words, sent once more because the answer got lost, clash with nothing.
  expect((await recall.ask(`/api/note/${first.id}`, { text: "The gate code is 9920.", was })).id).toBe(first.id);
});

test("another site can't write here", async () => {
  const recall = also(await start());
  const post = (site: string) => fetch(`${recall.url}/api/note`, { method: "POST", headers: { "sec-fetch-site": site }, body: JSON.stringify({ text: "hello there" }) }).then((r) => r.status);
  expect([await post("cross-site"), await post("same-site"), await post("same-origin")]).toEqual([403, 403, 200]);
  const from = (origin: string) => fetch(`${recall.url}/api/note`, { method: "POST", headers: { origin }, body: JSON.stringify({ text: "hello there" }) }).then((r) => r.status);
  expect([await from("http://evil.example"), await from(recall.url)]).toEqual([403, 200]);
});

function emptyDb(path: string): void {
  const db = new Database(path, { create: true, readwrite: true });
  db.run("PRAGMA page_size = 4096");
  db.run("VACUUM");
  db.close();
}

test("a copy with no tables is skipped for the newest whole one", async () => {
  let recall = also(await start({ RECALL_COPY_MS: "200" }));
  await recall.ask("/api/note", { text: "The quokka was copied in time." });
  const folder = join(recall.data, "copies");
  for (let i = 0; i < 100 && !readdirSync(folder).some((f) => f.endsWith(".db") && readFileSync(join(folder, f)).includes("quokka")); i++) await Bun.sleep(100);
  expect(readdirSync(folder).some((f) => f.endsWith(".db") && readFileSync(join(folder, f)).includes("quokka"))).toBe(true);
  await recall.stop();
  const newer = `recall-${new Date(Date.now() + 10_000).toISOString().slice(0, 19).replaceAll(":", "-")}.db`;
  emptyDb(join(folder, newer));
  for (const end of ["", "-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  recall = also(await start({}, recall.data));
  expect((await recall.find("quokka")).results).toHaveLength(1);
  expect((await recall.ask("/api/state")).said).toStartWith("The library was gone, so this is the copy made");
}, 30_000);

test("a library with no tables goes back to a whole copy and says so", async () => {
  let recall = also(await start({ RECALL_COPY_MS: "200" }));
  await recall.ask("/api/note", { text: "The quokka was copied in time." });
  const folder = join(recall.data, "copies");
  for (let i = 0; i < 100 && !readdirSync(folder).some((f) => f.endsWith(".db") && readFileSync(join(folder, f)).includes("quokka")); i++) await Bun.sleep(100);
  expect(readdirSync(folder).some((f) => f.endsWith(".db") && readFileSync(join(folder, f)).includes("quokka"))).toBe(true);
  await recall.stop();
  for (const end of ["", "-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  emptyDb(join(recall.data, "recall.db"));
  recall = also(await start({}, recall.data));
  expect((await recall.find("quokka")).results).toHaveLength(1);
  expect((await recall.ask("/api/state")).said).toContain("this is the copy made");
}, 30_000);

test("a first start cut short leaves no notice when there are no copies", async () => {
  const data = mkdtempSync(join(tmpdir(), "recall-short-"));
  emptyDb(join(data, "recall.db"));
  const recall = also(await start({}, data));
  expect(await recall.ask("/api/state")).toMatchObject({ said: "", shut: false });
  await recall.ask("/api/note", { text: "The quokka starts fresh." });
  expect((await recall.find("quokka")).results).toHaveLength(1);
  await recall.stop();
  rmSync(data, { recursive: true, force: true });
}, 30_000);

test("an hourly copy never keeps a database with no tables or pushes out good ones", async () => {
  const recall = also(await start({ RECALL_COPY_MS: "200" })), folder = join(recall.data, "copies");
  const snap = () => readdirSync(folder).filter((f) => f.endsWith(".db")).sort().map((f) => [f, readFileSync(join(folder, f)).length]);
  await recall.ask("/api/note", { text: "The quokka stays backed up." });
  for (let i = 0; i < 100 && snap().length < 3; i++) { await recall.ask("/api/note", { text: `Note ${i}.` }); await Bun.sleep(100); }
  await recall.stop();
  await Bun.sleep(1100);
  const before = snap();
  expect(before).toHaveLength(3);
  for (const end of ["", "-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  const runCopy = () => Bun.spawnSync([process.execPath, "--smol", "--no-install", join(import.meta.dir, "../src/copy.ts")], { env: { ...process.env, RECALL_DATA: recall.data } });
  writeFileSync(join(recall.data, "recall.db"), "");
  expect(runCopy().exitCode).not.toBe(0);
  expect(snap()).toEqual(before);
  rmSync(join(recall.data, "recall.db"), { force: true });
  emptyDb(join(recall.data, "recall.db"));
  expect(runCopy().exitCode).not.toBe(0);
  expect(snap()).toEqual(before);
  expect(readdirSync(folder).includes("part")).toBe(false);
}, 30_000);
