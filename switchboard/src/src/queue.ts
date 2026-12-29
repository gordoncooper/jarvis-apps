// The queue: who waits, who runs, and who gives way, by the rules in README.md.

import { load, lost, type Server, servers } from "./servers.ts";

const KEEP_MS = Number(process.env.KEEP_MS ?? 5_000);

export type Lane = "chat" | "background" | "second";

// One go at an answer. A job that gave way gets another, and so does a call whose server went away.
export class Turn {
  server?: Server; // once it runs
  started = 0; // 0 while it waits
  firstToken = 0;
  tokens = 0;
  begun = false; // a chat's caller has read some of it
  tail = ""; // the end of the answer, where the model puts its own count
  begins = Promise.withResolvers<void>();
  stop = new AbortController();
}

export class Call {
  static last = 0;
  id = ++Call.last;
  arrived = Date.now();
  gaveWay = 0;
  dropped = 0; // how often a server took it and gave no answer
  streams = false;
  over = false;
  turn = new Turn();
  constructor(
    readonly lane: Lane,
    readonly client: string,
    readonly address: string,
    readonly path: string,
    public bytes: number,
  ) {}
}

// Each in the order the calls came. Chats have one line for both servers.
export const waiting: Record<Lane, Call[]> = { chat: [], background: [], second: [] };
export const room = { held: 0 }; // the bytes of every call here
export let heldUntil = 0; // when a person lets background work run again

// What each lane has used since Switchboard started.
const used = () => ({ answered: 0, hungUp: 0, gaveWay: 0, turnedAway: 0, tokens: 0, busyMs: 0, lostMs: 0 });
export const use: Record<Lane, ReturnType<typeof used>> = { chat: used(), background: used(), second: used() };

export const isAway = ({ state }: Server) => state === "down" || state === "starting";

// Chats go to the first server that's ready, or else to one that will be. With neither, they go out all the same,
// and are told so at once.
export const forChats = () => servers.find(({ state }) => state === "ready") ?? servers.find(({ state }) => state === "loading") ?? servers[0]!;

export function join(call: Call) {
  lineUp(call);
  fill();
}

// One that comes back has its old place.
function lineUp(call: Call) {
  const line = waiting[call.lane];
  const next = line.findIndex(({ id }) => id > call.id);
  line.splice(next < 0 ? line.length : next, 0, call);
}

export function fill() {
  for (const server of servers) fillOne(server);
}

function fillOne(server: Server) {
  if (server.state === "loading") {
    // The router would let the answers end by itself, but a call that came in between could have it swap back.
    if (!server.running.length && !server.load) load(server);
    return;
  }
  for (;;) {
    const chat = server === forChats() ? waiting.chat[0] : undefined;
    // With one server alone, a job is told at once that it's away. With two it waits.
    const job = Date.now() < heldUntil || (isAway(server) && servers.length > 1) ? undefined : waiting[server.lane][0];
    const call = chat ?? job;
    if (!call) return;
    if (server.running.length + (chat ? 0 : server.kept.length) < server.slots) {
      waiting[call.lane].shift();
      if (chat) clearTimeout(server.kept.shift());
      server.running.push(call);
      Object.assign(call.turn, { server, started: Date.now() });
      call.turn.begins.resolve();
      continue;
    }
    const last = chat && server.running.findLast(({ lane }) => lane !== "chat");
    if (!last) return;
    giveWay(last);
  }
}

export function giveWay(job: Call) {
  const { turn } = job;
  use[job.lane].gaveWay++;
  use[job.lane].lostMs += Date.now() - turn.started;
  job.gaveWay++;
  goBack(job);
  turn.stop.abort("gave way");
}

function goBack(call: Call) {
  takeOut(call);
  call.turn = new Turn();
  lineUp(call);
}

// After a go that failed: true if the call is in line for another. One server alone, with one model, leaves the call
// to its caller. So do an answer that has begun, which is never sent twice, and a second failure: it may be this
// very call that brings the model down.
export function again(call: Call, turn: Turn, gone: boolean): boolean {
  if (call.turn !== turn) return true; // it gave way, and is in line already
  const { server } = turn;
  if (call.over || !server || (servers.length === 1 && !server.list.length)) return false;
  lost(server, gone);
  if ((call.lane === "chat" && turn.begun) || (!gone && ++call.dropped > 1)) return false;
  if (call.lane === "chat" ? isAway(forChats()) : servers.length === 1 && gone) return false;
  goBack(call);
  fill();
  return true;
}

// The call is over: answered, failed or hung up. False if it was over already.
export function leave(call: Call): boolean {
  room.held -= call.bytes;
  call.bytes = 0;
  if (call.over) return false;
  call.over = true;
  if (call.lane === "chat" && call.turn.server) keepSlot(call.turn.server);
  const wasHere = takeOut(call);
  call.turn.stop.abort();
  call.turn.begins.resolve(); // if it still waits, it goes on, and finds itself stopped
  fill();
  return wasHere;
}

function keepSlot(server: Server) {
  const timer = setTimeout(() => {
    server.kept.splice(server.kept.indexOf(timer), 1);
    fill();
  }, KEEP_MS);
  server.kept.push(timer);
}

// False if its caller was still sending it.
function takeOut(call: Call): boolean {
  const { server, started } = call.turn;
  const line = server ? server.running : waiting[call.lane];
  const at = line.indexOf(call);
  if (at < 0) return false;
  line.splice(at, 1);
  if (server) use[call.lane].busyMs += Date.now() - started;
  return true;
}

export function stopJobs(server: Server) {
  for (const call of [...server.running]) if (call.lane !== "chat") giveWay(call);
}

let release: Timer;

// Until then, only chats run. A time that's past lets the background go on.
export function hold(until: number) {
  heldUntil = until;
  clearTimeout(release);
  if (until > Date.now()) {
    release = setTimeout(fill, until - Date.now() + 1);
    servers.forEach(stopJobs);
  }
  fill();
}
