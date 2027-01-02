// Which app is calling, where it matters. Nothing it sends says so: the cluster does, by the address the call comes from.
// An app is its namespace, app-<name>; the folder it runs only gives its label a word.

import { CLUSTER } from "./config.ts";
import { Asked } from "./mcp.ts";

type Item = { kind?: string; metadata?: { name?: string; namespace?: string }; spec?: { hostNetwork?: boolean; ref?: { name?: string; tag?: string } }; status?: { phase?: string; podIP?: string; podIPs?: { ip?: string }[] } };
/** The namespaces of the running pods at each address, and the folder each app runs. */
type Seen = { at: Map<string, string[]>; folders: Map<string, string> };

let seen: Seen = { at: new Map(), folders: new Map() }, tag = "";
async function look(fresh: boolean): Promise<Seen> {
  const res = await fetch(`${CLUSTER}/cluster${fresh ? "?refresh=1" : ""}`, { headers: tag ? { "if-none-match": tag } : {}, signal: AbortSignal.timeout(fresh ? 20_000 : 5000) });
  if (res.status === 304) return seen;
  if (!res.ok) throw new Error(`it answered ${res.status}`);
  const at: Seen["at"] = new Map(), folders: Seen["folders"] = new Map();
  for (const { kind, metadata, spec, status } of ((await res.json()) as { items: Item[] }).items) {
    // One that's finished keeps the address it had, and one on its node's network has the node's.
    if (kind === "Pod" && status?.phase === "Running" && !spec?.hostNetwork) for (const ip of new Set([status.podIP, ...(status.podIPs ?? []).map((p) => p.ip)])) if (ip) at.set(ip, [...(at.get(ip) ?? []), metadata?.namespace ?? ""]);
    const folder = kind === "GitRepository" && /^(?:refs\/tags\/)?([a-z0-9][a-z0-9-]{0,62})\/v\d/.exec(spec?.ref?.tag ?? spec?.ref?.name ?? "")?.[1];
    if (folder) folders.set(metadata?.name ?? "", folder);
  }
  tag = res.headers.get("etag") ?? "";
  return (seen = { at, folders });
}
/** Those who ask while it's being looked up wait for the same look. */
const looks = new Map<boolean, Promise<Seen>>();
const now = (fresh: boolean): Promise<Seen> => { const one = looks.get(fresh) ?? look(fresh).finally(() => looks.delete(fresh)); looks.set(fresh, one); return one; };

/** The app at the other end of a connection, by its `address`. `not` is what doesn't happen where it can't be told. */
export async function caller(address: string, not: string): Promise<{ app: string; folder: string }> {
  if (!CLUSTER) throw new Asked(`Recall can't tell which app you are, because this home hasn't let it see that. ${not} Whoever set up Recall finds how in its README.`);
  let all = seen, pods: string[] | undefined;
  // On a machine that has IPv6 too, an address of the older kind comes dressed as one of the newer.
  address = address.replace(/^::ffff:(?=\d+\.)/i, "");
  try {
    pods = (all = await now(false)).at.get(address);
    // A pod that has only just started isn't in the last look yet.
    pods ??= (all = await now(true)).at.get(address);
  } catch (error) { console.error("who's calling:", (error as Error).message); pods = undefined; }
  // Two at one address: one of them is no longer there, and nothing says which.
  if (pods?.length !== 1) throw new Asked(`Recall can't tell who you are right now. ${not} Try again in a minute.`);
  const app = /^app-([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/.exec(pods[0])?.[1];
  if (!app) throw new Asked(`Recall takes this only from an app of this home, and you aren't one. ${not}`);
  return { app, folder: all.folders.get(`app-${app}-file`) ?? all.folders.get(`app-${app}`) ?? app };
}
