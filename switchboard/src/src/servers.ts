// The model servers: whether each can take a call, which model it runs, and a change of it. A server is
// llama-server with one model, or llama-server as a router, which lists several and has one of them loaded.

import { type Call, fill, stopJobs } from "./queue.ts";

const LOOK_MS = Number(process.env.LOOK_MS ?? 5_000);
const RETRY_MS = Number(process.env.RETRY_MS ?? 30_000);

type Listed = { id: string; status?: { value: string; preset?: string } };

export class Server {
  // ready: it takes calls. loading: its router has the picked model on the way, and calls wait for that.
  // starting: it says "not now", as it loads the one model it has. down: no answer, or no model it can load.
  state: "ready" | "loading" | "starting" | "down" = "down";
  slots = 1;
  running: Call[] = []; // the newest last
  kept: Timer[] = []; // one for each slot kept for the next chat
  missed = 0; // looks in a row that got no answer
  speeds: number[] = []; // of its latest answers, in tokens a second
  waits: number[] = []; // from a chat's arrival to its first word, in ms

  model = ""; // the name of the one that answers, or will
  refuses: string[] = []; // the thinking levels it takes for an error
  list: Listed[] = []; // what a router can load; empty for a server with one model
  picked = ""; // from the list: every call here goes out under this name
  before = ""; // the pick before it, which worked: the way back
  since = 0; // when it began to load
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
  const ask = (path: string) => fetch(server.url + path, { signal: AbortSignal.timeout(LOOK_MS) });
  const read = (path: string): Promise<any> => ask(path).then((res) => res.json()).catch(() => undefined);
  try {
    const { status } = await ask("/health");
    server.missed = 0;
    if (status === 503) server.state = "starting";
    else await lookCloser(server, read);
  } catch {
    server.state = "down";
    // A machine that loses power closes no connection, and its calls would hold their slots for good.
    if (++server.missed >= 3) for (const { stop } of [...server.running.map((call) => call.turn), ...(server.load ? [server.load] : [])]) stop.abort("it stopped answering");
  }
  fill();
}

async function lookCloser(server: Server, read: (path: string) => Promise<any>) {
  let props = await read("/props");
  const list: Listed[] | undefined = props?.role === "router" ? (await read("/v1/models"))?.data : props ? [] : server.list;
  if (!list) return; // no answer yet: it stays as it was
  server.list = list;
  if (!list.length) {
    server.picked = "";
    server.state = "ready";
  } else {
    // At first, and when the env's list no longer has it: the one the router loads by itself.
    if (!list.some(({ id }) => id === server.picked)) {
      server.picked = (list.find(({ status }) => /^load-on-startup = (true|1|on|enabled)$/m.test(status?.preset ?? "")) ?? list.find(({ status }) => status?.value !== "unloaded") ?? list[0]!).id;
      server.before = "";
    }
    const { picked } = server;
    const status = list.find(({ id }) => id === picked)!.status?.value;
    props = status === "loaded" ? await read(`/props${about(server, "")}`) : undefined;
    if (picked !== server.picked) return; // someone picked another meanwhile
    if (props?.total_slots || status === "sleeping") server.state = "ready";
    else if (server.failed?.model !== picked || Date.now() > server.failed.at + RETRY_MS) loading(server);
  }
  if (!props) return;
  server.model = server.picked || (props.model_alias ?? "");
  server.slots = props.total_slots ?? 1;
  server.refuses = props.chat_template_caps?.reasoning_effort_rejected ?? [];
}

function loading(server: Server) {
  if (server.state !== "loading") server.since = Date.now();
  server.state = "loading";
}

// Nothing more goes to a server that lost a call, until a look finds it well. A router whose model died is still
// there, and loads it again.
export function lost(server: Server, gone: boolean) {
  if (server.list.length && !gone) loading(server);
  else server.state = "down";
  look(server);
}

// A person picks another model: background work gives way, the answers on the line end, and fill() has it loaded.
export function pick(server: Server, model: string) {
  if (model === server.picked) return;
  const worked = server.state === "ready" ? server.picked : server.before;
  server.load?.stop.abort();
  Object.assign(server, { picked: model, model, before: worked === model ? "" : worked, load: undefined, failed: undefined, state: "loading", since: Date.now() });
  stopJobs(server);
  fill();
}

// Asked anything about a model, a router loads it first, and unloads the one before. If it can't, the pick goes
// back. So it does when the server dies of it: that may be a model too large for the machine, which would kill it
// again and again.
export async function load(server: Server) {
  const { picked } = server;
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
  if (worked && server.failed?.model === picked) server.failed = undefined;
  if (!worked && (!died || server.before)) {
    server.failed = { model: picked, at: Date.now() };
    if (server.before) Object.assign(server, { picked: server.before, model: server.before, before: "" });
    else server.state = "down";
  }
  await look(server);
}

// How much of the model is in, for the page. The router says so on /models/sse alone.
async function follow(server: Server, picked: string, going: NonNullable<Server["load"]>) {
  try {
    const events = await fetch(`${server.url}/models/sse`, { signal: going.stop.signal, timeout: false } as RequestInit);
    for await (const chunk of events.body as any)
      for (const [, event] of Buffer.from(chunk).toString().matchAll(/^data: (.+)$/gm)) {
        const { model, data } = JSON.parse(event!);
        const { stages, current, value } = data?.progress ?? {};
        if (model === picked && stages) going.share = (stages.indexOf(current) + value) / stages.length;
      }
  } catch {} // the page then shows the time alone
}

// Which model a question without a body is about. It mustn't load one.
export function about(server: Server, search: string): string {
  if (!server.picked) return search;
  const query = new URLSearchParams(search);
  query.set("model", server.picked);
  query.set("autoload", "false");
  return `?${query}`;
}

// The call under the picked model's name, since a router refuses one it doesn't know, and without a thinking level
// that the model refuses. One that has neither stays as it was sent. Changes the headers of a form.
export async function under(server: Server, body: ArrayBuffer, headers: Headers): Promise<ArrayBuffer | string | FormData> {
  const { picked, refuses } = server;
  if (!picked && !refuses.length) return body;
  try {
    if (headers.get("content-type")?.startsWith("multipart/form-data")) {
      const form = await new Response(body, { headers }).formData();
      if (picked) form.set("model", picked);
      headers.delete("content-type"); // the new form brings its own
      return form;
    }
    const call = JSON.parse(Buffer.from(body).toString());
    let changed = false;
    if (picked && call.model !== picked) (call.model = picked), (changed = true);
    for (const [part, key] of [[call, "reasoning_effort"], [call.reasoning, "effort"], [call.output_config, "effort"], [call.chat_template_kwargs, "reasoning_effort"]])
      if (refuses.includes(part?.[key])) delete part[key], (changed = true);
    return changed ? JSON.stringify(call) : body;
  } catch {
    return body; // not what it says it is: the model says what's wrong with it
  }
}
