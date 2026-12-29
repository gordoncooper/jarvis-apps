// Which app a caller is, by its address: a hosted app's pods run in namespace app-<name>. core's cluster-read
// says so, where the env provides it.

import { need } from "./servers.ts";

const CLUSTER = need(process.env.CLUSTER);
const READ_MS = Number(process.env.READ_MS ?? 30_000);

let apps = new Map<string, string>();
let read = 0;

// Only while someone has the page open: nothing else shows a name.
export async function learn() {
  if (!CLUSTER || Date.now() < read + READ_MS) return;
  read = Date.now();
  try {
    const { items }: any = await (await fetch(`${CLUSTER}/cluster`, { signal: AbortSignal.timeout(READ_MS) })).json();
    const fresh = new Map<string, string>();
    for (const { kind, metadata, spec, status } of items)
      // A pod on its node's network has the node's address, and one that's done may have left its own to another.
      if (kind === "Pod" && metadata.namespace.startsWith("app-") && !spec.hostNetwork && !/^(Succeeded|Failed)$/.test(status.phase)) fresh.set(status.podIP, metadata.namespace.slice(4));
    apps = fresh;
  } catch {} // the names stay as they were
}

export const appAt = (address: string) => apps.get(address) ?? "";
