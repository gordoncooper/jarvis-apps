import { expect, test } from "bun:test";
import { createCluster, describe as tell, shape } from "../src/server/cluster.ts";
import type { Me, Need } from "../src/server/itself.ts";
import { say } from "../src/server/say.ts";
import { CLUSTER } from "./cluster.ts";

const { cluster, stats } = CLUSTER;
const ill = (name: string, waiting: string, restarts = 0) => ({
  kind: "Pod", metadata: { namespace: `app-${name}`, name: `${name}-0`, creationTimestamp: "2026-01-01T00:00:00Z" }, spec: { nodeName: "node4" },
  status: { phase: "Running", startTime: "2026-01-01T00:00:00Z", conditions: [{ type: "Ready", status: "False" }], containerStatuses: [{ restartCount: restarts, state: { waiting: { reason: waiting } } }] },
});

test("the whole home in a few lines", () => {
  const text = tell(shape(cluster.items), stats);
  expect(text).toContain("5 machines, all up."); expect(text).toContain("node3 processor 61%, memory 38%, disk 48% full");
  expect(text).toContain("node2 (RTX 4070, 12 GB) used by model"); expect(text).toContain("node4 (RTX 3060, 12 GB) free");
  expect(text).toContain("Nothing is failing."); expect(text).toContain("Most processor: backups 3.9 cores"); expect(text.length).toBeLessThan(900);
});
test("one machine, or one app, by whatever name it's heard", () => {
  const all = shape(cluster.items);
  expect(tell(all, stats, "Node 3")).toStartWith("node3: processor 61%"); expect(tell(all, stats, "node-two")).toStartWith("node2: "); expect(tell(all, stats, "toaster")).toContain("Nothing here is called toaster.");
  expect(tell(all, stats, "notes")).toStartWith("notes: running, on node1."); expect(tell(all, stats, "core dns")).toStartWith("coredns: running");
});
test("machines go by their first name, whatever their whole one is", () => {
  const long = (name: string) => `${name}.home.lan`, items = cluster.items.map((it: any) => it.spec?.nodeName ? { ...it, spec: { ...it.spec, nodeName: long(it.spec.nodeName) } } : it.kind === "ResourceClaim" ? { ...it, status: { allocation: { devices: { results: [{ pool: long("node2") }] } } } } : it);
  const all = { ...stats, nodes: Object.fromEntries(Object.entries(stats.nodes).map(([name, node]) => [long(name), node])) };
  expect(tell(shape(items), all)).toBe(tell(shape(cluster.items), stats)); expect(tell(shape(items), all, "node five")).toBe(tell(shape(cluster.items), stats, "node5")); expect(tell(shape(items), all, "node2.home.lan")).toContain("Graphics card: node2 (RTX 4070, 12 GB) used by model");
  const twins = tell(shape([]), { nodes: { "web.one.lan": stats.nodes.node1, "web.two.lan": stats.nodes.node2, "10.0.0.7": stats.nodes.node3 } }); expect(twins).toContain("web.one.lan"); expect(twins).toContain("10.0.0.7");
});
test("a word for all of it is no name", () => { for (const about of ["all", "machines", "the cluster", "GPUs", "Everything", "node"]) expect(tell(shape(cluster.items), stats, about)).toStartWith("5 machines, all up."); });
test("a close name is the shortest that fits, and never another app's trouble", () => {
  const text = tell(shape([...cluster.items, ill("homepage", "CrashLoopBackOff"), { ...ill("home-assistant", ""), status: { phase: "Running", conditions: [{ type: "Ready", status: "True" }] } }]), stats, "home assistant");
  expect(text).toStartWith("home-assistant: running");
});
test("what's wrong comes in words", () => {
  const down = { ...stats, nodes: { ...stats.nodes, node5: { ready: false, cores: 8, memBytes: 32e9 } } };
  const text = tell(shape([...cluster.items, ill("photos", "CrashLoopBackOff", 12), ill("mail", "ImagePullBackOff")]), down);
  expect(text).toContain("1 down: node5"); expect(text).toContain("photos keeps crashing, 12 restarts on node4"); expect(text).toContain("mail can't fetch its image"); expect(text).not.toContain("Nothing is failing");
});
test("an app with no pod isn't unknown, and isn't well either, unless that's how it's meant to be", () => {
  const app = (name: string) => ({ kind: "App", metadata: { name } }), work = (kind: string, name: string, replicas?: number) => ({ kind, metadata: { namespace: `app-${name}`, name }, spec: { replicas } });
  const older = shape([...cluster.items, app("ledger")]); expect(tell(older, stats, "ledger")).toBe("ledger: not running."); expect(tell(older, stats)).toContain("Not right: ledger isn't running.");
  const all = shape([...cluster.items, app("ledger"), work("Deployment", "ledger", 1), app("cinema"), work("Deployment", "cinema", 0), work("StatefulSet", "cinema", 0), app("sweeper"), work("CronJob", "sweeper")]);
  expect(["ledger", "cinema", "sweeper"].map((name) => tell(all, stats, name))).toEqual(["ledger: not running.", "cinema: turned off.", "sweeper: resting until its next run."]);
  expect(tell(all, stats)).toContain("Not right: ledger isn't running."); expect(tell(all, stats)).toContain("cinema (turned off)"); expect(tell(shape([...cluster.items, app("cinema"), work("Deployment", "cinema", 0)]), stats)).toContain("Nothing is failing.");
});
test("nothing a pod is configured with gets out", () => {
  const secretive = { ...ill("safe", "CrashLoopBackOff"), spec: { nodeName: "node1", containers: [{ env: [{ name: "PASSWORD", value: "hunter2" }] }] } };
  expect(JSON.stringify(shape([secretive]))).not.toContain("hunter2");
});
test("a big cluster is still a few lines", () => {
  const nodes = Object.fromEntries(Array.from({ length: 60 }, (_, n) => [`node${n}`, { ready: true, cores: 8, memBytes: 1, cpuUsageNanoCores: n * 1e8 }]));
  const text = tell(shape(Array.from({ length: 80 }, (_, n) => ill(`app${n}`, "CrashLoopBackOff"))), { nodes, pods: {} });
  expect(text.length).toBeLessThan(700); expect(text).toContain("and 76 more");
});
test("an empty snapshot isn't an error", () => { expect(tell(shape([]), {})).toContain("0 machines"); });
test("every line of it can be said", () => { expect(say(tell(shape(cluster.items), stats))).not.toMatch(/[%\d/]/); });

