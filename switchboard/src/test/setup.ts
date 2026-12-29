// A Switchboard in front of one stand-in model, or two, for one test.
import { Model } from "./model.ts";

export const PORT = 18080;
export const KEEP_MS = 150;
export let model: Model;
export let second: Model | undefined;
export let switchboard: Bun.Subprocess;

type How = { slots?: number; loading?: boolean; keep?: number; list?: string[]; second?: string[]; cluster?: number };

/** `list` makes the model a router's, and `second` puts another server beside it: a router with a list, or one model with none. */
export async function start({ slots = 1, loading = false, keep = KEEP_MS, list, second: beside, cluster }: How) {
  model = new Model();
  Object.assign(model, { slots, loading });
  if (list) model.route(...list);
  second = beside && new Model("other");
  if (beside?.length) second!.route(...beside);
  const env = {
    ...process.env, MODEL: `127.0.0.1:${model.port}`, SECOND: second ? `127.0.0.1:${second.port}` : "second.invalid", CLUSTER: cluster ? `127.0.0.1:${cluster}` : "cluster.invalid",
    PORT: `${PORT}`, KEEP_MS: `${keep}`, PING_MS: "200", HOLD_BYTES: "4e6", LOOK_MS: "100", RETRY_MS: "400", READ_MS: "100",
  };
  switchboard = Bun.spawn([process.execPath, `${import.meta.dir}/../src/server.ts`], { env, stdout: "ignore", stderr: "ignore" });
  const wanted = loading ? "starting" : "ready";
  await until(async () => (await state()).servers.every((server: any) => server.state === wanted));
}

export async function stop() {
  model.close();
  second?.close();
  switchboard.kill("SIGKILL");
  await switchboard.exited;
}

/** The page's state, with the main server's part at the top. */
export const state = () => fetch(`http://127.0.0.1:${PORT}/state`).then((res) => res.json()).then((all: any) => ({ ...all, ...all.servers[0] }));

export async function until(ok: () => unknown) {
  for (const end = Date.now() + 4000; Date.now() < end; await Bun.sleep(5)) if (await Promise.resolve(ok()).catch(() => false)) return;
  throw new Error(`never happened: ${ok}\n${model.log.join(", ")}${second ? `\nsecond: ${second.log.join(", ")}` : ""}`);
}
export const logged = (line: string, at = model) => until(() => at.log.includes(line));

type Ask = { say: string; image?: string; tokens?: number; every?: number; read?: number; pad?: number; stream?: boolean; fail?: number; cut?: boolean; drop?: boolean; return_progress?: boolean; model?: string };
export const lanes = { chat: PORT + 1, background: PORT + 2, second: PORT + 3 };
export const call = (lane: keyof typeof lanes, body: Ask, init: RequestInit = {}) =>
  fetch(`http://127.0.0.1:${lanes[lane]}/v1/chat/completions`, { method: "POST", body: JSON.stringify(body), ...init });
export const chat = (body: Ask, init?: RequestInit) => call("chat", body, init);
export const background = (body: Ask, init?: RequestInit) => call("background", body, init);
export const words = async (res: Promise<Response>) => ((await (await res).json()) as any).choices[0].message.content;
/** What a streamed answer says, without its comments. */
export const said = async (res: Response) => [...(await res.text()).matchAll(/"content":"(.*?)"/g)].map(([, word]) => word).join("");
