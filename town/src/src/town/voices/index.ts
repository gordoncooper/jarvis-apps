import type { Voice } from "../words.ts";
import { bastjan } from "./bastjan.ts";
import { dervla } from "./dervla.ts";
import { ewart } from "./ewart.ts";
import { femke } from "./femke.ts";
import { gunvor } from "./gunvor.ts";
import { idwal } from "./idwal.ts";
import { joaquim } from "./joaquim.ts";
import { koldo } from "./koldo.ts";
import { nekane } from "./nekane.ts";
import { ousmane } from "./ousmane.ts";
import { ratna } from "./ratna.ts";
import { selim } from "./selim.ts";
import { thirza } from "./thirza.ts";
import { wilmot } from "./wilmot.ts";
import { yetunde } from "./yetunde.ts";
import { zdenka } from "./zdenka.ts";

export const VOICES: Readonly<Record<string, Voice>> = {
  bastjan, dervla, ewart, femke, gunvor, idwal, joaquim, koldo, nekane, ousmane, ratna, selim, thirza, wilmot, yetunde, zdenka,
};
