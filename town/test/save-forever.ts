// Saves without pause, to be killed in the middle of it (server.test.ts).
import { Records } from "../src/server/store.ts";
import { Town } from "../src/town/town.ts";
import { live } from "./live.ts";

const records = new Records(process.argv[2]!);
const life = live(Town.begin(4), 2, null);
records.save(life.out, life.town.s);
console.log("saving");
for (;;) records.save(life.out, { ...life.town.s, seed: Math.floor(Math.random() * 1e9) });