test("topic views and app details cover versions, backups, storage, problems, graphics and multi-copy folders", () => {
  const recent = new Date(Date.now() - 45 * 60_000).toISOString();
  const rich = shape([
    ...cluster.items,
    { kind: "App", metadata: { name: "paperless", namespace: "app-paperless" }, spec: { network: { needs: ["model"] } } },
    { kind: "Pod", metadata: { namespace: "app-paperless", name: "paperless-0", creationTimestamp: recent }, spec: { nodeName: "node1" }, status: { phase: "Running", startTime: recent, conditions: [{ type: "Ready", status: "True" }], containerStatuses: [{ ready: true, restartCount: 0 }] } },
    { kind: "Kustomization", metadata: { name: "app-paperless", namespace: "flux-system" }, spec: { path: "./paperless/deploy" }, status: { lastAppliedRevision: "refs/tags/paperless/v0.1.0@sha1:abcdef1", history: [{ firstReconciled: recent, metadata: { revision: "refs/tags/paperless/v0.1.0@sha1:abcdef1" } }] } },
    { kind: "PersistentVolumeClaim", metadata: { namespace: "app-paperless", name: "data" }, status: { phase: "Bound", capacity: { storage: "20Gi" } } },
    { kind: "ReplicationSource", metadata: { namespace: "app-paperless", name: "paperless-data" }, spec: { sourcePVC: "data" }, status: { lastSyncTime: recent, lastSyncDuration: "6.2s" } },
    { kind: "CronJob", metadata: { namespace: "platform-backups", name: "etcd-snapshots" }, status: { lastSuccessfulTime: recent } },
    { kind: "App", metadata: { name: "kestrel-workshop", namespace: "app-kestrel-workshop" }, spec: {} },
    { kind: "Pod", metadata: { namespace: "app-kestrel-workshop", name: "kestrel-0", creationTimestamp: recent }, spec: { nodeName: "node3" }, status: { phase: "Running", startTime: recent, conditions: [{ type: "Ready", status: "True" }], containerStatuses: [{ ready: true, restartCount: 0 }] } },
    { kind: "Kustomization", metadata: { name: "app-kestrel-workshop-wiring", namespace: "flux-system" }, spec: { postBuild: { substitute: { app_folder: "kestrel", app_ref: "refs/tags/kestrel/v0.2.4" } } } },
    { kind: "App", metadata: { name: "kestrel-desk", namespace: "app-kestrel-desk" }, spec: {} },
    { kind: "Pod", metadata: { namespace: "app-kestrel-desk", name: "kestrel-0", creationTimestamp: recent }, spec: { nodeName: "node2" }, status: { phase: "Running", startTime: recent, conditions: [{ type: "Ready", status: "True" }], containerStatuses: [{ ready: true, restartCount: 0 }] } },
    { kind: "Kustomization", metadata: { name: "app-kestrel-desk-wiring", namespace: "flux-system" }, spec: { postBuild: { substitute: { app_folder: "kestrel", app_ref: "refs/tags/kestrel/v0.2.4" } } } },
  ]);
  expect(tell(rich, stats, "backups")).toContain("etcd-snapshots");
  expect(tell(rich, stats, "backups")).toContain("paperless volume data: last ran");
  expect(tell(rich, stats, "storage")).toContain("paperless data");
  expect(tell(rich, stats, "updates")).toContain("paperless: v0.1.0");
  expect(tell(rich, stats, "problems")).toContain("Everything is healthy");
  expect(tell(rich, stats, "apps")).toContain("paperless v0.1.0");
  expect(tell(rich, stats, "graphics")).toContain("RTX 4070");
  expect(tell(rich, stats, "memory")).toContain("Most memory:");
  expect(tell(rich, stats, "paperless")).toContain("Version v0.1.0");
  expect(tell(rich, stats, "paperless")).toContain("last backed up");
  expect(tell(rich, stats, "workshop")).toStartWith("kestrel-workshop: running, on node3.");
  expect(tell(rich, stats, "workshop")).toContain("Purpose: workshop, a copy of kestrel.");
  const both = tell(rich, stats, "kestrel");
  expect(both).toContain("kestrel-desk: running, on node2.");
  expect(both).toContain("kestrel-workshop: running, on node3.");
});

