// A made-up home of five machines, as cluster-read shows it, with Jarvis in it and what answers its needs.

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const pod = (namespace: string, name: string, node: string, more: { labels?: Record<string, string>; ready?: boolean; waiting?: string; restarts?: number } = {}) => ({
  kind: "Pod", metadata: { namespace, name, labels: more.labels, creationTimestamp: ago(600) }, spec: { nodeName: node },
  status: { phase: "Running", startTime: ago(600), conditions: [{ type: "Ready", status: more.ready === false ? "False" : "True" }], containerStatuses: [{ restartCount: more.restarts ?? 0, state: more.waiting ? { waiting: { reason: more.waiting } } : { running: {} } }] },
});
const service = (namespace: string, name: string, picks: Record<string, string>, purpose?: string) => ({ kind: "Service", metadata: { namespace, name, annotations: purpose && { "kubernetes.io/description": purpose } }, spec: { selector: picks } });
// As core writes it for a need that the env answers.
const need = (namespace: string, name: string, from: string) => ({ kind: "NetworkPolicy", metadata: { namespace, name: `env-need-${name}`, annotations: { "hosting.jarvis.io/copied-from": from } } });
const card = (node: string, product: string, memory: string) => ({ kind: "ResourceSlice", spec: { nodeName: node, devices: [{ name: "gpu-0", attributes: { type: { string: "gpu" }, productName: { string: product } }, capacity: { memory: { value: memory } } }] } });
const node = (ip: string, cpu: number, memory: number, disk: number, ready = true) => ({ ip, ready, cores: 8, memBytes: 32e9, cpuUsageNanoCores: cpu * 8e7, memWorkingSetBytes: memory * 32e7, fsUsedBytes: disk * 1e10, fsCapacityBytes: 1e12 });
export const CLUSTER = {
  cluster: { items: [
    pod("app-notes", "notes-7c9f8d6b5-x2k4p", "node1", { labels: { app: "notes" } }), pod("app-model", "model-0", "node2", { labels: { app: "model" } }), pod("kube-system", "coredns-5d78c9869d-abcde", "node1", { labels: { "k8s-app": "coredns" } }), pod("platform-backups", "restic-29712345-q8z7w", "node3", { labels: { app: "backups" } }),
    card("node2", "RTX 4070", "12Gi"), card("node4", "RTX 3060", "12288Mi"), { kind: "ResourceClaim", metadata: { namespace: "app-model", name: "model-0-gpu" }, status: { allocation: { devices: { results: [{ pool: "node2", device: "gpu-0" }] } } } },
    { kind: "App", metadata: { name: "notes" } }, { kind: "App", metadata: { name: "model" } }, { kind: "App", metadata: { name: "out-loud" } }, { kind: "App", metadata: { name: "larynx" } }, { kind: "App", metadata: { name: "queue" } }, { kind: "App", metadata: { name: "almanac" } }, { kind: "App", metadata: { name: "arcade" } },
    service("app-notes", "notes", { app: "notes" }, "Plain text notes in the browser."), service("app-model", "model", { app: "model" }, "Runs a language model for other apps."),
    pod("app-out-loud", "out-loud-5c9f8d6b5-k2x4p", "node1", { labels: { app: "out-loud" } }), service("app-out-loud", "out-loud", { app: "out-loud" }, "Talk to Jarvis. It answers in a voice."), pod("app-larynx", "larynx-0", "node4", { labels: { app: "larynx" } }), service("app-larynx", "api", { app: "larynx" }), pod("app-queue", "queue-0", "node3", { labels: { app: "queue" } }), service("app-queue", "queue", { app: "queue" }),
    pod("app-almanac", "almanac-0", "node1", { labels: { app: "almanac" } }), service("app-almanac", "almanac", { app: "almanac" }, "Keeps what people at home write down."), pod("app-arcade", "arcade-0", "node5", { labels: { app: "arcade" } }), service("app-arcade", "arcade", { app: "arcade" }, "Describe a game, and play it a few minutes later."),
    pod("platform-cluster-read", "cluster-read-7c9f8d6b5-aaaaa", "node5", { labels: { app: "cluster-read" } }), service("platform-cluster-read", "cluster-read", { app: "cluster-read" }),
    need("app-out-loud", "model", "app-queue/queue:80/TCP"), need("app-out-loud", "voice", "app-larynx/api:8080/TCP"), need("app-out-loud", "knowledge", "app-almanac/almanac:8082/TCP"), need("app-out-loud", "cluster", "platform-cluster-read/cluster-read:8080/TCP"), need("app-queue", "model", "app-model/model:8080/TCP"),
    { kind: "Kustomization", metadata: { name: "app-larynx" }, spec: { path: "./larynx/deploy" }, status: { lastAppliedRevision: "refs/tags/larynx/v1.2.0@sha1:abcdef1", conditions: [{ type: "Ready", status: "True" }] } }, { kind: "Kustomization", metadata: { name: "features" }, spec: {}, status: { conditions: [{ type: "Ready", status: "True" }] } },
  ] as object[] },
  stats: { nodes: { node1: node("10.0.0.1", 12, 41, 22), node2: node("10.0.0.2", 18, 63, 35), node3: node("10.0.0.3", 61, 38, 48), node4: node("10.0.0.4", 4, 17, 12), node5: node("10.0.0.5", 7, 29, 19) }, pods: { "app-notes/notes-7c9f8d6b5-x2k4p": { cpuUsageNanoCores: 2e7, memWorkingSetBytes: 9e7 }, "app-model/model-0": { cpuUsageNanoCores: 11e8, memWorkingSetBytes: 9.4e9 }, "platform-backups/restic-29712345-q8z7w": { cpuUsageNanoCores: 39e8, memWorkingSetBytes: 8e8 } } },
};
