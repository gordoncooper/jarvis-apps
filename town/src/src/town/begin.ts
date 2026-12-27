// A new town has already lived a little when you first look: there's a paper on the step, and
// people have had time to say things to each other.

import { DAY } from "./clock.ts";
import type { Town } from "./town.ts";

const FIRST_LOOK = 2 * DAY + 7 * 60 + 20;

export function prelive(town: Town): void {
  while (town.t < FIRST_LOOK && town.tick());
}
