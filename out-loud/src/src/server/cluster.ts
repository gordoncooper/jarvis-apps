// The `cluster` need, core's cluster-read: how the machines and what runs on them are doing, in a few plain lines the
// model can answer from. It reads names, states and use, never what a pod is configured with.

type Any = any; // Kubernetes objects, as they come

const MINUTE = 60_000, COUNT = "zero one two three four five six seven eight nine".split(" ");
const percent = (part?: number, whole?: number) => (part === undefined || !whole ? null : Math.round((part / whole) * 100));
const several = (names: string[], most = 6) => (names.length > most ? `${names.slice(0, most).join(", ")} and ${names.length - most} more` : names.join(", "));

interface Pod { key: string; name: string; app: string; node: string; well: boolean; wrong: string; restarts: number }
interface Gpu { node: string; what: string; by: string }
interface Shape { pods: Pod[]; gpus: Gpu[]; apps: string[]; stuck: string[]; idle: Map<string, string>; at: number }       // idle: apps with no pod, and why

// "app-notes" is the app notes; a pod's own name loses the part Kubernetes made up.
const appOf = (namespace: string, labels: Record<string, string> = {}, name = "") =>
  namespace.startsWith("app-") ? namespace.slice(4) : labels["app.kubernetes.io/name"] ?? labels.app ?? labels["k8s-app"] ?? name.replace(/-[a-z0-9]{6,10}-[a-z0-9]{5}$|-[a-z0-9]{5}$|-\d+$/, "");

export function shape(items: Any[]): Shape {
  const pods: Pod[] = [], gpus: Gpu[] = [], apps: string[] = [], stuck: string[] = [], users: Record<string, string[]> = {}, wanted = new Map<string, number>(), byTheClock = new Set<string>();
  for (const it of items) {
    const meta = it.metadata ?? {}, spec = it.spec ?? {}, status = it.status ?? {};
    if (it.kind === "Pod") {
      // What has finished, well or not, has been tried again if it mattered.
      if (status.phase === "Succeeded" || status.phase === "Failed") { byTheClock.add(appOf(meta.namespace)); continue; }
      const containers: Any[] = status.containerStatuses ?? [], waiting = [...(status.initContainerStatuses ?? []), ...containers].map((c) => c.state?.waiting?.reason).find((r) => r && r !== "PodInitializing");
      const ready = status.conditions?.some((c: Any) => c.type === "Ready" && c.status === "True") ?? false;
      const fresh = Date.now() - Date.parse(status.startTime ?? meta.creationTimestamp ?? 0) < 3 * MINUTE;
      pods.push({
        key: `${meta.namespace}/${meta.name}`, name: meta.name, app: appOf(meta.namespace, meta.labels, meta.name), node: spec.nodeName ?? "", well: ready, restarts: Math.max(0, ...containers.map((c) => c.restartCount ?? 0)),
        wrong: ready ? "" : fresh && !/BackOff|Err/.test(waiting ?? "") ? "starting" : status.phase === "Pending" && !spec.nodeName ? "waiting for a place to run" : waiting === "CrashLoopBackOff" ? "keeps crashing" : /ImagePull/.test(waiting ?? "") ? "can't fetch its image" : waiting ? String(waiting).replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase() : "not ready",
      });
    } else if (it.kind === "ResourceSlice") {
      for (const device of spec.devices ?? []) {
        const facts = device.attributes ?? {};
        if (facts.type?.string !== "gpu" && !facts.productName) continue;
        const size = String(device.capacity?.memory?.value ?? "").match(/^(\d+)(Mi|Gi)$/);
        gpus.push({ node: spec.nodeName, what: `${facts.productName?.string ?? "a card"}${size ? `, ${Math.round(Number(size[1]) / (size[2] === "Mi" ? 1024 : 1))} GB` : ""}`, by: "" });
      }
    } else if (it.kind === "ResourceClaim") {
      for (const given of status.allocation?.devices?.results ?? []) (users[given.pool] ??= []).push(appOf(meta.namespace, meta.labels, meta.name));
    } else if (it.kind === "App") apps.push(meta.name);
    // An older cluster-read doesn't report these.
    else if (it.kind === "CronJob") byTheClock.add(appOf(meta.namespace));
    else if (it.kind === "Deployment" || it.kind === "StatefulSet") wanted.set(appOf(meta.namespace), (wanted.get(appOf(meta.namespace)) ?? 0) + (spec.replicas ?? 1));
    else if ((it.kind === "Kustomization" || it.kind === "HelmRelease") && !spec.suspend) {
      const ready = status.conditions?.find((c: Any) => c.type === "Ready");
      if (ready?.status === "False" && Date.now() - Date.parse(ready.lastTransitionTime ?? 0) > 5 * MINUTE) stuck.push(meta.name);
    }
  }
  for (const gpu of gpus) gpu.by = users[gpu.node]?.shift() ?? "";
  const idle = new Map(apps.filter((app) => !pods.some((pod) => pod.app === app)).map((app) => [app, wanted.get(app) === 0 ? "turned off" : !wanted.get(app) && byTheClock.has(app) ? "resting until its next run" : "not running"]));
  return { pods, gpus, apps: apps.sort(), stuck, idle, at: Date.now() };
}

