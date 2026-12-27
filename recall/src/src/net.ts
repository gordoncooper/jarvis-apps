// Fetching from the internet: http and https, public addresses only, checked again at every redirect.

import { open } from "node:fs/promises";
import { NO_ROOM, TEST_HOSTS, Unreadable, VERSION, free, noRoom, spare } from "./config.ts";

const PROXY = process.env.HTTPS_PROXY || process.env.https_proxy;
const AGENT = `Recall/${VERSION} (a private search app; reads a page once a day)`;

/** An address nobody outside could reach: this machine, the cluster, a private network. */
export function isPrivate(ip: string): boolean {
  if (ip.includes(":")) {
    const v4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(ip)?.[1];
    if (v4) return isPrivate(v4);
    const hex = /^::(?:ffff:)?([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
    if (hex) { const [a, b] = [parseInt(hex[1], 16), parseInt(hex[2], 16)]; return isPrivate(`${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`); }
    return !/^[23]/.test(ip) || /^2001:(?:0?db8|0{0,4}):/i.test(ip);
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b < 128) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19));
}

export function address(text: string): URL {
  let url: URL;
  try { url = new URL(text); } catch { throw new Unreadable("That isn't an address."); }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Unreadable("Recall reads only http and https addresses.");
  url.hash = ""; url.username = ""; url.password = "";
  return url;
}

/** The public addresses of a site, IPv4 first. One private address among them is enough to refuse it. */
async function addressesOf(url: URL): Promise<string[]> {
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (TEST_HOSTS.includes(url.host)) return [host];
  let ips = /^[\d.]+$|:/.test(host) ? [host] : [];
  if (!ips.length) try { ips = (await Bun.dns.lookup(host)).map((a) => a.address); } catch { if (!PROXY) throw new Unreadable(`There's no site called ${host}, or Recall can't reach the internet.`); }
  if (host === "localhost" || ips.some(isPrivate)) throw new Unreadable("That's an address on a private network. Recall can only read public ones.");
  return [...new Set(ips)].sort((a, b) => Number(a.includes(":")) - Number(b.includes(":")));
}

/** Asks the very address that was checked, by the site's name: asked again, a name may answer with another. */
async function ask(url: URL, init: RequestInit): Promise<Response> {
  const ips = await addressesOf(url);
  // A proxy looks names up by itself; there's one where Recall is developed, and none in a cluster.
  if (PROXY && url.protocol === "https:" && !TEST_HOSTS.includes(url.host)) return fetch(url, init);
  return firstOf(ips.slice(0, 4).map((ip) => (signal) => {
    const to = new URL(url);
    to.hostname = ip.includes(":") ? `[${ip}]` : ip;
    return fetch(to, { ...init, signal: AbortSignal.any([signal, init.signal!]), headers: { ...(init.headers as Record<string, string>), host: url.host }, tls: { serverName: url.hostname } } as RequestInit);
  }), 4000);
}

/** The first of them to answer. Each begins when the one before it failed, or has been silent for `ms` and goes on beside it. */
export function firstOf<T>(ways: ((signal: AbortSignal) => Promise<T>)[], ms: number): Promise<T> {
  return new Promise((done, fail) => {
    const stops = ways.map(() => new AbortController());
    let next = 0, open = 0, timer: Timer;
    const begin = () => {
      clearTimeout(timer);
      if (next >= ways.length) return;
      const i = next++;
      open++;
      timer = setTimeout(begin, ms);
      ways[i](stops[i].signal).then((answer) => { next = ways.length; clearTimeout(timer); stops.forEach((s, n) => n !== i && s.abort()); done(answer); }, (error) => { open--; if (next < ways.length) begin(); else if (!open) fail(error); });
    };
    begin();
  });
}

/** A part of an address as people read it, or as it is where it's written in nothing known. */
export const decoded = (part: string): string => { try { return decodeURIComponent(part); } catch { return part; } };

/** Writes what comes to a file, at most `most` bytes of it. */
export async function save(path: string, body: AsyncIterable<Uint8Array>, most: number, heard?: (part: Uint8Array) => void): Promise<number> {
  let bytes = 0;
  try {
    const file = await open(path, "w");
    try {
      for await (const part of body) {
        if ((bytes += part.length) > most) throw new Unreadable(`It's bigger than ${Math.round(most / 1048576)} MB, which is more than Recall takes.`);
        heard?.(part);
        if (free() < spare()) throw new Unreadable(NO_ROOM);
        await file.appendFile(part);
      }
    } finally { await file.close(); }
  } catch (error) { throw noRoom(error) ? new Unreadable(NO_ROOM) : error; }
  return bytes;
}

export type Fetched = { status: number; headers: Headers; url: string; bytes: number };

/** Fetches to a file, at most `most` bytes, within `ms`. The body is kept packed: the child unpacks it, within its limits. */
export async function fetchTo(path: string, start: string, opts: { most: number; ms: number; signal: AbortSignal; headers?: Record<string, string>; onRedirect?: (to: URL) => boolean }): Promise<Fetched> {
  let url = address(start);
  // A site has 20 seconds to begin its answer, and `ms` to finish it. Without the env's internet grant none begins.
  const stop = new AbortController(), all = setTimeout(() => stop.abort(), opts.ms), { signal } = stop;
  opts.signal.addEventListener("abort", () => stop.abort(), { once: true });
  let begun = false;
  try {
    for (let hop = 0; hop <= 6; hop++) {
      begun = false;
      const quiet = setTimeout(() => stop.abort(), 20_000);
      const res = await ask(url, { redirect: "manual", signal, decompress: false, headers: { "user-agent": AGENT, "accept-encoding": "gzip", accept: "text/html,application/xhtml+xml,text/*;q=0.9,application/pdf;q=0.8,*/*;q=0.5", ...opts.headers } } as RequestInit).finally(() => clearTimeout(quiet));
      begun = true;
      const to = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && res.status !== 304 && to) {
        await res.body?.cancel();
        url = address(new URL(to, url).href);
        if (opts.onRedirect && !opts.onRedirect(url)) return { status: 304, headers: res.headers, url: url.href, bytes: 0 };
        continue;
      }
      let bytes = 0;
      if (res.status === 200 && res.body) bytes = await save(path, res.body as unknown as AsyncIterable<Uint8Array>, opts.most);
      else await res.body?.cancel();
      return { status: res.status, headers: res.headers, url: url.href, bytes };
    }
  } catch (error) {
    if (error instanceof Unreadable) throw error;
    if (signal.aborted) throw new Unreadable(begun ? `The site didn't finish answering in ${Math.round(opts.ms / 1000)} seconds.` : "The site doesn't answer. If none does, this app has no way out to the internet: its env hasn't granted it.");
    throw new Unreadable("The site couldn't be reached, or broke off half way.");
  } finally { clearTimeout(all); }
  throw new Unreadable("The address keeps sending Recall on to another one.");
}

/** Why a site said no, in words. */
export function refused(status: number, headers: Headers): string {
  if (status === 404 || status === 410) return "There's nothing at that address (404).";
  if (status === 401 || status === 403) return `The site won't let Recall read it (${status}).`;
  if (status === 429) return "The site is asking Recall to wait (429).";
  if (status >= 500) return `The site is having trouble (${status}).`;
  return `The site answered with ${status}${headers.get("location") ? " and nowhere to go" : ""}.`;
}
