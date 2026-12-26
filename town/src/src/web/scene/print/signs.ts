// The painted lettering on the shopfronts: one small texture, drawn once with whatever faces the page has.

import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from "three";

const TEXT = {
  press: ["THE MORNING TIDE", 900], bakery: ["BAKERY", 900], store: ["GENERAL STORES", 900], tavern: ["THE SLACK ROPE", 900],
  clinic: ["SURGERY", 700], library: ["READING ROOM", 700], smithy: ["FORGE", 900], boatyard: ["BOATS BUILT & MENDED", 900],
  tea: ["TEA & TWINE", 700], open: ["OPEN", 900], marrow: ["FIRST. OBVIOUSLY", 900], up: ["THIS WAY UP", 900],
} as const;
export type SignName = keyof typeof TEXT;

export interface SignRect { u0: number; v0: number; u1: number; v1: number; w: number; h: number }
export interface Signs { texture: CanvasTexture; rect: Record<SignName, SignRect> }

/** The faces the page sets its headlines in, then what most machines have. */
export const SIGN_FACE = '"Bevan", "Rockwell", "Georgia", serif';

export function drawSigns(): Signs {
  const [w, h] = [1024, 768];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d")!;
  c.fillStyle = "#000";
  c.fillRect(0, 0, w, h);
  c.fillStyle = "#fff";
  c.textBaseline = "middle";
  c.textAlign = "left";
  const rect = {} as Record<SignName, SignRect>;
  const line = 80;
  let x = 0;
  let y = 0;
  for (const [name, [text, weight]] of Object.entries(TEXT) as [SignName, readonly [string, number]][]) {
    c.font = `${weight} 58px ${SIGN_FACE}`;
    if ("letterSpacing" in c) c.letterSpacing = "3px";
    let wide = Math.ceil(c.measureText(text).width) + 20;
    const squeeze = Math.min(1, 1000 / wide);
    wide *= squeeze;
    if (x + wide > w) { x = 0; y += line; }
    c.save();
    c.translate(x + 10 * squeeze, y + line / 2 + 2);
    c.scale(squeeze, 1);
    c.fillText(text, 0, 0);
    c.restore();
    rect[name] = { u0: x / w, u1: (x + wide) / w, v0: 1 - (y + line) / h, v1: 1 - y / h, w: wide, h: line };
    x += wide + 6;
  }
  if (y + line > h) throw new Error("the signs have run off the sheet");
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  return { texture, rect };
}
