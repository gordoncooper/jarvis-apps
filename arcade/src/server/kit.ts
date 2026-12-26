// The house kit as the server sees it: its source, and the words in it.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

export type Colors = Record<string, string>;
type KitData = {
  sprites: Record<string, unknown[]>;
  palettes: Record<string, Colors>;
  backdrops: Record<string, unknown>;
  names: string[];
  also: Record<string, string>;
  alias: Record<string, string>;
  controls: string[];
  near(word: string, list: string[], slips?: number): string | null;
  sound(): { moods: string[]; effects: string[] };
};

const font = `K.font="${readFileSync(join(ROOT, "web/fonts/chicle.woff2")).toString("base64")}";\n`;
/** The kit's own text. A game keeps the one it was made with (store.ts). */
export const KIT = font + ["words", "sprites", "look", "sound", "kit"].map((f) => read(`kit/${f}.js`)).join("");
export const KIT_HASH = new Bun.CryptoHasher("sha256").update(KIT).digest("hex").slice(0, 16);
export const GUIDE = read("kit/kit.md");
export const LOCK = read("kit/lock.js");

// Our own files, run only for the lists in them.
export const kit = {} as KitData;
new Function("K", KIT)(kit);
const sound = kit.sound();
export const lists = {
  sprites: Object.keys(kit.sprites),
  palettes: Object.keys(kit.palettes),
  backdrops: Object.keys(kit.backdrops),
  controls: kit.controls,
  moods: sound.moods,
  effects: sound.effects,
  looks: ["flat", "ink", "glow"],
  views: ["tall", "wide", "square"],
};

/** Browser words a game can't have. In the frame they are undefined; on the server they are a mistake. */
export const GONE = (
  "window self globalThis top parent frames document location navigator history fetch XMLHttpRequest WebSocket EventSource " +
  "localStorage sessionStorage indexedDB caches alert confirm prompt open close postMessage requestAnimationFrame cancelAnimationFrame addEventListener " +
  "removeEventListener Worker SharedWorker Image Audio AudioContext webkitAudioContext OffscreenCanvas Path2D Function crypto"
).split(" ");

/** Words a kit gives a game: names from this one, or read off an old one's text. */
export const wordsOf = (source: string): string[] => {
  if (source === KIT) return [...new Set([...kit.names, ...Object.keys(kit.also)])];
  const old = {} as KitData;
  new Function("K", source)(old);
  return [...new Set([...old.names, ...Object.keys(old.also)])];
};
export const WORDS = wordsOf(KIT);
