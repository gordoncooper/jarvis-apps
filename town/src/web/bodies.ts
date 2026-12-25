// Where everyone is on screen, between one word from the town and the next: people on foot are
// placed along their way by the town's clock, and small steps are eased.

import { IDS } from "../town/folk.ts";
import { PLACE, WORK_AT, height, type PlaceId } from "../town/map.ts";
import type { Seen, SeenTalk } from "../town/view.ts";
import type { Body, Sky } from "./scene/contract.ts";

const inFootprint = (place: PlaceId, x: number, z: number): boolean => {
  const p = PLACE[place];
  if (p.open) return false;
  const c = Math.cos(p.face);
  const s = Math.sin(p.face);
  const dx = x - p.x;
  const dz = z - p.z;
  return Math.abs(dx * c - dz * s) < p.w / 2 + 0.15 && Math.abs(dx * s + dz * c) < p.d / 2 + 0.15;
};

const turnTo = (from: number, to: number, by: number): number => {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return Math.abs(gap) < by ? to : from + Math.sign(gap) * by;
};

export class Bodies {
  readonly list: Body[] = IDS.map((id) => ({ id, x: 0, z: 0, face: 0, pose: "stand", speed: 0, inside: null, talking: false, mood: 0, umbrella: false, lantern: false }));
  private readonly by = new Map(this.list.map((b) => [b.id, b]));
  private readonly placed = new Set<string>();

  of(id: string): Body { return this.by.get(id)!; }

  update(dt: number, t: number, rate: number, people: Record<string, Seen>, talks: readonly SeenTalk[], sky: Sky): void {
    const dark = sky.minute < 320 || sky.minute > 1180;
    for (const b of this.list) {
      const s = people[b.id];
      if (!s) continue;
      let x = s.x;
      let z = s.z;
      let face = s.face;
      let speed = 0;
      let inside: PlaceId | null = s.inside ? s.place : null;
      const go = s.go;
      if (go) {
        const part = Math.min(1, Math.max(0, (t - go.t0) / Math.max(0.01, go.t1 - go.t0)));
        let len = 0;
        for (let i = 1; i < go.pts.length; i++) len += Math.hypot(go.pts[i]![0] - go.pts[i - 1]![0], go.pts[i]![1] - go.pts[i - 1]![1]);
        let left = part * len;
        for (let i = 1; i < go.pts.length; i++) {
          const [ax, az] = go.pts[i - 1]!;
          const [bx, bz] = go.pts[i]!;
          const step = Math.hypot(bx - ax, bz - az);
          if (left > step && i < go.pts.length - 1) { left -= step; continue; }
          const k = Math.min(1, left / (step || 1));
          x = ax + (bx - ax) * k;
          z = az + (bz - az) * k;
          face = Math.atan2(bx - ax, bz - az);
          break;
        }
        if (part >= 1) face = go.face; else speed = Math.min(3.4, (len / Math.max(1, go.t1 - go.t0)) * rate);
        inside = inFootprint(s.place, x, z) ? s.place : inFootprint(go.place, x, z) ? go.place : null;
      }
      if (!this.placed.has(b.id)) { this.placed.add(b.id); b.x = x; b.z = z; b.face = face; }
      const gap = Math.hypot(x - b.x, z - b.z);
      if (gap > 5) { b.x = x; b.z = z; } else if (gap > 0.02) {
        // Catching up a step or two is walking as well.
        const by = Math.min(gap, Math.max(speed * 1.6, 1.5, gap * 1.5) * dt);
        if (!go && gap > 0.12) { speed = 1.3; face = Math.atan2(x - b.x, z - b.z); }
        b.x += ((x - b.x) / gap) * by;
        b.z += ((z - b.z) / gap) * by;
      }
      b.face = turnTo(b.face, face, dt * 7);
      b.speed = speed;
      b.inside = inside;
      b.pose = speed > 0 && s.pose !== "swim" ? "stand" : s.pose;
      b.mood = Math.max(-1, Math.min(1, s.mood / 45));
      b.umbrella = !inside && sky.rain > 0.3 && (speed > 0 || s.kind !== "work") && s.pose !== "swim";
      b.lantern = !inside && dark && !b.umbrella && s.kind !== "sleep" && s.pose !== "swim";
      b.talking = false;
    }
    for (const k of talks) { const line = lineAt(k, t); if (line) { const b = this.by.get(line.who); if (b) b.talking = true; } }
  }
}

/** The line being said at this minute, if any. */
export function lineAt(k: SeenTalk, t: number): SeenTalk["lines"][number] | undefined {
  let now: SeenTalk["lines"][number] | undefined;
  for (const line of k.lines) if (line.at <= t) now = line;
  return now && t - now.at < 1.25 && t < k.t1 + 0.4 ? now : undefined;
}

export const workAt = WORK_AT;
export const groundAt = height;
