// The outer wall, both sides of it: the page a game becomes, and the policy of the page that frames it.
// The inner wall is kit/lock.js, the page's own part web/frame.js, and test/walls.ts tries all three.
import { GONE, LOCK, wordsOf } from "./kit.ts";

const wordCache = new Map<string, string[]>();

const STYLE =
  "html,body{margin:0;height:100%;overflow:hidden;background:#150f2e;overscroll-behavior:none}canvas{display:block;width:100%;height:100%;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;outline:0}";
const digest = (text: string) => `'sha256-${new Bun.CryptoHasher("sha256").update(text).digest("base64")}'`;

/** A game's text is written into a page: nothing in it may end the script, or open a comment that would swallow the end. */
export const tame = (code: string) => code.replace(/<(?=\/script|!--)/gi, "\\x3C");

export type Playable = { title: string; view: string; code: string; kit: string };

/** One HTML file holding the lock, the kit and the game as a single script. The policy names that
 *  script by its hash, so no other can run: a game can't start a fresh realm that skips the lock. */
export function page(game: Playable): Response {
  if (!wordCache.has(game.kit)) wordCache.set(game.kit, wordsOf(game.kit));
  const code = tame(game.code);
  const words = wordCache.get(game.kit)!;
  const head = (line: number) =>
    `(()=>{"use strict";const {AudioContext,Path2D,FontFace,CanvasRenderingContext2D}=window;const K={};\n${game.kit}\n${LOCK}\n` +
    `const META=${JSON.stringify({ title: game.title, view: game.view, line, lines: code.split("\n").length }).replaceAll("<", "\\u003C")};return (f)=>K.main(META,f,LOCK)})()(function($k,$loop,${GONE.join(",")}){"use strict";` +
    `let score=0,time=0,beat=0;$k.wire({getScore:()=>score,setScore:(v)=>{score=v},setTime:(v)=>{time=v},setBeat:(v)=>{beat=v}});const{${words.join(",")}}=$k;return(()=>{\n`;
  const line = head(0).split("\n").length - 1;
  const script = `${head(line)}${code}\n;return{update:typeof update==="function"?update:null,draw:typeof draw==="function"?draw:null,pilot:typeof $pilot==="function"?$pilot:null,score:()=>score}})()});`;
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

/** The arcade's own page may load only from here, and may frame nothing but games. That second half is what stops
 *  a game that sends its own frame elsewhere: no policy of the game's own can. */
export function arcadePolicy(host: string | null): string {
  const games = host && /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `${host}/play/` : "'self'";
  return [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "style-src-attr 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    `frame-src ${games}`,
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
}
