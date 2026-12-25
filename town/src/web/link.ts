// The page's line to a town on a server. It mends itself, and says when it can't.

import type { Card, Link, Live, Pace } from "../town/view.ts";
import type { Digest, Issue } from "../town/press.ts";

async function get<T>(path: string): Promise<T | null> {
  const reply = await fetch(path);
  if (reply.status === 404) return null;
  if (!reply.ok) throw new Error(`${path}: ${reply.status}`);
  return await reply.json() as T;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const reply = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return await reply.json() as T;
}

export class ServerLink implements Link {
  private ws: WebSocket | undefined;
  private wait = 700;

  open(live: (update: Live) => void, lost: (gone: boolean) => void): void {
    const dial = (): void => {
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/live`);
      this.ws = ws;
      // A page that finds the town again while out of sight isn't watching it.
      ws.onopen = () => { if (document.hidden) ws.send("away"); };
      ws.onmessage = (e) => { this.wait = 700; lost(false); live(JSON.parse(String(e.data)) as Live); };
      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = undefined;
        lost(true);
        setTimeout(() => { if (!this.ws) dial(); }, this.wait);
        this.wait = Math.min(this.wait * 1.7, 15_000);
      };
    };
    dial();
    document.addEventListener("visibilitychange", () => { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(document.hidden ? "away" : "back"); });
  }

  async card(id: string): Promise<Card> { return (await get<Card>(`/api/card/${id}`))!; }
  paper(no: number): Promise<Issue | null> { return get(`/api/paper/${no}`); }
  async papers(before: number): Promise<{ no: number; date: string; head: string }[]> { return await get(`/api/papers?before=${before}`) ?? []; }
  since(day: number): Promise<Digest | null> { return get(`/api/since/${day}`); }
  say(who: string, text: string): Promise<{ say?: string; why?: string }> { return post("/api/say", { who, text }); }
  drop(kind: string, note?: string): Promise<{ said?: string; why?: string }> { return post("/api/drop", { kind, note }); }
  async pace(pace: Pace): Promise<void> { await post("/api/pace", { pace }); }
}
