// The model servers: whether each can take a call, which model it runs, and a change of it. A server is
// llama-server with one model, or llama-server as a router, which lists several and has one of them loaded.

import { type Call, fill, stopJobs } from "./queue.ts";

const LOOK_MS = Number(process.env.LOOK_MS ?? 5_000);
const RETRY_MS = Number(process.env.RETRY_MS ?? 30_000);

type Listed = { id: string; meta?: object; status?: { value: string; preset?: string } };

export class Server {
  // ready: it takes calls. loading: its router has the picked model on the way, and calls wait for that.
  // starting: it says "not now", as it loads the one model it has. down: no answer, or no model it can load.
  state: "ready" | "loading" | "starting" | "down" = "down";
  slots = 1;
  running: Call[] = []; // the newest last
  kept: Timer[] = []; // one for each slot kept for the next chat
  missed = 0; // looks in a row that got no answer
  news = 0; // goes up with what a look under way can't know yet
  speeds: number[] = []; // of its latest answers, in tokens a second
  waits: number[] = []; // from a chat's arrival to its first word, in ms

  model = ""; // the name of the one that answers, or will
  refuses: string[] = []; // the thinking levels it takes for an error
  list: Listed[] = []; // what a router can load; empty for a server with one model
  picked = ""; // from the list: every call here goes out under this name
  before = ""; // the pick before it, which worked: the way back
  changing = false; // to a pick that hasn't answered yet
  since = 0; // when it began to load
  took = 0; // how long the last load was, in ms
  load?: { stop: AbortController; share: number };
  failed?: { model: string; at: number };

  constructor(
    readonly name: "main" | "second",
    readonly lane: "background" | "second", // whose jobs are this server's own. A chat goes to either
    readonly url: string,
  ) {}
}

// Where a need is. One that the env doesn't provide is a name in .invalid.
export const need = (at = "") => (at && !/\.invalid(:|$)/.test(at) ? `http://${at}` : undefined);

export const servers = [new Server("main", "background", need(process.env.MODEL) ?? "http://model.invalid")];
const second = need(process.env.SECOND);
if (second) servers.push(new Server("second", "second", second));

export function keepLooking() {
  for (const server of servers) look(server), setInterval(look, LOOK_MS, server);
}

// /health tells whether the server is alive, even while a sleeping model wakes. /props waits for that, and has
// the slots. A model server without it still answers calls: one at a time.
async function look(server: Server) {
  const { news } = server;
  try {
    const { status } = await fetch(`${server.url}/health`, { signal: AbortSignal.timeout(LOOK_MS) });
    server.missed = 0;
    if (status === 503) server.state = "starting";
    else await lookCloser(server, news);
  } catch {
    server.state = "down";
    // A machine that loses power closes no connection, and its calls would hold their slots for good.
    if (++server.missed >= 3) for (const { stop } of [...server.running.map((call) => call.turn), ...(server.load ? [server.load] : [])]) stop.abort("it stopped answering");
  }
  fill();
}

async function lookCloser(server: Server, news: number) {
  // Nothing, if there's no answer yet. The server then stays as it was.
  const read = async (path: string): Promise<any> => {
    const res = await fetch(server.url + path, { signal: AbortSignal.timeout(LOOK_MS) }).catch(() => undefined);
    return res?.json().catch(() => ({}));
  };
  let props = await read("/props");
  const list: Listed[] = props?.role === "router" ? (await read("/v1/models"))?.data : props ? [] : server.list;
  if (!list) return;
  let { picked } = server;
  // At first, and when the env's list no longer has it: the one the router loads by itself.
  if (!list.some(({ id }) => id === picked))
    picked = (list.find(({ status }) => /^load-on-startup = (true|1|on|enabled)$/m.test(status?.preset ?? "")) ?? list.find(({ status }) => status?.value !== "unloaded") ?? list[0])?.id ?? "";
  const status = list.find(({ id }) => id === picked)?.status?.value;
  if (status === "loaded" && !(props = await read(`/props${about(picked, "")}`))) return;
  if (news !== server.news) return; // someone picked another meanwhile, or a call was lost here
  if (picked !== server.picked) server.before = "";
  Object.assign(server, { list, picked, model: picked || (props?.model_alias ?? server.model) });
  if (!picked || status === "sleeping" || (status === "loaded" && props.total_slots)) Object.assign(server, { state: "ready", changing: false });
  else if (server.failed?.model !== picked || Date.now() > server.failed.at + RETRY_MS) loading(server);
  if (props && server.state === "ready" && status !== "sleeping")
    Object.assign(server, { slots: props.total_slots ?? 1, refuses: props.chat_template_caps?.reasoning_effort_rejected ?? [] });
}

function loading(server: Server) {
  if (server.state !== "loading") server.since = Date.now();
  server.state = "loading";
}

// Nothing more goes to a server that lost a call, until a look finds it well. A router whose model died is still
// there, and loads it again.
export function lost(server: Server, gone: boolean) {
  server.news++;
  if (server.list.length && !gone) loading(server);
  else server.state = "down";
  look(server);
}