// ---- itself

const me = (more: Partial<Me> = {}): Me => ({ namespace: "app-out-loud", out: () => [], model: () => "small-9b", ...more }), itself = (items: object[], about = "yourself", who = me()) => tell(shape(items), stats, about, who);
// The same home, with one pod of it in another state.
const but = (name: string, more: { waiting?: string; last?: string; gone?: boolean }) => cluster.items.flatMap((it: any) => (it.kind !== "Pod" || !it.metadata.name.startsWith(name) ? [it] : more.gone ? [] : [{ ...it, metadata: { ...it.metadata, creationTimestamp: "2026-01-01T00:00:00Z" }, status: { phase: "Running", startTime: "2026-01-01T00:00:00Z", conditions: [{ type: "Ready", status: "False" }], containerStatuses: [{ restartCount: 7, state: { waiting: { reason: more.waiting } }, lastState: more.last ? { terminated: { reason: more.last, exitCode: 137 } } : {} }] } }]));

test("it knows who answers each of its needs, where, at which version, and what that leans on", () => {
  const text = itself(cluster.items); expect(text).toStartWith("out-loud (that's you): running, on node1.\nPurpose: Talk to Jarvis.");
  expect(text).toContain("You think with queue, running on node3; that in turn leans, for its model, on model, running on node2 with its RTX 4070, 12 GB. The model it has for you is small-9b.");
  expect(text).toContain("You hear and speak with larynx v1.2.0, running on node4."); expect(text).toContain("You keep what's written down in almanac, running on node1."); expect(text).toContain("You see the machines through cluster-read, running on node5.");
  // By whatever it's asked for, unless an app has that name.
  for (const about of ["you", "Jarvis", "your voice", "out-loud", "Out loud"]) expect([about, itself(cluster.items, about)]).toEqual([about, text]); expect(itself(cluster.items, "model")).toStartWith("model: running, on node2.");
});
test("and what's wrong there, however far down", () => {
  expect(itself(but("larynx", { waiting: "CrashLoopBackOff", last: "OOMKilled" }))).toContain("You hear and speak with larynx v1.2.0, which is not well: keeps crashing (last exit: out of memory) on node4."); expect(itself(but("model", { gone: true }))).toContain("on model, which is not well: not running.");
  expect(itself(cluster.items, "yourself", me({ out: () => ["voice"] }))).toContain("running on node4. It isn't answering you right now.");
});
test("a second copy knows itself, and one that nobody told where it is says nothing of itself", () => {
  const copy = cluster.items.filter((it: any) => it.metadata?.namespace === "app-out-loud" || it.metadata?.name === "out-loud").map((it: any) => JSON.parse(JSON.stringify(it).replaceAll("app-out-loud", "app-out-loud-kitchen").replace('"name":"out-loud"', '"name":"out-loud-kitchen"').replace("app-larynx/api", "app-notes/notes")));
  const text = itself([...cluster.items, ...copy], "yourself", me({ namespace: "app-out-loud-kitchen" })); expect(text).toStartWith("out-loud-kitchen (that's you): running, on node1."); expect(text).toContain("You hear and speak with notes, running on node1.");
  expect(tell(shape(cluster.items), stats, "out-loud")).not.toContain("you");
});
test("of another app it says whether it has a line to it", () => {
  expect(itself(cluster.items, "larynx")).toContain("It's what you hear and speak with."); expect(itself(cluster.items, "notes")).toContain("You have no line to it"); expect(tell(shape(cluster.items.map((it: any) => (it.kind === "App" && it.metadata.name === "queue" ? { ...it, spec: { network: { needs: ["model"] } } } : it))), stats, "queue")).toContain("Uses: model for its model.");
});
test("an app is for what it says it's for, a copy too, and one that says nothing is known by its name", () => {
  const text = tell(shape(cluster.items), stats, "apps"); expect(text).toContain("notes (running on node1): Plain text notes in the browser."); expect(text).toContain("larynx v1.2.0 (running on node4)."); expect(itself(cluster.items, "apps")).toContain("out-loud (that's you) (running on node1): Talk to Jarvis. It answers in a voice.");
});
test("\"Why is your voice out?\" has an answer that needs no model", async () => {
  const why = async (items: object[], question: string, out: Need[] = []) => { const server = Bun.serve({ port: 0, fetch: () => Response.json({ items }) }); try { return await createCluster(`http://127.0.0.1:${server.port}`, me({ out: () => out })).why!(question, AbortSignal.timeout(1000)); } finally { void server.stop(true); } }, ill = but("larynx", { waiting: "CrashLoopBackOff", last: "OOMKilled" });
  for (const [items, question, out, says] of [
    [ill, "Why is your voice out?", ["voice"], "I hear and speak with larynx, on node4, and it keeps crashing. The last time it stopped, it was this: out of memory."], [ill, "Why can’t you hear me?", ["voice"], "I hear and speak with larynx, on node4, and it keeps crashing."],
    [but("model", { waiting: "ImagePullBackOff" }), "Why can't you think?", ["model"], "I think with queue, on node3. That runs, but it leans on model, on node2, and it can't fetch its image."], [but("queue", { gone: true }), "What's wrong with you?", [], "I think with queue, and it isn't running."],
    [cluster.items, "Are you okay?", [], "I think with queue, on node3. It looks well from here, and still it doesn't answer me."], [cluster.items, "Why is your voice out?", [], "I hear and speak with larynx, on node4, and as far as I can see that's fine."], [cluster.items.filter((it: any) => it.metadata?.name !== "env-need-knowledge"), "Why don't you remember that?", [], "I've been given nothing to keep what's written down in."],
    [cluster.items, "Why is the sky blue?", ["model"], ""], [cluster.items, "What time is it?", ["model"], ""],
  ] as [object[], string, Need[], string][]) expect([question, await why(items, question, out)]).toEqual([question, says && expect.stringContaining(says)]);
  const outside = cluster.items.map((it: any) => (it.metadata?.name === "env-need-voice" ? { ...it, metadata: { ...it.metadata, annotations: {} } } : it)); expect(await why(outside, "Why is your voice out?", ["voice"])).toBe("What I hear and speak with is a server outside this cluster, so I can't see what's wrong with it.");
});
