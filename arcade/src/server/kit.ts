// The house kit as the server sees it: its source, its words, and the page a game becomes.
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
const LOCK = read("kit/lock.js");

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
const wordsOf = (source: string): string[] => {
  if (source === KIT) return [...new Set([...kit.names, ...Object.keys(kit.also)])];
  const old = {} as KitData;
  new Function("K", source)(old);
  return [...new Set([...old.names, ...Object.keys(old.also)])];
};
export const WORDS = wordsOf(KIT);
const wordCache = new Map<string, string[]>();

const STYLE =
  "html,body{margin:0;height:100%;overflow:hidden;background:#150f2e;overscroll-behavior:none}canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;outline:0}";
const digest = (text: string) => `'sha256-${new Bun.CryptoHasher("sha256").update(text).digest("base64")}'`;

export type Playable = { title: string; view: string; code: string; kit: string };

/** One HTML file holding the lock, the kit and the game as a single script. The policy names that
 *  script by its hash, so no other can run: a game can't start a fresh realm that skips the lock. */
export function page(game: Playable): Response {
  if (!wordCache.has(game.kit)) wordCache.set(game.kit, wordsOf(game.kit));
  const code = game.code.replace(/<(?=\/script|script|!--)/gi, "\\x3C");
  const words = wordCache.get(game.kit)!;
  const head = (line: number) =>
    `(()=>{"use strict";const {AudioContext,Path2D,FontFace,CanvasRenderingContext2D}=window;const K={};\n${game.kit}\n${LOCK}\n` +
    `const META=${JSON.stringify({ title: game.title, view: game.view, line, lines: code.split("\n").length }).replaceAll("<", "\\u003C")};return (f)=>K.main(META,f,LOCK)})()(function($k,$loop,${GONE.join(",")}){"use strict";` +
    `let score=0,time=0,beat=0;$k.wire({getScore:()=>score,setScore:(v)=>{score=v},setTime:(v)=>{time=v},setBeat:(v)=>{beat=v}});const{${words.join(",")}}=$k;return(()=>{\n`;
  const line = head(0).split("\n").length - 1;
  const script = `${head(line)}${code}\n;return{update:typeof update==="function"?update:null,draw:typeof draw==="function"?draw:null,start:typeof start==="function"?start:null,pilot:typeof pilot==="function"?pilot:null,score:()=>score}})()});`;
  const title = game.title.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`).replace(/\s+/g, " ");
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,user-scalable=no"><title>${title}</title><style>${STYLE}</style><body><script>${script}</script></body></html>`;
  return new Response(html, {
    headers: {
      "content-type": "text/html; charset=utf-8",
      "content-security-policy": [
        "default-src 'none'",
        `script-src ${digest(script)}`,
        `style-src ${digest(STYLE)}`,
        "connect-src 'none'",
        "img-src 'none'",
        "font-src 'none'",
        "media-src 'none'",
        "object-src 'none'",
        "frame-src 'none'",
        "worker-src 'none'",
        "manifest-src 'none'",
        "form-action 'none'",
        "base-uri 'none'",
        "frame-ancestors 'self'",
        "require-trusted-types-for 'script'",
        "trusted-types 'none'",
        "sandbox allow-scripts",
      ].join("; "),
      "permissions-policy":
        "camera=(), microphone=(), geolocation=(), display-capture=(), usb=(), serial=(), hid=(), midi=(), payment=(), clipboard-read=(), clipboard-write=(), screen-wake-lock=(), fullscreen=(), picture-in-picture=(), publickey-credentials-get=(), idle-detection=(), storage-access=()",
      "x-dns-prefetch-control": "off",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "same-origin",
      "cache-control": "no-store",
    },
  });
}