export function describe({ pods, gpus, apps, stuck, idle }: Shape, stats: Any, about = ""): string {
  // "node5.home.lan" is node5 to the people who live with it, unless there are two.
  const first = (name: string) => (/^\d+$/.test(name.split(".")[0]) ? name : name.split(".")[0]), all = Object.keys(stats.nodes ?? {});
  const short = (name: string) => (all.filter((each) => first(each) === first(name)).length > 1 ? name : first(name));
  const nodes = Object.entries<Any>(stats.nodes ?? {}).map(([id, n]) => ({
    id, name: short(id), ready: n.ready !== false, cpu: percent(n.cpuUsageNanoCores, n.cores * 1e9), memory: percent(n.memWorkingSetBytes, n.memBytes), disk: percent(n.fsUsedBytes, n.fsCapacityBytes),
  }));
  const load = (n: (typeof nodes)[number]) => (n.ready ? [n.cpu !== null && `processor ${n.cpu}%`, n.memory !== null && `memory ${n.memory}%`, n.disk !== null && `disk ${n.disk}% full`].filter(Boolean).join(", ") || "no readings" : "down");
  const using = (which: Pod[]) => {
    const sums = new Map<string, { cores: number; bytes: number }>();
    for (const pod of which) {
      const now = stats.pods?.[pod.key], sum = sums.get(pod.app) ?? { cores: 0, bytes: 0 };
      if (now) sums.set(pod.app, { cores: sum.cores + (now.cpuUsageNanoCores ?? 0) / 1e9, bytes: sum.bytes + (now.memWorkingSetBytes ?? 0) });
    }
    const top = (by: "cores" | "bytes", unit: (n: number) => string) => [...sums].sort((a, b) => b[1][by] - a[1][by]).slice(0, 3).map(([app, sum]) => `${app} ${unit(sum[by])}`).join(", ");
    return sums.size ? `Most processor: ${top("cores", (n) => `${n.toFixed(1)} cores`)}. Most memory: ${top("bytes", (n) => (n < 1e9 ? `${Math.round(n / 1e6)} MB` : `${(n / 1e9).toFixed(1)} GB`))}.` : "";
  };
  const card = (gpu: Gpu) => `${short(gpu.node)} (${gpu.what}) ${gpu.by ? `used by ${gpu.by}` : "free"}`;
  const wrong = (pod: Pod) => `${pod.app} ${pod.wrong}${pod.restarts > 2 ? `, ${pod.restarts} restarts` : ""}${pod.node ? ` on ${short(pod.node)}` : ""}`;
  const ill = pods.filter((pod) => !pod.well && pod.wrong !== "starting");

  // "node 3" and "gpu node two" are node3 and gpu-node-02; a word for all of them is no name.
  const flat = (name: string) => name.toLowerCase().replace(/\b(one|two|three|four|five|six|seven|eight|nine)\b/g, (word) => String(COUNT.indexOf(word))).replace(/(?<!\d)0+(?=\d)/g, "").replace(/[^a-z0-9]/g, "");
  const want = /^(?:the )?(?:all|every ?thing|machines?|nodes?|cluster|home|house|status|apps?|pods?|gpus?|(?:graphics )?cards?)?$/i.test(about.trim()) ? "" : flat(about);
  const node = want && nodes.find((n) => flat(n.name) === want || flat(n.id) === want);
  if (node) {
    const here = pods.filter((pod) => pod.node === node.id), bad = here.filter((pod) => ill.includes(pod));
    return [`${node.name}: ${load(node)}.`, ...gpus.filter((g) => g.node === node.id).map((g) => `Graphics card: ${card(g)}.`), using(here), bad.length ? `Not right: ${several(bad.map(wrong), 3)}.` : ""].filter(Boolean).join("\n");
  }
  const named = [...new Set([...pods.map((pod) => pod.app), ...idle.keys()])].filter((app) => flat(app).startsWith(want)).sort((a, b) => a.length - b.length)[0];
  const its = want ? pods.filter((pod) => pod.app === named) : [];
  if (want && idle.has(named)) return `${named}: ${idle.get(named)}.`;
  if (its.length) {
    const bad = its.filter((pod) => !pod.well);
    return [`${named}: ${bad.length ? several(bad.map(wrong), 3) : `running, on ${several([...new Set(its.map((pod) => short(pod.node)))])}`}.`, using(its)].filter(Boolean).join("\n");
  }

  const gone = apps.filter((app) => idle.get(app) === "not running"), down = nodes.filter((n) => !n.ready), busy = [...nodes].sort((a, b) => (b.cpu ?? 0) - (a.cpu ?? 0));
  const lines = [
    want && `Nothing here is called ${about}.`,
    `${nodes.length} machines, ${down.length ? `${down.length} down: ${several(down.map((n) => n.name))}` : "all up"}.`,
    (nodes.length > 8 ? "Busiest: " : "") + busy.slice(0, nodes.length > 8 ? 3 : 8).map((n) => `${n.name} ${load(n)}`).join("; ") + ".",
    gpus.length && `Graphics cards: ${several(gpus.map(card))}.`,
    apps.length && `Apps: ${several(apps.map((app) => (idle.get(app) === "turned off" ? `${app} (turned off)` : app)), 14)}.`,
    ill.length || gone.length || stuck.length ? `Not right: ${several([...ill.map(wrong), ...gone.map((app) => `${app} isn't running`), ...stuck.map((name) => `${name} isn't updating`)], 4)}.` : "Nothing is failing.",
    using(pods),
  ];
  return lines.filter(Boolean).join("\n");
}

export function createCluster(address: string) {
  let kept: Shape | null = null;
  const read = async (path: string, signal: AbortSignal) => {
    const answer = await fetch(address + path, { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]) });
    if (!answer.ok) throw new Error(`cluster-read said ${answer.status}`);
    return (await answer.json()) as Any;
  };
  return async (about: string, signal: AbortSignal): Promise<string> => {
    const stats = read("/stats", signal);
    stats.catch(() => {});
    // The whole snapshot is large and changes about once a minute; only what's said about it is kept.
    if (!kept || Date.now() - kept.at > MINUTE / 2) kept = shape((await read("/cluster", signal)).items ?? []);
    return describe(kept, await stats, about);
  };
}
