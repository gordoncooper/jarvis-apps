// The day's light: where the sun or moon stands, which edition is on the press, what the season has done,
// and a small map of lamplight on the ground that the final pass cuts the night out of.

import { DataTexture, LinearFilter, RGFormat, UnsignedByteType, Vector3 } from "three";
import { height } from "../../../town/map.ts";
import type { Sky } from "../contract.ts";
import { BOUNDS } from "./ground.ts";
import type { Glow } from "./kit.ts";
import type { Shared } from "./glsl.ts";

const step = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

export interface Hour { dawn: number; noon: number; dusk: number; night: number; grey: number; up: number }
export const newHour = (): Hour => ({ dawn: 0, noon: 1, dusk: 0, night: 0, grey: 0, up: 1 });

const MOON = new Vector3(-0.42, 0.74, 0.52).normalize();
const sun = new Vector3();

/** Reads the clock and the sky into the shared uniforms and the edition weights. */
export function readSky(sky: Sky, u: Shared, h: Hour): void {
  const s = ((sky.season % 4) + 4) % 4;
  // Long days in summer, short in winter: half a day's length either side of a late noon.
  const summer = Math.cos(((s - 1) / 4) * Math.PI * 2);
  const half = 380 + 95 * summer;
  const noon = 765;
  const t = (sky.minute - noon) / half;
  const high = Math.cos(Math.max(-1.6, Math.min(1.6, t)) * Math.PI * 0.5);
  h.up = high;
  const light = step(-0.2, 0.06, high);
  const golden = light * (1 - step(0.16, 0.42, high));
  h.night = 1 - light;
  h.dawn = t < 0 ? golden : 0;
  h.dusk = t < 0 ? 0 : golden;
  h.noon = Math.max(0, light - golden);
  h.grey = step(0.35, 0.95, Math.max(sky.cloud, sky.rain * 0.9, sky.snow * 0.8, sky.fog * 0.8));

  // The sun keeps to the south and never climbs so high that walls lose their shade.
  const across = t * 1.28 - 0.22;
  const el = 0.2 + 0.72 * Math.max(0, high) * (0.86 + 0.14 * summer);
  sun.set(-Math.sin(across) * Math.cos(el), Math.sin(el), Math.cos(across) * Math.cos(el));
  const dark = step(0.45, 0.62, h.night);
  u.uSun.value.copy(dark > 0.5 ? MOON : sun);
  const low = Math.abs(dark - 0.5) * 2;
  u.uDirect.value = (1 - 0.92 * step(0.3, 0.8, Math.max(sky.cloud, sky.rain, sky.snow, sky.fog))) * low * (dark > 0.5 ? 0.85 : step(-0.1, 0.12, high));
  u.uShade.value = 1;
  u.uNight.value = h.night;
  u.uCloud.value = sky.cloud;
  u.uWind.value = sky.wind;

  const blossom = s > 3 ? step(3.72, 3.98, s) : 1 - step(0.35, 0.75, s);
  const autumn = step(1.55, 2.05, s) * (1 - step(3.5, 3.8, s));
  const leaves = s < 2.4 ? 1 : 1 - step(2.55, 2.95, s) + step(3.6, 3.95, s);
  const winter = step(2.7, 3, s) * (1 - step(3.45, 3.8, s));
  u.uSeason.value.set(blossom, autumn, leaves, Math.min(1, Math.max(winter * 0.62, lying.much)));
  lying.want = sky.snow > 0.05 ? 0.35 + 0.65 * sky.snow : 0;
}

/** Snow and wet take their time to come and go. */
export const lying = { much: 0, want: 0, wet: 0 };
export function settle(sky: Sky, u: Shared, dt: number, now: boolean): void {
  const k = now ? 1 : 1 - Math.exp(-dt * 0.12);
  lying.much += (lying.want - lying.much) * k;
  lying.wet += (Math.min(1, sky.rain * 1.4) - lying.wet) * k;
  u.uWet.value = lying.wet;
}

export interface Lamps { texture: DataTexture; /** Surveys the ground, a slice at a time. */ survey: Generator<void>; draw(lit: (build: number) => number, open: (build: number) => number, hands: readonly { x: number; z: number; on: boolean }[], fires: readonly { x: number; z: number; r: number }[]): void }

/** A plan of the town, two texels to the metre: r is lamplight, g the height of the ground under it. */
export function makeLamps(glows: readonly Glow[]): Lamps {
  const [w, h] = [BOUNDS.w * 2, BOUNDS.d * 2];
  const data = new Uint8Array(w * h * 2);
  const still = new Float32Array(w * h);
  const sum = new Float32Array(w * h);
  const texture = new DataTexture(data, w, h, RGFormat, UnsignedByteType);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  const splat = (into: Float32Array, x: number, z: number, r: number, much: number) => {
    const ci = (x - BOUNDS.x0) * 2 - 0.5;
    const cj = (z - BOUNDS.z0) * 2 - 0.5;
    const cr = r * 2;
    const i0 = Math.max(0, Math.ceil(ci - cr));
    const i1 = Math.min(w - 1, Math.floor(ci + cr));
    const j0 = Math.max(0, Math.ceil(cj - cr));
    const j1 = Math.min(h - 1, Math.floor(cj + cr));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = ((i - ci) ** 2 + (j - cj) ** 2) / (cr * cr);
      if (d < 1) { const k = j * w + i; into[k] = into[k]! + (1 - d) * (1 - d) * much; }
    }
  };
  function* survey(): Generator<void> {
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) data[(j * w + i) * 2 + 1] = Math.max(0, Math.min(255, (height(BOUNDS.x0 + (i + 0.5) / 2, BOUNDS.z0 + (j + 0.5) / 2) + 2) * 14));
      if (j % 32 === 31) yield;
    }
    texture.needsUpdate = true;
  }
  let last = -1;
  let busy = false;
  return {
    texture, survey: survey(),
    draw(lit, open, hands, fires) {
      let key = glows.length;
      for (const g of glows) key = (key * 31 + Math.round(lit(g.build) * 24) * 7 + Math.round(open(g.build) * 8)) % 2147483647;
      const fresh = key !== last;
      if (fresh) {
        last = key;
        still.fill(0);
        for (const g of glows) {
          const much = lit(g.build) * (g.inside ? open(g.build) * 1.5 : 1);
          if (much > 0.02) splat(still, g.x, g.z, g.r, g.strength * much);
        }
      }
      let any = fires.length > 0;
      for (const p of hands) if (p.on) any = true;
      if (!fresh && !any && !busy) return;
      busy = any;
      sum.set(still);
      for (const p of hands) if (p.on) splat(sum, p.x, p.z, 2.9, 0.95);
      for (const f of fires) splat(sum, f.x, f.z, f.r, 1.2);
      for (let i = 0; i < sum.length; i++) data[i * 2] = Math.min(255, sum[i]! * 200);
      texture.needsUpdate = true;
    },
  };
}