function turnTo(server: Server, model: string) {
  server.news++;
  Object.assign(server, { picked: model, model, state: "loading", since: Date.now(), speeds: [], waits: [] });
}

// A person picks another model: background work gives way, the answers on the line end, and fill() has it loaded.
export function pick(server: Server, model: string) {
  if (model === server.picked) return void (server.failed = undefined); // so it stays, and the page has said enough
  const worked = server.state === "ready" ? server.picked : server.before;
  server.load?.stop.abort();
  turnTo(server, model);
  Object.assign(server, { before: worked === model ? "" : worked, load: undefined, failed: undefined, changing: true });
  stopJobs(server);
  fill();
}

// Asked anything about a model, a router loads it first, and unloads the one before. If it can't, the pick goes
// back. So it does when the server dies of it: that may be a model too large for the machine, which would kill it
// again and again.
export async function load(server: Server) {
  const { picked } = server;
  const began = Date.now();
  const going = (server.load = { stop: new AbortController(), share: 0 });
  const { signal } = going.stop;
  follow(server, picked, going);
  let worked = false;
  let died = false;
  try {
    for (let go = 0; go < 20 && !worked; go++) {
      const res = await fetch(`${server.url}/props?autoload=true&model=${encodeURIComponent(picked)}`, { signal, timeout: false } as RequestInit);
      worked = res.ok;
      if (!(await res.text()).startsWith("proxy error")) break;
      await Bun.sleep(100); // its model died, and the router hasn't noticed yet
    }
  } catch {
    died = true;
  }
  if (server.load !== going) return; // another was picked
  server.load = undefined;
  going.stop.abort();
  if (worked && going.share) server.took = Date.now() - began; // else it was loaded already
  if (worked && server.failed?.model === picked) server.failed = undefined;
  if (!worked && (!died || server.before)) {
    Object.assign(server, { failed: { model: picked, at: Date.now() }, changing: false });
    if (server.before) turnTo(server, server.before);
    else server.state = "down";
    server.before = "";
  }
  await look(server);
}

// How much of the model is in, for the page. The router says so on /models/sse alone.
async function follow(server: Server, picked: string, going: NonNullable<Server["load"]>) {
  try {
    const events = await fetch(`${server.url}/models/sse`, { signal: going.stop.signal, timeout: false } as RequestInit);
    for await (const chunk of events.body ?? [])
      for (const [, event] of Buffer.from(chunk).toString().matchAll(/^data: (.+)$/gm)) {
        const { model, data } = JSON.parse(event!);
        const { stages, current, value } = data?.progress ?? {};
        if (model === picked && stages) going.share = (stages.indexOf(current) + value) / stages.length;
      }
  } catch {} // the page then shows the time alone
}

// What a lane lists: this model alone, since many a caller takes the first, and as a server with one model does.
// A caller that sees a router counts on the name it asks for.
export function listed({ list }: Server, model: string): object {
  const { status, ...entry }: Listed = list.find(({ id }) => id === model) ?? { id: model };
  return { object: "list", data: [{ object: "model", ...entry, meta: entry.meta ?? null }] };
}

// Which model a question without a body is about. It mustn't load one.
export function about(model: string, search: string): string {
  if (!model) return search;
  const query = new URLSearchParams(search);
  query.set("model", model);
  query.set("autoload", "false");
  return `?${query}`;
}

// The call under the picked model's name, since a router refuses one it doesn't know. llama-server takes the last
// of two names, so this one goes at the end, and the rest stays as it was sent, however large. Changes the headers
// of a form.
export async function under({ picked, refuses }: Server, body: ArrayBuffer, headers: Headers): Promise<ArrayBuffer | Buffer | FormData> {
  if (headers.get("content-type")?.startsWith("multipart/form-data")) {
    const form = picked && (await new Response(body, { headers }).formData().catch(() => undefined));
    if (!form) return body;
    form.set("model", picked);
    headers.delete("content-type"); // it brings its own
    return form;
  }
  const json = refuses.length ? withoutRefused(Buffer.from(body), refuses) : Buffer.from(body);
  const end = json.lastIndexOf("}");
  return picked && end > 0 ? Buffer.concat([json.subarray(0, end), Buffer.from(`,"model":${JSON.stringify(picked)}}`)]) : json;
}

// Without a thinking level that the model takes for an error, in any of the places llama-server reads one from.
function withoutRefused(json: Buffer, refuses: string[]): Buffer {
  if (!json.includes('effort"')) return json;
  try {
    const call = JSON.parse(json.toString());
    let found = false;
    for (const [part, key] of [[call, "reasoning_effort"], [call.reasoning, "effort"], [call.output_config, "effort"], [call.chat_template_kwargs, "reasoning_effort"]])
      if (refuses.includes(part?.[key])) delete part[key], (found = true);
    return found ? Buffer.from(JSON.stringify(call)) : json;
  } catch {
    return json; // the model says what's wrong with it
  }
}
