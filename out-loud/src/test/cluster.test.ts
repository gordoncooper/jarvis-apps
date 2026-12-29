import { expect, test } from "bun:test";
import { brief, describe as tell, fitsCluster, shape } from "../src/server/cluster.ts";
import { say } from "../src/server/say.ts";
import { CLUSTER } from "./standin.ts";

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

test("brief stays compact, listing installed apps without volatile numbers or machine status", () => {
  const rich = shape([
    ...cluster.items,
    { kind: "App", metadata: { name: "out-loud", namespace: "app-out-loud" }, spec: {} },
    { kind: "App", metadata: { name: "paperless", namespace: "app-paperless" }, spec: { network: { needs: ["model"] } } },
    { kind: "App", metadata: { name: "kestrel-workshop", namespace: "app-kestrel-workshop" }, spec: {} },
  ]);
  const text = brief(rich, stats);
  expect(text).toContain("out-loud (you)");
  expect(text).toContain("paperless");
  expect(text).toContain("kestrel-workshop");
  expect(text.length).toBeLessThan(400);
  expect(text).not.toMatch(/\d+%/);
});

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

test("fitsCluster keeps look_at_machines off unrelated stories and home chat while catching cluster and app questions", () => {
  const apps = ["arcade", "atlas", "bench", "kestrel-workshop", "kestrel-desk", "notes", "out-loud", "paperless", "recall", "town", "jellyfin"];
  for (const yes of ["How is the cluster looking?", "How are the machines doing?", "What is Atlas?", "How is Paperless doing?", "What is the workshop doing?", "How is the desk doing?", "What version are you running?", "Are backups working?", "Which node has room for another big model?", "What is Town?", "How is Recall doing?", "Is Jellyfin up?"]) {
    expect(fitsCluster(yes, apps)).toBe(true);
  }
  for (const no of ["Tell me a story.", "Tell me about the home.", "What do you know about our home?", "Tell me a story about a quiet little town.", "Check the notes for the blue bowl.", "Tell me a joke.", "Why do cats purr?", "Where did I put my passport?", "Is the washing machine done?"]) {
    expect(fitsCluster(no, apps)).toBe(false);
  }
  expect(fitsCluster("Tell me more.", apps, true)).toBe(true);
  expect(fitsCluster("Tell me more.", apps, false)).toBe(false);
  expect(fitsCluster("Tell me a story.", apps, true)).toBe(false);
});
