// The `cluster` need, core's cluster-read: what lives on this cluster and how it's doing — machines, graphics cards,
// apps, versions, storage, backups, traffic, updates, and problems — in plain lines the model can reason and answer from.
// It reads names, states, versions, events, storage, backups and use, never what a pod is configured with.

type Any = any; // Kubernetes objects, as they come

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
const COUNT = "zero one two three four five six seven eight nine".split(" ");
const percent = (part?: number, whole?: number) => (part === undefined || !whole ? null : Math.round((part / whole) * 100));
const several = (names: string[], most = 6) => (names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : names.join(", "));

// One-line purpose for known Jarvis apps (from each app's catalog.yaml), so Jarvis knows what lives on its own cluster.
const APP_ROLES: Record<string, string> = {
  arcade: "describe a game, play it a few minutes later, and beat each other's scores",
  atlas: "see the whole cluster in 3D, with every machine, app and network flow",
  bench: "compare language models on your own graphics cards and tasks",
  "game-night": "a game master for the room, with the story on the TV and players on their phones",
  goggles: "point a phone at the machines on your shelf to see each one's pods as a lava lamp",
  "gpu-demo": "demonstrates handing a graphics card to an app",
  "hello-web": "a plain page that checks what an app is allowed to reach",
  hermes: "an assistant that remembers, uses tools, and gets on with jobs",
  "lan-demo": "answers on the LAN to show an app can reach it",
  library: "find, open, and add apps on this cluster",
  "llama-cpp": "runs a language model on a graphics card for other apps to use",
  localai: "runs speech, pictures, and embeddings on local hardware for other apps",
  "model-check": "asks the language model a quick check question",
  notes: "plain text notes in the browser, kept on the cluster and backed up",
  ntfy: "sends notifications from cluster apps to your phone",
  "out-loud": "you, the voice assistant of this home",
  paperless: "scans bills, manuals, and warranties so you can search or ask about them",
  recall: "finds anything you've written or saved, across private, app, and household shelves",
  switchboard: "keeps chats quick by making background jobs wait their turn for the language model",
  town: "a small 3D town whose people live on without you, with a morning paper",
};

function roleOf(name: string, folder: string): string {
  const base = folder || Object.keys(APP_ROLES).find((key) => name.startsWith(`${key}-`)) || name;
  const tag = APP_ROLES[name] ?? APP_ROLES[base] ?? "";
  if (base && name.startsWith(`${base}-`)) {
    const copy = name.slice(base.length + 1);
    return tag ? `${copy}, a copy of ${base}: ${tag}` : `${copy}, a copy of ${base}`;
  }
  return tag;
}

function ago(ts: number, now: number): string {
  if (!ts || !Number.isFinite(ts)) return "";
  const diff = Math.max(0, now - ts);
  if (diff < 2 * MINUTE) return "just now";
  if (diff < HOUR) return `${Math.round(diff / MINUTE)} minutes ago`;
  if (diff < 36 * HOUR) {
    const hrs = Math.round(diff / HOUR);
    return hrs === 1 ? "1 hour ago" : `${hrs} hours ago`;
  }
  const days = Math.round(diff / DAY);
  return days === 1 ? "1 day ago" : `${days} days ago`;
}

function fmtBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`;
  return `${Math.round(bytes / 1e6)} MB`;
}

function parseQty(value: unknown): number {
  const m = /^([0-9.]+)([A-Za-z]*)$/.exec(String(value ?? "").trim());
  if (!m) return 0;
  const units: Record<string, number> = { "": 1, k: 1e3, M: 1e6, G: 1e9, T: 1e12, Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40 };
  return m[2] in units ? Number(m[1]) * units[m[2]] : 0;
}

function versionOf(rev: string): string {
  const tag = /refs\/tags\/(?:[^/]+\/)?(v?\d+\.\d+[^@\s]*)/.exec(rev)?.[1];
  if (tag) return tag;
  return /@sha1:([0-9a-f]{7})/.exec(rev)?.[1] ?? rev.slice(0, 24);
}

interface NodeMeta { id: string; roles: string[]; kubelet: string; os: string; startedAt: number; issues: string[] }
interface Pod {
  key: string; name: string; namespace: string; app: string; node: string;
  well: boolean; wrong: string; restarts: number; startedAt: number;
  lastReason: string; readyText: string;
}
interface Gpu { node: string; what: string; vramGb: number; by: string }
interface AppMeta {
  name: string; folder: string; role: string; version: string; prevVersion: string;
  updatedAt: number; needs: string[]; fluxIssue: string; routeIssue: string; suspended: boolean;
}
interface Storage { app: string; namespace: string; name: string; bytes: number; bound: boolean }
interface Backup { app: string; name: string; kind: "volume" | "cron"; lastSync: number; duration: string; issue: string; paused: boolean }
interface FluxIssue { name: string; kind: string; app: string; message: string }
interface Warning { app: string; namespace: string; object: string; reason: string; message: string; at: number; count: number }

export interface Shape {
  pods: Pod[]; gpus: Gpu[]; apps: string[]; stuck: string[]; idle: Map<string, string>; at: number;
  nodesMeta: Map<string, NodeMeta>; appsMeta: Map<string, AppMeta>;
  storage: Storage[]; backups: Backup[]; fluxIssues: FluxIssue[]; warnings: Warning[]; certIssues: string[];
}

// "app-notes" is the app notes; a pod's own name loses the part Kubernetes made up.
const appOf = (namespace: string, labels: Record<string, string> = {}, name = "") =>
  namespace.startsWith("app-") ? namespace.slice(4) : labels["app.kubernetes.io/name"] ?? labels.app ?? labels["k8s-app"] ?? name.replace(/-[a-z0-9]{6,10}-[a-z0-9]{5}$|-[a-z0-9]{5}$|-\d+$/, "");

export function shape(items: Any[]): Shape {
  const now = Date.now();
  const pods: Pod[] = [], gpus: Gpu[] = [], apps: string[] = [], stuck: string[] = [];
  const users: Record<string, string[]> = {}, wanted = new Map<string, number>(), byTheClock = new Set<string>();
  const nodesMeta = new Map<string, NodeMeta>();
  const appsMeta = new Map<string, AppMeta>();
  const storage: Storage[] = [], backups: Backup[] = [], fluxIssues: FluxIssue[] = [], warnings: Warning[] = [], certIssues: string[] = [];

  const ensureApp = (name: string): AppMeta => {
    let m = appsMeta.get(name);
    if (!m) {
      m = { name, folder: name, role: roleOf(name, name), version: "", prevVersion: "", updatedAt: 0, needs: [], fluxIssue: "", routeIssue: "", suspended: false };
      appsMeta.set(name, m);
    }
    return m;
  };

  for (const it of items) {
    const meta = it.metadata ?? {}, spec = it.spec ?? {}, status = it.status ?? {};
    const ns: string = meta.namespace ?? "", name: string = meta.name ?? "";

    if (it.kind === "Node") {
      const labels: Record<string, string> = meta.labels ?? {};
      const roles = Object.keys(labels)
        .filter((k) => k.startsWith("node-role.kubernetes.io/"))
        .map((k) => k.slice("node-role.kubernetes.io/".length));
      const issues: string[] = [];
      for (const c of status.conditions ?? []) {
        if (c.type === "Ready" && c.status !== "True") issues.push(`not ready (${c.reason ?? "unknown"})`);
        else if (c.type !== "Ready" && c.status === "True") issues.push(String(c.type).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase());
      }
      nodesMeta.set(name, {
        id: name, roles, kubelet: status.nodeInfo?.kubeletVersion ?? "", os: status.nodeInfo?.osImage ?? "",
        startedAt: Date.parse(meta.creationTimestamp ?? 0) || 0, issues,
      });
    } else if (it.kind === "Pod") {
      // What has finished, well or not, has been tried again if it mattered.
      if (status.phase === "Succeeded" || status.phase === "Failed") {
        byTheClock.add(appOf(ns));
        continue;
      }
      const containers: Any[] = status.containerStatuses ?? [];
      const initStatuses: Any[] = status.initContainerStatuses ?? [];
      const waiting = [...initStatuses, ...containers].map((c) => c.state?.waiting?.reason).find((r) => r && r !== "PodInitializing");
      const lastTerm = containers.map((c) => c.lastState?.terminated).find((t) => t && (t.reason === "OOMKilled" || (t.exitCode && t.exitCode !== 0)));
      const lastReason = lastTerm ? (lastTerm.reason === "OOMKilled" ? "out of memory" : `${lastTerm.reason ?? "error"} (exit ${lastTerm.exitCode})`) : "";
      const ready = status.conditions?.some((c: Any) => c.type === "Ready" && c.status === "True") ?? false;
      const startedAt = Date.parse(status.startTime ?? meta.creationTimestamp ?? 0) || 0;
      const fresh = now - startedAt < 3 * MINUTE;
      const readyCount = containers.filter((c) => c.ready).length;
      pods.push({
        key: `${ns}/${name}`, name, namespace: ns, app: appOf(ns, meta.labels, name), node: spec.nodeName ?? "",
        well: ready, restarts: Math.max(0, ...containers.map((c) => c.restartCount ?? 0)),
        startedAt, lastReason, readyText: containers.length ? `${readyCount} of ${containers.length}` : "",
        wrong: ready ? "" : fresh && !/BackOff|Err/.test(waiting ?? "") ? "starting" : status.phase === "Pending" && !spec.nodeName ? "waiting for a place to run" : waiting === "CrashLoopBackOff" ? "keeps crashing" : /ImagePull/.test(waiting ?? "") ? "can't fetch its image" : waiting ? String(waiting).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() : "not ready",
      });
    } else if (it.kind === "ResourceSlice") {
      for (const device of spec.devices ?? []) {
        const facts = device.attributes ?? {};
        if (facts.type?.string !== "gpu" && !facts.productName) continue;
        const size = String(device.capacity?.memory?.value ?? "").match(/^(\d+)(Mi|Gi)$/);
        const vramGb = size ? Math.round(Number(size[1]) / (size[2] === "Mi" ? 1024 : 1)) : 0;
        gpus.push({ node: spec.nodeName, what: `${facts.productName?.string ?? "a card"}${vramGb ? `, ${vramGb} GB` : ""}`, vramGb, by: "" });
      }
    } else if (it.kind === "ResourceClaim") {
      for (const given of status.allocation?.devices?.results ?? []) (users[given.pool] ??= []).push(appOf(ns, meta.labels, name));
    } else if (it.kind === "App") {
      apps.push(name);
      const m = ensureApp(name);
      if (Array.isArray(spec.network?.needs)) m.needs = spec.network.needs.map(String);
    } else if (it.kind === "CronJob") {
      const app = appOf(ns);
      byTheClock.add(app);
      if (/backup|snapshot|etcd/i.test(name) || ns === "platform-backups") {
        const lastOk = Date.parse(status.lastSuccessfulTime ?? status.lastScheduleTime ?? 0) || 0;
        backups.push({
          app: ns === "platform-backups" ? name : app, name, kind: "cron",
          lastSync: lastOk, duration: "", paused: Boolean(spec.suspend),
          issue: spec.suspend ? "paused" : !lastOk ? "never ran yet" : "",
        });
      }
    } else if (it.kind === "Deployment" || it.kind === "StatefulSet") {
      wanted.set(appOf(ns), (wanted.get(appOf(ns)) ?? 0) + (spec.replicas ?? 1));
    } else if (it.kind === "PersistentVolumeClaim") {
      const bytes = parseQty(status.capacity?.storage ?? spec.resources?.requests?.storage);
      storage.push({ app: appOf(ns), namespace: ns, name, bytes, bound: status.phase === "Bound" });
    } else if (it.kind === "ReplicationSource") {
      const app = appOf(ns);
      const lastSync = Date.parse(status.lastSyncTime ?? 0) || 0;
      const conds: Any[] = status.conditions ?? [];
      const badCond = conds.find((c) => c.type === "Synchronizing" && c.status === "False" && /fail|error/i.test(`${c.reason ?? ""} ${c.message ?? ""}`))
        ?? conds.find((c) => c.status === "False" && c.type !== "Synchronizing" && c.message);
      backups.push({
        app, name: spec.sourcePVC ?? name, kind: "volume",
        lastSync, duration: String(status.lastSyncDuration ?? "").replace(/\.\d+s$/, "s"),
        paused: Boolean(spec.paused),
        issue: spec.paused ? "paused" : badCond ? String(badCond.message).slice(0, 120) : !lastSync ? "never backed up yet" : "",
      });
    } else if (it.kind === "HTTPRoute") {
      const app = appOf(ns);
      const bad = (status.parents ?? []).flatMap((p: Any) => p.conditions ?? []).find((c: Any) => (c.type === "ResolvedRefs" || c.type === "Accepted") && c.status === "False");
      if (bad && ns.startsWith("app-")) ensureApp(app).routeIssue = `${bad.reason ?? "route issue"}: ${bad.message ?? ""}`.trim();
    } else if (it.kind === "Certificate") {
      const ready = status.conditions?.find((c: Any) => c.type === "Ready");
      if (ready?.status === "False") certIssues.push(`certificate ${name} is not ready (${ready.message ?? ready.reason ?? ""})`);
      else if (status.notAfter && Date.parse(status.notAfter) - now < 14 * DAY) certIssues.push(`certificate ${name} expires soon`);
    } else if (it.kind === "Event" && it.type === "Warning") {
      const at = Date.parse(it.lastTimestamp ?? it.eventTime ?? meta.creationTimestamp ?? 0) || 0;
      if (at && now - at <= 6 * HOUR) {
        warnings.push({
          app: appOf(ns), namespace: ns, object: `${it.involvedObject?.kind ?? ""} ${it.involvedObject?.name ?? ""}`.trim(),
          reason: String(it.reason ?? "Warning"), message: String(it.message ?? "").replace(/\s+/g, " ").slice(0, 160),
          at, count: Number(it.count ?? 1),
        });
      }
    } else if (it.kind === "Kustomization" || it.kind === "HelmRelease" || it.kind === "GitRepository" || it.kind === "OCIRepository") {
      const ready = status.conditions?.find((c: Any) => c.type === "Ready");
      const isAppWiring = it.kind === "Kustomization" && /^app-.+-wiring$/.test(name);
      const isAppMain = (it.kind === "Kustomization" || it.kind === "HelmRelease") && /^app-/.test(name) && !/-file$|-wiring$/.test(name);
      const appName = isAppWiring ? name.slice(4, -7) : isAppMain ? name.slice(4) : "";

      if (isAppWiring && appName) {
        const sub = spec.postBuild?.substitute ?? {};
        const m = ensureApp(appName);
        if (sub.app_folder) { m.folder = String(sub.app_folder); m.role = roleOf(appName, m.folder); }
        if (sub.app_ref && !m.version) m.version = versionOf(String(sub.app_ref));
        if (spec.suspend) m.suspended = true;
      }
      if (isAppMain && appName) {
        const m = ensureApp(appName);
        if (spec.path) {
          const folder = /^\.?\/?([^/]+)\//.exec(String(spec.path))?.[1];
          if (folder) { m.folder = folder; m.role = roleOf(appName, folder); }
        }
        if (spec.suspend) m.suspended = true;
        if (it.kind === "Kustomization") {
          const hist: Any[] = status.history ?? [];
          const latestRev = String(status.lastAppliedRevision ?? hist[0]?.metadata?.revision ?? "");
          if (latestRev) m.version = versionOf(latestRev);
          if (hist[0]?.firstReconciled) m.updatedAt = Date.parse(hist[0].firstReconciled) || m.updatedAt;
          if (hist[1]?.metadata?.revision) {
            const prev = versionOf(String(hist[1].metadata.revision));
            if (prev && prev !== m.version) m.prevVersion = prev;
          }
        } else if (it.kind === "HelmRelease") {
          const hist: Any[] = status.history ?? [];
          if (!m.version && hist[0]?.chartVersion) m.version = String(hist[0].chartVersion);
          if (!m.updatedAt && hist[0]?.firstDeployed) m.updatedAt = Date.parse(hist[0].firstDeployed) || 0;
        }
      }
      if (!spec.suspend && ready?.status === "False" && now - Date.parse(ready.lastTransitionTime ?? 0) > 5 * MINUTE) {
        if (it.kind === "Kustomization" || it.kind === "HelmRelease") stuck.push(name);
        const msg = String(ready.message ?? ready.reason ?? "not ready").replace(/\s+/g, " ").slice(0, 140);
        fluxIssues.push({ name, kind: it.kind, app: appName, message: msg });
        if (appName) ensureApp(appName).fluxIssue = msg;
      }
    }
  }

  for (const gpu of gpus) gpu.by = users[gpu.node]?.shift() ?? "";
  const idle = new Map(apps.filter((app) => !pods.some((pod) => pod.app === app)).map((app) => [app, wanted.get(app) === 0 ? "turned off" : !wanted.get(app) && byTheClock.has(app) ? "resting until its next run" : "not running"]));
  // Keep latest deduplicated warnings (newest first)
  warnings.sort((a, b) => b.at - a.at);
  return { pods, gpus, apps: [...new Set(apps)].sort(), stuck, idle, at: now, nodesMeta, appsMeta, storage, backups, fluxIssues, warnings, certIssues };
}

function shortener(allNodeIds: string[]) {
  const first = (name: string) => (/^\d+$/.test(name.split(".")[0]) ? name : name.split(".")[0]);
  return (name: string) => (allNodeIds.filter((each) => first(each) === first(name)).length > 1 ? name : first(name));
}

/** Compact, stable topology summary for the system prompt — no volatile percentages so KV prefix cache stays hot. */
export function brief(s: Shape, _stats?: Any): string {
  if (!s.apps.length) return "";
  return `Apps on this cluster: ${s.apps.map((a) => (a === "out-loud" ? "out-loud (you)" : a)).join(", ")}.`;
}

export function describe(s: Shape, stats: Any, about = ""): string {
  const { pods, gpus, apps, stuck, idle, at: now, nodesMeta, appsMeta, storage, backups, fluxIssues, warnings, certIssues } = s;
  const all = Object.keys(stats.nodes ?? {});
  const short = shortener(all);
  const nodes = Object.entries<Any>(stats.nodes ?? {}).map(([id, n]) => ({
    id, name: short(id), ready: n.ready !== false, cores: Number(n.cores ?? 0),
    memBytes: Number(n.memBytes ?? 0), memUsed: Number(n.memWorkingSetBytes ?? 0),
    fsBytes: Number(n.fsCapacityBytes ?? 0), fsUsed: Number(n.fsUsedBytes ?? 0),
    cpu: percent(n.cpuUsageNanoCores, n.cores * 1e9), memory: percent(n.memWorkingSetBytes, n.memBytes), disk: percent(n.fsUsedBytes, n.fsCapacityBytes),
    rxBytes: (n.interfaces ?? []).reduce((acc: number, i: Any) => (i.name === "lo" || /^(flannel|cni|veth)/.test(i.name) ? acc : acc + Number(i.rxBytes ?? 0)), 0),
    txBytes: (n.interfaces ?? []).reduce((acc: number, i: Any) => (i.name === "lo" || /^(flannel|cni|veth)/.test(i.name) ? acc : acc + Number(i.txBytes ?? 0)), 0),
  }));
  const load = (n: (typeof nodes)[number]) => (n.ready ? [n.cpu !== null && `processor ${n.cpu}%`, n.memory !== null && `memory ${n.memory}%`, n.disk !== null && `disk ${n.disk}% full`].filter(Boolean).join(", ") || "no readings" : "down");
  const using = (which: Pod[], limit = 3) => {
    const sums = new Map<string, { cores: number; bytes: number; net: number }>();
    for (const pod of which) {
      const p = stats.pods?.[pod.key], sum = sums.get(pod.app) ?? { cores: 0, bytes: 0, net: 0 };
      if (p) sums.set(pod.app, { cores: sum.cores + (p.cpuUsageNanoCores ?? 0) / 1e9, bytes: sum.bytes + (p.memWorkingSetBytes ?? 0), net: sum.net + (p.rxBytes ?? 0) + (p.txBytes ?? 0) });
    }
    const top = (by: "cores" | "bytes", unit: (n: number) => string) => [...sums].sort((a, b) => b[1][by] - a[1][by]).slice(0, limit).map(([app, sum]) => `${app} ${unit(sum[by])}`).join(", ");
    return sums.size ? `Most processor: ${top("cores", (n) => `${n.toFixed(1)} cores`)}. Most memory: ${top("bytes", fmtBytes)}.` : "";
  };
  const card = (gpu: Gpu) => `${short(gpu.node)} (${gpu.what}) ${gpu.by ? `used by ${gpu.by}` : "free"}`;
  const wrong = (pod: Pod) => `${pod.app} ${pod.wrong}${pod.restarts > 2 ? `, ${pod.restarts} restarts` : ""}${pod.lastReason ? `, last exit ${pod.lastReason}` : ""}${pod.node ? ` on ${short(pod.node)}` : ""}`;
  const ill = pods.filter((pod) => !pod.well && pod.wrong !== "starting");
  const raw = about.trim();

  // ---- topic views (backups, storage, updates, problems, apps, graphics, memory/cpu/traffic)
  if (/^(?:the )?(?:backups?|snapshots?|restic|volsync|etcd)$/i.test(raw)) {
    if (!backups.length) return "No backup schedules or volume backups are reported.";
    const lines = backups
      .sort((a, b) => (a.kind === b.kind ? a.app.localeCompare(b.app) : a.kind === "cron" ? -1 : 1))
      .map((b) => {
        const label = b.kind === "cron" ? `${b.app} (scheduled)` : `${b.app} volume ${b.name}`;
        const state = b.issue ? `problem: ${b.issue}` : b.lastSync ? `last ran ${ago(b.lastSync, now)}${b.duration ? ` in ${b.duration}` : ""}` : "no run recorded";
        return `${label}: ${state}.`;
      });
    return lines.join("\n");
  }
  if (/^(?:the )?(?:storage|disks?|volumes?|pvcs?|space)$/i.test(raw)) {
    const diskLines = nodes.map((n) => `${n.name}: ${n.disk !== null ? `${n.disk}% full` : "unknown"}, ${fmtBytes(Math.max(0, n.fsBytes - n.fsUsed))} free of ${fmtBytes(n.fsBytes)}.`);
    const unbound = storage.filter((v) => !v.bound);
    const pvcLines = [...storage].sort((a, b) => b.bytes - a.bytes).slice(0, 10).map((v) => `${v.app} ${v.name} ${fmtBytes(v.bytes)}${v.bound ? "" : " (not bound)"}`);
    return [
      ...diskLines,
      storage.length ? `Largest volumes (${storage.length} total): ${pvcLines.join(", ")}.` : "",
      unbound.length ? `Unbound volumes: ${unbound.map((v) => `${v.app}/${v.name}`).join(", ")}.` : "",
    ].filter(Boolean).join("\n");
  }
  if (/^(?:the )?(?:updates?|versions?|releases?|changes?)$/i.test(raw)) {
    const withVer = apps.map((a) => appsMeta.get(a)).filter((m): m is AppMeta => Boolean(m && (m.version || m.updatedAt)));
    if (!withVer.length) return "No app version history is reported.";
    withVer.sort((a, b) => b.updatedAt - a.updatedAt);
    return withVer.map((m) => `${m.name}: ${m.version || "version unknown"}${m.updatedAt ? `, updated ${ago(m.updatedAt, now)}` : ""}${m.prevVersion ? ` from ${m.prevVersion}` : ""}${m.fluxIssue ? `, update issue: ${m.fluxIssue}` : ""}.`).join("\n");
  }
  if (/^(?:the )?(?:problems?|issues?|errors?|broken|events?|warnings?|health|restarts?)$/i.test(raw)) {
    const down = nodes.filter((n) => !n.ready);
    const nodeIssues = [...nodesMeta.values()].filter((m) => m.issues.length).map((m) => `${short(m.id)}: ${m.issues.join(", ")}`);
    const gone = apps.filter((app) => idle.get(app) === "not running");
    const routeBad = [...appsMeta.values()].filter((m) => m.routeIssue).map((m) => `${m.name} route: ${m.routeIssue}`);
    const backupBad = backups.filter((b) => b.issue && !b.paused).map((b) => `${b.app} backup: ${b.issue}`);
    const restarted = pods.filter((p) => p.restarts > 0).sort((a, b) => b.restarts - a.restarts).slice(0, 6).map((p) => `${p.app} (${p.restarts} restarts${p.lastReason ? `, last ${p.lastReason}` : ""})`);
    const lines = [
      down.length ? `Down machines: ${down.map((n) => n.name).join(", ")}.` : "",
      nodeIssues.length ? `Machine alerts: ${nodeIssues.join("; ")}.` : "",
      ill.length ? `Unhealthy pods: ${ill.map(wrong).join("; ")}.` : "",
      gone.length ? `Apps not running: ${gone.join(", ")}.` : "",
      fluxIssues.length ? `Sync issues: ${fluxIssues.slice(0, 6).map((f) => `${f.name} (${f.kind}): ${f.message}`).join("; ")}.` : "",
      routeBad.length ? `Web route issues: ${routeBad.join("; ")}.` : "",
      certIssues.length ? `Certificates: ${certIssues.join("; ")}.` : "",
      backupBad.length ? `Backup issues: ${backupBad.join("; ")}.` : "",
    ].filter(Boolean);
    if (!lines.length) lines.push("Everything is healthy and nothing is failing.");
    if (restarted.length) lines.push(`Pods with past restarts: ${restarted.join(", ")}.`);
    if (warnings.length) lines.push(`Recent warning events: ${warnings.slice(0, 5).map((w) => `${w.app} ${w.reason} (${ago(w.at, now)}): ${w.message}`).join("; ")}.`);
    return lines.join("\n");
  }
  if (/^(?:the )?(?:apps?|installed|catalog|tour)$/i.test(raw)) {
    if (!apps.length) return "No apps are listed.";
    return apps.map((name) => {
      const m = appsMeta.get(name);
      const its = pods.filter((p) => p.app === name);
      const status = idle.has(name) ? idle.get(name)! : its.some((p) => !p.well) ? its.filter((p) => !p.well).map((p) => p.wrong).join(", ") : `running on ${several([...new Set(its.map((p) => short(p.node)))])}`;
      return `${name}${m?.version ? ` ${m.version}` : ""} (${status})${m?.role ? `: ${m.role}` : ""}.`;
    }).join("\n");
  }
  if (/^(?:the )?(?:memory|ram|cpu|processor|load|traffic|network)$/i.test(raw)) {
    const nodeLines = nodes.map((n) => `${n.name}: processor ${n.cpu ?? 0}% of ${n.cores} cores, memory ${n.memory ?? 0}% (${fmtBytes(n.memUsed)} used, ${fmtBytes(Math.max(0, n.memBytes - n.memUsed))} free of ${fmtBytes(n.memBytes)}), network received ${fmtBytes(n.rxBytes)} sent ${fmtBytes(n.txBytes)}.`);
    const gpuLine = gpus.length ? `Graphics cards: ${several(gpus.map(card))}${gpus.every((g) => g.by) ? " (all in use, none free)" : ""}.` : "";
    const cpuOnly = nodes.filter((n) => !gpus.some((g) => g.node === n.id)).map((n) => n.name);
    const cpuLine = gpus.length && cpuOnly.length ? `CPU-only machines (no graphics card): ${cpuOnly.join(", ")}.` : "";
    return [gpuLine, cpuLine, ...nodeLines, using(pods, 8)].filter(Boolean).join("\n");
  }
  if (/^(?:the )?(?:graphics(?: cards?)?|cards?|vram|gpu)$/i.test(raw)) {
    if (!gpus.length) return "No graphics cards are reported on this cluster.";
    const free = gpus.filter((g) => !g.by).length;
    const cpuOnly = nodes.filter((n) => !gpus.some((g) => g.node === n.id)).map((n) => n.name);
    const summary = free ? `${free} of ${gpus.length} graphics cards free.` : `All ${gpus.length} graphics cards are currently in use (none free).`;
    const rest = cpuOnly.length ? `CPU-only machines (no graphics card): ${cpuOnly.join(", ")}.` : "";
    return [summary, ...gpus.map((g) => {
      const n = nodes.find((x) => x.id === g.node);
      const ram = n ? `, machine has ${fmtBytes(Math.max(0, n.memBytes - n.memUsed))} RAM free of ${fmtBytes(n.memBytes)}, processor ${n.cpu ?? 0}%` : "";
      return `${card(g)}${ram}.`;
    }), rest].filter(Boolean).join("\n");
  }

  // "node 3" and "gpu node two" are node3 and gpu-node-02; a word for all of them is no name.
  const flat = (name: string) => name.toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine)\b/g, (word) => String(COUNT.indexOf(word))).replace(/(?<!\d)0+(?=\d)/g, "").replace(/[^a-z0-9]/g, "");
  const want = /^(?:the )?(?:all|every ?thing|machines?|nodes?|cluster|home|house|status|overview|pods?|gpus?)?$/i.test(raw) ? "" : flat(raw);

  // ---- single node detail
  const node = want && nodes.find((n) => flat(n.name) === want || flat(n.id) === want);
  if (node) {
    const meta = nodesMeta.get(node.id);
    const here = pods.filter((pod) => pod.node === node.id), bad = here.filter((pod) => ill.includes(pod));
    const appNames = [...new Set(here.map((p) => p.app))].sort();
    const specs = [
      meta?.roles.length ? `role ${meta.roles.join(", ")}` : "",
      node.cores ? `${node.cores} cores` : "",
      node.memBytes ? `${fmtBytes(node.memUsed)} of ${fmtBytes(node.memBytes)} memory used (${fmtBytes(Math.max(0, node.memBytes - node.memUsed))} free)` : "",
      node.fsBytes ? `${fmtBytes(Math.max(0, node.fsBytes - node.fsUsed))} of ${fmtBytes(node.fsBytes)} disk free` : "",
      meta?.kubelet ? `running ${meta.kubelet}` : "",
    ].filter(Boolean).join(", ");
    return [
      `${node.name}: ${load(node)}.`,
      specs ? `Details: ${specs}.` : "",
      ...(gpus.some((g) => g.node === node.id) ? gpus.filter((g) => g.node === node.id).map((g) => `Graphics card: ${card(g)}${g.by ? " (already occupied, not free for another GPU workload)" : ""}.`) : ["Graphics card: none (CPU-only)."]),
      appNames.length ? `Running here (${here.length} pods): ${several(appNames, 16)}.` : "No pods running here.",
      using(here, 5),
      meta?.issues.length ? `Machine alerts: ${meta.issues.join(", ")}.` : "",
      bad.length ? `Not right: ${several(bad.map(wrong), 3)}.` : "",
    ].filter(Boolean).join("\n");
  }

  // ---- single app (or alias like "yourself", or a folder name with multiple copies)
  const alias = want === "yourself" || want === "you" || want === "jarvis" || want === "outloud" ? "outloud" : want;
  const allApps = [...new Set([...pods.map((pod) => pod.app), ...idle.keys(), ...apps])];
  const exact = alias ? allApps.find((app) => flat(app) === alias) : undefined;
  const folderMatches = alias ? allApps.filter((app) => {
    const folder = appsMeta.get(app)?.folder;
    return folder ? flat(folder) === alias : flat(app).startsWith(alias) && app.includes("-");
  }).sort() : [];
  const prefixMatches = alias ? allApps.filter((app) => flat(app).startsWith(alias)).sort((a, b) => a.length - b.length) : [];
  const subMatches = alias && !exact && !prefixMatches.length ? allApps.filter((app) => flat(app).includes(alias)).sort((a, b) => a.length - b.length) : [];
  const matched = exact ? [exact] : folderMatches.length > 1 ? folderMatches : prefixMatches.length ? [prefixMatches[0]] : subMatches;

  if (want && matched.length) {
    return matched.map((named) => {
      const m = appsMeta.get(named);
      const its = pods.filter((pod) => pod.app === named);
      const appStorage = storage.filter((v) => v.app === named);
      const appBackups = backups.filter((b) => b.app === named);
      const appGpu = gpus.filter((g) => g.by === named);
      const appWarnings = warnings.filter((w) => w.app === named).slice(0, 3);
      if (idle.has(named) && !its.length) {
        const extra = [m?.version && `version ${m.version}`, m?.role && `purpose: ${m.role}`, m?.fluxIssue && `sync issue: ${m.fluxIssue}`].filter(Boolean).join("; ");
        return extra ? `${named}: ${idle.get(named)} (${extra}).` : `${named}: ${idle.get(named)}.`;
      }
      const bad = its.filter((pod) => !pod.well);
      const oldest = Math.min(...its.map((p) => p.startedAt || now));
      const restarts = its.reduce((sum, p) => sum + p.restarts, 0);
      const lastReason = its.map((p) => p.lastReason).find(Boolean);
      const parts = [
        `${named}: ${bad.length ? several(bad.map(wrong), 3) : `running, on ${several([...new Set(its.map((pod) => short(pod.node)))])}`}.`,
        m?.role ? `Purpose: ${m.role}.` : "",
        m?.version ? `Version ${m.version}${m.updatedAt ? `, updated ${ago(m.updatedAt, now)}` : ""}${m.prevVersion ? ` from ${m.prevVersion}` : ""}.` : "",
        its.length ? `Up since ${ago(oldest, now)}${restarts ? `, ${restarts} restarts${lastReason ? ` (last exit: ${lastReason})` : ""}` : ", no restarts"}.` : "",
        appGpu.length ? `Graphics card: ${appGpu.map(card).join(", ")}.` : "",
        using(its),
        m?.needs.length ? `Uses: ${m.needs.join(", ")}.` : "",
        appStorage.length ? `Storage: ${appStorage.map((v) => `${v.name} ${fmtBytes(v.bytes)}${v.bound ? "" : " unbound"}`).join(", ")}.` : "",
        appBackups.length ? `Backups: ${appBackups.map((b) => (b.issue ? `${b.name} issue: ${b.issue}` : `${b.name} last backed up ${ago(b.lastSync, now)}`)).join(", ")}.` : "",
        m?.fluxIssue ? `Sync issue: ${m.fluxIssue}.` : "",
        m?.routeIssue ? `Route issue: ${m.routeIssue}.` : "",
        appWarnings.length ? `Recent warnings: ${appWarnings.map((w) => `${w.reason} (${ago(w.at, now)}): ${w.message}`).join("; ")}.` : "",
      ].filter(Boolean);
      return parts.join("\n");
    }).join("\n\n");
  }

  // ---- cluster overview
  const gone = apps.filter((app) => idle.get(app) === "not running"), down = nodes.filter((n) => !n.ready), busy = [...nodes].sort((a, b) => (b.cpu ?? 0) - (a.cpu ?? 0));
  const backupIssues = backups.filter((b) => b.issue && !b.paused);
  const lines = [
    want && `Nothing here is called ${about}.`,
    `${nodes.length} machines, ${down.length ? `${down.length} down: ${several(down.map((n) => n.name))}` : "all up"}.`,
    (nodes.length > 8 ? "Busiest: " : "") + busy.slice(0, nodes.length > 8 ? 3 : 8).map((n) => `${n.name} ${load(n)}`).join("; ") + ".",
    gpus.length && `Graphics cards: ${several(gpus.map(card))}${gpus.every((g) => g.by) ? " (all in use, none free)" : ""}.`,
    apps.length && `Apps: ${several(apps.map((app) => (idle.get(app) === "turned off" ? `${app} (turned off)` : app)), 14)}.`,
    ill.length || gone.length || stuck.length || backupIssues.length || certIssues.length
      ? `Not right: ${several([...ill.map(wrong), ...gone.map((app) => `${app} isn't running`), ...stuck.map((name) => `${name} isn't updating`), ...backupIssues.map((b) => `${b.app} backup ${b.issue}`), ...certIssues], 4)}.`
      : "Nothing is failing.",
    using(pods),
  ];
  return lines.filter(Boolean).join("\n");
}

const CLUSTER_CUE = /\b(?<!washing )(?:clusters?|machines?|nodes?|servers?|pods?|containers?|gpus?|vram|cpus?|processors?|ram|memory|disks?|storage|volumes?|pvcs?|backups?|backed up|snapshots?|restic|volsync|etcd|flux|k3s|kubernetes|apps?|services?|versions?|updat(?:e|ed|es|ing)|releases?|upgrades?|restarts?|restarting|crash(?:ed|es|ing)?|warnings?|failing|broken|health|healthy|status|load|traffic|network|models?|installed|hardware|computers?|systems?|certs?|certificates?|routes?|dns|coredns|traefik|acting up|out-loud|out loud)\b|\bgraphics cards?\b|\bwhat(?:'s| is| are) (?:running|installed|wrong|broken|up with)\b|\bgive me a tour\b|\btour of\b|\byourself\b/i;
const COMMON_WORDS = new Set(["notes", "town", "library", "bench", "recall", "arcade", "goggles", "hello", "web", "game", "night", "model", "check", "out", "loud", "lan", "demo", "chat", "voice", "studio", "home", "house", "desk", "work", "test", "main", "new", "old"]);
const APP_ASK = /\b(?:what(?:'s| is| does)|how(?:'s| is| are)|tell me about|check(?: on)?|is|about|status of|version of)\s+(?:the\s+)?([a-z0-9-]+)\b/gi;
const FOLLOW_UP = /^\W*(?:tell me more|dig deeper|more details?|what else|anything else|go on|keep going|give me (?:the )?details?|and (?:the )?(?:rest|others?|more)|which ones?|why\??)\b/i;

/** Whether a turn could plausibly need live cluster telemetry (avoids offering look_at_machines on unrelated stories/chat). */
export function fitsCluster(text: string, apps: string[], followUp = false): boolean {
  if (CLUSTER_CUE.test(text)) return true;
  if (followUp && FOLLOW_UP.test(text)) return true;
  if (!apps.length) return false;
  const lower = text.toLowerCase();
  const appSet = new Set(apps.map((a) => a.toLowerCase()));
  const partSet = new Set<string>();
  for (const app of appSet) {
    for (const part of app.split("-")) if (part.length >= 4) partSet.add(part);
    if (COMMON_WORDS.has(app)) continue;
    const pat = new RegExp(`\\b${app.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&").replace(/-/g, "[ -]")}\\b`, "i");
    if (pat.test(lower)) return true;
    for (const part of app.split("-")) {
      if (part.length >= 4 && !COMMON_WORDS.has(part) && new RegExp(`\\b${part.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")}\\b`, "i").test(lower)) return true;
    }
  }
  for (const m of lower.matchAll(APP_ASK)) {
    const word = m[1];
    if (word && word !== "notes" && (appSet.has(word) || partSet.has(word))) return true;
  }
  return false;
}

export type Cluster = ((about: string, signal: AbortSignal) => Promise<string>) & {
  brief?(signal: AbortSignal): Promise<string>;
  fits?(text: string, followUp?: boolean): boolean;
};

export function createCluster(address: string): Cluster {
  let kept: Shape | null = null;
  const read = async (path: string, signal: AbortSignal) => {
    const answer = await fetch(address + path, { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]) });
    if (!answer.ok) throw new Error(`cluster-read said ${answer.status}`);
    return (await answer.json()) as Any;
  };
  const ensure = async (signal: AbortSignal) => {
    if (!kept || Date.now() - kept.at > MINUTE / 2) kept = shape((await read("/cluster", signal)).items ?? []);
    return kept;
  };
  const look = async (about: string, signal: AbortSignal): Promise<string> => {
    const stats = read("/stats", signal);
    stats.catch(() => {});
    return describe(await ensure(signal), await stats, about);
  };
  return Object.assign(look, {
    async brief(signal: AbortSignal): Promise<string> {
      const stats = read("/stats", signal);
      stats.catch(() => {});
      return brief(await ensure(signal), await stats);
    },
    fits(text: string, followUp = false): boolean {
      return fitsCluster(text, kept?.apps ?? [], followUp);
    },
  });
}
