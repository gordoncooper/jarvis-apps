import { afterEach, expect, test } from "bun:test";
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { isPrivate } from "../src/net.ts";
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
  Object.assign(meaning, { salt: "another", dims: 96 });
  await restart();
  expect(meaning.texts).toBeGreaterThan(30);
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

test("the same file twice is one, two files of one name are two, and an original comes back as it was", async () => {
  const recall = also(await start());
  const first = await file(recall, "manual.txt", "The quokka manual."), same = await file(recall, "manual.txt", "The quokka manual."), other = await file(recall, "manual.txt", "The wallaby manual.");
  expect([same.id === first.id, same.had, other.title]).toEqual([true, true, "manual (2).txt"]);
  await recall.settle();
  const res = await fetch(`${recall.url}/api/doc/${other.id}/original`);
  expect([await res.text(), res.headers.get("content-disposition"), res.headers.get("content-security-policy")]).toEqual(["The wallaby manual.", "attachment; filename*=UTF-8''manual%20(2).txt", "sandbox; default-src 'none'"]);
  await recall.ask(`/api/doc/${other.id}`, undefined, "DELETE");
  for (let i = 0; i < 40 && readdirSync(join(recall.data, "files")).length > 1; i++) await Bun.sleep(50);
  expect(readdirSync(join(recall.data, "files"))).toHaveLength(1);
}, 30_000);

test("full means full: it says so and goes on finding", async () => {
  const recall = also(await start({ RECALL_MAX_PIECES: "50" }));
  await recall.ask("/api/note", { text: "The quokka came first." });
  const { id } = await file(recall, "big.txt", Array.from({ length: 4000 }, (_, i) => `Sentence number ${i} is about nothing at all.`).join("\n"));
  await recall.settle();
  expect((await recall.ask(`/api/doc/${id}`)).problem).toContain("Recall is full");
  expect((await recall.find("quokka")).results).toHaveLength(1);
}, 30_000);

test("a damaged library goes back to the newest copy and says so", async () => {
  const recall = also(await start({ RECALL_COPY_MS: "300" }));
  await recall.ask("/api/note", { text: "The quokka was copied in time." });
  const copies = join(recall.data, "copies");
  for (let i = 0; i < 100 && readdirSync(copies).filter((f) => f.endsWith(".db")).length < 3; i++) { await recall.ask("/api/note", { text: `Note ${i}.` }); await Bun.sleep(100); }
  await Bun.sleep(1500);
  expect(readdirSync(copies).filter((f) => f.endsWith(".db")).length).toBeLessThanOrEqual(3);
  await recall.stop();
  for (const end of ["-wal", "-shm"]) rmSync(join(recall.data, `recall.db${end}`), { force: true });
  const db = Bun.file(join(recall.data, "recall.db")), bytes = await db.bytes();
  crypto.getRandomValues(bytes.subarray(8192, 8192 + 40_000));
  await Bun.write(db, bytes);
  const back = also(await start({}, recall.data));
  expect((await back.ask("/api/state")).said).toContain("this is the copy made");
  expect((await back.find("quokka")).results).toHaveLength(1);
  expect(existsSync(join(recall.data, "recall.db.damaged"))).toBe(true);
  await back.ask("/api/said", undefined, "DELETE");
  expect((await back.ask("/api/state")).said).toBe("");
}, 60_000);

test("another site can't write here", async () => {
  const recall = also(await start());
  const post = (site: string) => fetch(`${recall.url}/api/note`, { method: "POST", headers: { "sec-fetch-site": site }, body: JSON.stringify({ text: "hello there" }) }).then((r) => r.status);
  expect([await post("cross-site"), await post("same-site"), await post("same-origin")]).toEqual([403, 403, 200]);
});
