// Builds. Each is a job on the server, so closing the page loses nothing: it waits its turn, is
// planned, written, and then tried by a browser that plays it hidden. What fails goes back to the
// model, up to three times. A restart picks every unfinished job up again.
import { inspect, type Problem } from "./inspect.ts";
import { kit } from "./kit.ts";
import { Away, Late, TooLong, type Answer, type Heard, type Model } from "./model.ts";
import {
  applyEdits,
  askChangedPlan,
  askGame,
  askMend,
  askPlan,
  insist,
  PLAN,
  readPlan,
  starts,
  tokens,
  weigh,
  type Plan,
} from "./prompt.ts";
import type { Job, Reel, Store, Stroke } from "./store.ts";

export const MENDS = 3;
/** How often in a row the model server may take one order and let go of it. Its words may be what brings the server down, for
 *  every other app too, so after that it's given up. */
const FALLS = 3;
const LEASE = 30_000,
  FIRST_CALL = 12_000,
  WHOLE = 12 * 3_600_000; // for all the answers one order needs, the wait in a busy lane in front of the model included
/** The part of a device's id that others may see. The rest is what lets it stop its own builds and take its own games down. */
export const openly = (device: string) => device.slice(0, 8);
export const live = (j: Job) => !["ready", "failed", "stopped"].includes(j.state);
const needsModel = (j: Job) => ["queued", "thinking", "writing", "mending"].includes(j.state);
export const newId = (n = 6) =>
  [...crypto.getRandomValues(new Uint8Array(n))].map((b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");

export type Told = (event: string, data: unknown) => void;
export type Report = { lease: string; ok: boolean; problems: Problem[]; reel?: (Reel & { picture: Uint8Array }) | null };

export function openJobs(store: Store, model: Model, tell: Told, waits = { away: 15_000, first: FIRST_CALL, lease: LEASE, whole: WHOLE }) {
  const jobs = new Map(store.jobs().map((j) => [j.id, j]));
  const codeOf = (id: string | null) => (id ? store.source(id)?.code : undefined);
  for (const j of jobs.values()) if (live(j)) j.original ??= codeOf(j.parent); // one ordered before 0.2.0 has none yet
  for (const j of jobs.values())
    if (["thinking", "writing"].includes(j.state)) {
      j.state = j.code ? "mending" : "queued";
      store.saveJob(j);
    }
  /** What only matters while it happens: the text so far, who is trying it, when the model last spoke, when a dropped one may go
   *  again, how much the model holds, where only a refusal said so, and whether it's written without example games. */
  type Now = {
    text: string;
    heard: number;
    reading: number | null;
    lease: string | null;
    leased: number;
    lost: number;
    rest: number;
    room: number;
    bare: boolean;
    stop: AbortController | null;
  };
  const now = new Map<string, Now>(),
    at = (id: string) => {
      let n = now.get(id);
      if (!n)
        now.set(
          id,
          (n = { text: "", heard: 0, reading: null, lease: null, leased: 0, lost: 0, rest: 0, room: Infinity, bare: false, stop: null }),
        );
      return n;
    };
  let closed = false,
    away = false, // nobody can be asked: every order waits for the same thing
    stamp = 0; // counts up with every telling, so a page can drop news that arrives late

  const line = () =>
    [...jobs.values()].filter(needsModel).sort((a, b) => Number(b.state === "mending") - Number(a.state === "mending") || a.made - b.made);
  const place = (j: Job) => {
    const l = line(),
      busy = l.find((x) => at(x.id).stop);
    const order = busy ? [busy, ...l.filter((x) => x !== busy)] : l;
    return order.indexOf(j) + 1;
  };
  const show = (j: Job) => {
    const n = at(j.id),
      i = needsModel(j) ? place(j) : 0;
    return {
      id: j.id,
      kind: j.kind,
      request: j.request,
      parent: j.parent,
      maker: j.maker,
      device: openly(j.device),
      state: j.state,
      mends: j.mends,
      made: j.made,
      began: j.began,
      ended: j.ended,
      stage: j.stage,
      plan: j.plan,
      trouble: j.trouble,
      game: j.game,
      plate: j.plate,
      note: !needsModel(j) ? null : away ? "away" : n.rest > Date.now() ? "dropped" : null,
      stamp: (stamp = Math.max(stamp + 1, Date.now())),
      place: i,
      line: i ? line().length : 0,
      heard: n.heard || null,
      reading: n.reading,
      tried: !!n.lease && Date.now() - n.leased < waits.lease,
    };
  };
  const save = (j: Job) => {
    jobs.set(j.id, j);
    store.saveJob(j);
    tell("job", show(j));
  };
  const out = (is: boolean) => {
    if (away === is) return;
    away = is;
    for (const o of line()) tell("job", show(o));
  };
  // The words are passed on in small bundles, a few a second, and always before the news that they're finished.
  let owed = new Map<string, string>();
  const flush = () => {
    for (const [id, add] of owed) tell("text", { id, add });
    owed = new Map();
  };
  const post = setInterval(flush, 120);
  post.unref();
  const go = (j: Job, state: Job["state"], more: Partial<Job> = {}) => {
    flush();
    Object.assign(j, { state, stage: Date.now() }, more);
    if (!live(j)) {
      j.ended = Date.now();
      at(j.id).text = "";
    }
    save(j);
    if (state === "ready" || state === "failed" || state === "stopped" || state === "trying") for (const o of line()) tell("job", show(o));
  };

  const hearing = (j: Job) => (h: Heard) => {
    const n = at(j.id),
      first = !n.heard || Date.now() - n.heard > 4000;
    n.heard = Date.now();
    if (h.reading !== undefined) {
      n.reading = h.reading;
      return tell("job", show(j));
    }
    n.reading = null;
    if (h.text && j.state !== "thinking") {
      n.text += h.text;
      owed.set(j.id, (owed.get(j.id) ?? "") + h.text);
    }
    if (first) tell("job", show(j));
  };
  const roomFor = (j: Job) => Math.min(model.room, at(j.id).room);
  const say = async (
    j: Job,
    messages: Parameters<Model["ask"]>[0]["messages"],
    heat: number,
    o: { schema?: object; max?: number; think?: boolean } = {},
  ) => {
    const n = at(j.id);
    Object.assign(n, { text: "", heard: 0, reading: null });
    tell("job", show(j));
    const left = roomFor(j) - weigh(messages) - 64,
      max = Math.max(1200, Math.min(o.max ?? 14_000, left)),
      from = Date.now();
    try {
      const a = await model.ask({
        messages,
        heat,
        max,
        schema: o.schema,
        think: o.think,
        hear: hearing(j),
        signal: n.stop!.signal,
        within: Math.max(1, waits.whole - j.spent),
      });
      return { ...a, short: a.cut && tokens(a.used) < max / 2 };
    } finally {
      j.spent += Date.now() - from;
    }
  };

  const unwritten = (problems: Problem[]) => problems.some((p) => starts.includes(p.kind));
  /** Look at what the model wrote. Good enough goes to a browser; the rest goes back. */
  const judge = (j: Job, answer: string, cut: boolean) => {
    const seen = inspect(answer);
    if (cut && !seen.problems.length) cut = false;
    const problems = cut
      ? [
          {
            kind: "cut",
            message: `The answer was cut off before the file was finished. Write it again, whole, in under ${j.mends ? 130 : 180} lines.`,
          },
        ]
      : seen.problems;
    if (j.kind !== "mend" || !unwritten(problems)) j.code = seen.code; // a repair keeps the game it's for
    if (problems.length) return trouble(j, problems);
    at(j.id).lost = 0;
    go(j, "trying");
  };
  const trouble = (j: Job, problems: Problem[]) => {
    j.trouble = [...j.trouble, { round: j.mends, problems: problems.slice(0, 6) }];
    at(j.id).lease = null;
    if (j.mends >= MENDS) return go(j, "failed");
    j.mends++;
    go(j, "mending");
  };

  const work = async (j: Job) => {
    const parent = j.original;
    j.began ??= Date.now();
    const last: Problem[] = j.trouble.at(-1)?.problems ?? [];
    // A file that never got finished isn't mended, it's written again. A repair starts over from the game that broke.
    if (j.state === "mending" && j.code && (j.kind === "mend" || !unwritten(last))) {
      const why: Problem[] = j.trouble.findLast((t) => !unwritten(t.problems)).problems;
      const a = await say(j, askMend(j.code, why, j.mends, j.plan), 0.3, { think: j.mends > 1 }),
        fixed = applyEdits(j.code, a.text);
      if (fixed) return judge(j, "```js\n" + fixed + "\n```", false);
      if (/<{5,}/.test(a.text)) {
        // the changes don't fit the file: ask for all of it
        const b = await say(j, askMend(j.code, why, MENDS, j.plan), 0.3);
        return judge(j, b.text, b.cut);
      }
      return judge(j, a.text, a.cut);
    }
    if (!j.plan && !j.unplanned) {
      go(j, "thinking");
      const ask = parent ? askChangedPlan(j.request, parent) : askPlan(j.request),
        read = (a: Answer) => readPlan(a.text, j.request, kit.near.bind(kit));
      // A model that won't stop thinking, or won't hold to a schema, gets one more try with room to do so.
      j.plan = read(await say(j, ask, 0.8, { schema: PLAN, max: 1500 })) ?? read(await say(j, insist(ask), 0.8, { max: 6000 }));
      j.unplanned = !j.plan;
    }
    go(j, "writing");
    const write = (room: number) => askGame(j.request, j.plan as Plan | null, room, parent, last[0]?.message),
      n = at(j.id);
    let a = await say(j, write(n.bare ? 0 : roomFor(j)), 0.6);
    if (a.short && !n.bare) {
      // It stopped with less than half of what it was given: the model may hold less than it says. The example games make way.
      n.bare = true;
      a = await say(j, write(0), 0.6);
    }
    judge(j, a.text, a.cut);
  };

  let turning = false,
    again: ReturnType<typeof setTimeout> | undefined;
  const later = (ms: number) => {
    clearTimeout(again);
    again = setTimeout(turn, ms);
    again.unref?.();
  };
  const giveUp = (j: Job, message: string, kind = "model") => {
    j.trouble = [...j.trouble, { round: j.mends, problems: [{ kind, message }] }];
    go(j, "failed");
  };
  const turn = async () => {
    // one at a time: the model has one pair of hands
    if (turning || closed) return;
    turning = true;
    try {
      while (!closed && line().length) {
        if (!(await model.look(true))) {
          out(true);
          return later(waits.away);
        }
        out(false);
        const now_ = Date.now(),
          j = line().find((o) => at(o.id).rest <= now_);
        if (!j) return later(Math.max(1, Math.min(...line().map((o) => at(o.id).rest)) - now_));
        const n = at(j.id),
          was = j.state;
        n.stop = new AbortController();
        try {
          await work(j);
          j.falls = 0;
        } catch (e) {
          if (closed) return;
          if (!live(j)) continue; // stopped by its maker
          const why = String((e as Error).message ?? e).slice(0, 300);
          if (e instanceof TooLong) {
            // Ask again at once, with what fits. Refused once more, there was nothing left to leave out.
            if (e.room >= n.room) giveUp(j, why, "room");
            n.room = e.room;
          } else if (e instanceof Late) giveUp(j, why);
          else if (e instanceof Away && e.dropped && ++j.falls > FALLS) giveUp(j, `the model server let go of it ${j.falls} times: ${why}`);
          else if (e instanceof Away) {
            j.state = was === "mending" ? "mending" : "queued";
            n.text = "";
            if (e.dropped) n.rest = Date.now() + waits.away * 2 ** (j.falls - 1); // the others go on meanwhile
            save(j);
            if (e.dropped) continue;
            out(true);
            return later(waits.away);
          } else {
            console.error(`build ${j.id}:`, e);
            trouble(j, [{ kind: "model", message: why }]);
          }
        } finally {
          n.stop = null;
        }
      }
    } catch (e) {
      console.error("the records can't be written:", e); // a full disk, say: try again later, and let people go on playing
      later(waits.away);
    } finally {
      turning = false;
    }
  };

  const api = {
    show,
    turn,
    all: () =>
      [...jobs.values()]
        .filter((j) => live(j) || Date.now() - (j.ended ?? 0) < 24 * 3_600_000)
        .sort((a, b) => a.made - b.made)
        .map(show),
    get: (id: string) => jobs.get(id) ?? null,
    text: (id: string) => now.get(id)?.text || jobs.get(id)?.code || "",
    add: (o: {
      kind: Job["kind"];
      request: string;
      parent: string | null;
      maker: string;
      device: string;
      broke?: Problem;
    }): Job | "full" | "yours" => {
      const open = [...jobs.values()].filter(live);
      if (open.length >= 12) return "full";
      if (open.filter((j) => j.device === o.device).length >= 4) return "yours";
      const { broke, ...rest } = o,
        j: Job = {
          ...rest,
          original: codeOf(o.parent),
          id: newId(8),
          state: "queued",
          mends: 0,
          made: Date.now(),
          began: null,
          ended: null,
          stage: Date.now(),
          plan: null,
          unplanned: false,
          code: null,
          trouble: [],
          game: null,
          plate: null,
          falls: 0,
          spent: 0,
        };
      if (broke && o.parent) Object.assign(j, { state: "mending", mends: 1, code: j.original, trouble: [{ round: 0, problems: [broke] }] }); // it broke in someone's hands
      save(j);
      turn();
      return j;
    },
    stop: (j: Job) => {
      if (!live(j)) return;
      go(j, "stopped");
      at(j.id).stop?.abort();
    },
    plate: (j: Job, strokes: Stroke[]) => {
      j.plate = strokes;
      save(j);
      if (j.game) store.db.query("UPDATE games SET plate = ? WHERE id = ?").run(JSON.stringify(strokes), j.game);
    },
    /** Hand the finished file to one browser to play. The maker's own goes first; if it's gone, any open arcade will do. */
    claim: (j: Job, device: string): string | null => {
      const n = at(j.id),
        t = Date.now();
      if (j.state !== "trying" || (n.lease && t - n.leased < waits.lease)) return null;
      if (device !== j.device && t - j.stage < waits.first) return null;
      if (n.lease && ++n.lost >= 3) {
        trouble(j, [
          {
            kind: "stuck",
            message: "The game froze the browser it was tried in. Look for a loop that never ends or a list that grows without limit.",
          },
        ]);
        turn();
        return null;
      } // three browsers never came back
      n.lease = newId(12);
      n.leased = t;
      tell("job", show(j));
      return n.lease;
    },
    alive: (j: Job, lease: string) => {
      const n = at(j.id);
      if (n.lease !== lease) return false;
      n.leased = Date.now();
      return true;
    },
    report: (j: Job, r: Report): boolean => {
      const n = at(j.id);
      if (j.state !== "trying" || n.lease !== r.lease) return false;
      n.lease = null;
      n.leased = 0;
      if (!r.ok) {
        trouble(j, r.problems.length ? r.problems : [{ kind: "crash", message: "The game didn't start." }]);
        turn();
        return true;
      }
      const s = inspect(j.code!).settings,
        id = newId(),
        taken = new Set(store.games().map((g) => g.title)),
        plain = s.title === "Untitled" ? (j.plan?.title ?? s.title) : s.title;
      let title = plain;
      for (let n = 2; taken.has(title); n++) title = `${plain} ${n}`;
      store.addGame({
        id,
        title,
        how: s.how || j.plan?.how || "",
        view: s.view,
        controls: s.controls,
        colors: s.colors,
        maker: j.maker,
        device: j.device,
        parent: j.parent,
        request: j.request,
        code: j.code!,
        made: Date.now(),
        house: false,
        reel: r.reel ? { w: r.reel.w, h: r.reel.h, frames: r.reel.frames, cols: r.reel.cols } : null,
        picture: r.reel?.picture ?? null,
        plate: j.plate,
        secs: Math.round((Date.now() - (j.began ?? j.made)) / 1000),
      });
      go(j, "ready", { game: id });
      tell("shelf", { game: id });
      return true;
    },
    close: () => {
      closed = true;
      clearInterval(post);
      clearTimeout(again);
      for (const n of now.values()) n.stop?.abort();
    },
  };
  setTimeout(turn, 0);
  return api;
}
export type Jobs = ReturnType<typeof openJobs>;
