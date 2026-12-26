import type { Bucket } from "../storage/sqliteStore.js";

export interface Extreme {
  kind: "high" | "low";
  at: number;
  value: number;
}

/**
 * Finds high and low waters. A turning point counts only once the level has moved away
 * from it by `prominence`, so the wash of a passing ferry is not a tide.
 *
 * The first and the last extreme in the range are left out, since we can't know whether
 * the water went on after we stopped looking.
 */
export function findExtremes(points: Bucket[], prominence: number): Extreme[] {
  if (points.length < 3) return [];
  const found: Extreme[] = [];
  let direction: "up" | "down" | undefined;
  let best = points[0]!;

  for (const p of points) {
    if (direction !== "down" && p.mean > best.mean) best = p;
    if (direction !== "up" && p.mean < best.mean) best = p;
    if (direction !== "down" && best.mean - p.mean >= prominence) {
      found.push({ kind: "high", at: best.at, value: round(best.mean) });
      direction = "down";
      best = p;
    } else if (direction !== "up" && p.mean - best.mean >= prominence) {
      found.push({ kind: "low", at: best.at, value: round(best.mean) });
      direction = "up";
      best = p;
    }
  }
  return found.slice(1);
}

/** Centimetres. More would be a claim about the sensor that the sensor doesn't make. */
const round = (metres: number) => Math.round(metres * 100) / 100;
