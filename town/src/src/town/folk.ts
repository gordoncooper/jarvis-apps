// The sixteen by id, and small sums used everywhere.

import { PEOPLE } from "./cast.ts";
import { PACE } from "./map.ts";
import type { Person } from "./people.ts";

export const CAST: Readonly<Record<string, Person>> = Object.fromEntries(PEOPLE.map((p) => [p.id, p]));
export const IDS: readonly string[] = PEOPLE.map((p) => p.id);

export const lengthOf = (pts: readonly (readonly [number, number])[]): number => {
  let sum = 0;
  for (let i = 1; i < pts.length; i++) sum += Math.sqrt((pts[i]![0] - pts[i - 1]![0]) ** 2 + (pts[i]![1] - pts[i - 1]![1]) ** 2);
  return sum;
};
export const minutesFor = (len: number): number => Math.max(1, Math.ceil(len / PACE));
export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const round = (v: number): number => Math.round(v * 100) / 100;
export const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
