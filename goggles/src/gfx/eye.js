// gfx/eye.js: one camera picture, held as a texture, and the grey pixels the tracker asks for out of it.
//
// The picture on the screen and the pixels that are measured are the same texture, so a lamp is always drawn on the
// picture its place was measured in: it cannot swim behind the hand. Grey levels are packed four to a pixel, so little
// has to come back from the GPU: a 256-pixel square for each code, and a thumbnail.
import { CELL, MOST } from '../track/tracker.js';
import { COVER, program, target, texture } from './gl.js';

const FS = `
uniform sampler2D pic; uniform vec2 size; uniform vec4 from; uniform vec2 org;
out vec4 o;
float grey(vec2 p) { return dot(texture(pic, p / size).rgb, vec3(0.2126, 0.7152, 0.0722)); }
void main() {
  vec4 v;
  vec2 px = gl_FragCoord.xy - org;                          // from: where the square starts in the picture, and one step's length
  for (int i = 0; i < 4; i++) {
    vec2 c = from.xy + (vec2(floor(px.x) * 4.0 + float(i), floor(px.y)) + 0.5) * from.zw, d = from.zw * 0.25;
    v[i] = 0.25 * (grey(c + d) + grey(c - d) + grey(c + vec2(d.x, -d.y)) + grey(c + vec2(-d.x, d.y)));
  }
  o = v;
}`;

export function createEye(gl) {
  const pack = program(gl, COVER, FS), out = target(gl, CELL / 4, CELL * MOST + 128), pics = [texture(gl), texture(gl)];
  let turn = 0, W = 0, H = 0, whole = null, reading = null, px = new Uint8Array(CELL * (CELL * MOST + 128));

  function square(org, size, from) {
    gl.viewport(org[0], org[1], size[0], size[1]);
    gl.uniform2f(pack.at.org, org[0], org[1]);
    gl.uniform4f(pack.at.from, from[0], from[1], from[2], from[3]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  function begin(fb) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.disable(gl.BLEND);
    gl.useProgram(pack.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, pics[turn]);
    gl.uniform1i(pack.at.pic, 0);
    gl.uniform2f(pack.at.size, W, H);
  }

  return {
    get pic() { return pics[turn]; }, get w() { return W; }, get h() { return H; },
    /** Takes the picture that `el` (a video) shows now. Two textures in turn: a phone may still be drawing from the last. */
    take(el, w, h) {
      turn ^= 1; W = w; H = h;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, pics[turn]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, el);
    },
    /** Or a picture that is drawn: `paint` gets the texture. */
    draw(w, h, paint) { turn ^= 1; if (paint(pics[turn], w, h) !== false) { W = w; H = h; } },
    /** The thumbnail (96 pixels on its long side) and the patches of plan(), in one read. */
    look(patches) {
      const n = patches.length, tall = H >= W, long = 96, side = Math.min(96, Math.max(4, Math.round((long * Math.min(W, H)) / Math.max(W, H) / 4) * 4)), tw = tall ? side : long, th = tall ? long : side;
      begin(out.fb);
      patches.forEach((w, i) => square([0, i * CELL], [CELL / 4, CELL], [w.x, w.y, w.side / CELL, w.side / CELL]));
      square([0, n * CELL], [tw / 4, th], [0, 0, W / tw, H / th]);
      gl.readPixels(0, 0, CELL / 4, n * CELL + th, gl.RGBA, gl.UNSIGNED_BYTE, px);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      const data = new Float32Array(tw * th);
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) data[y * tw + x] = px[(n * CELL + y) * CELL + x];
      return { cell: (i) => px.subarray(i * CELL * CELL, (i + 1) * CELL * CELL), thumb: { data, w: tw, h: th } };
    },
    /**
     * The whole picture in grey, for the reader. It comes back a few pictures later, without holding up the page: start()
     * asks, done() returns { grey, w, h, at } once it is there, else null.
     */
    start(at) {
      if (reading) return false;
      const w = Math.ceil(W / 4), h = H;
      if (!whole || whole.w !== w || whole.h !== h) { whole?.free(); whole = target(gl, w, h); }
      begin(whole.fb);
      square([0, 0], [w, h], [0, 0, 1, 1]);
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, w * h * 4, gl.STREAM_READ);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      reading = { buf, w: w * 4, h, at, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) };
      gl.flush();
      return true;
    },
    done() {
      if (!reading || gl.clientWaitSync(reading.sync, 0, 0) === gl.TIMEOUT_EXPIRED) return null;
      const { buf, w, h, at, sync } = reading, grey = new Uint8Array(w * h);
      reading = null;
      gl.deleteSync(sync);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buf);
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, grey);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.deleteBuffer(buf);
      return { grey, w, h, at };
    },
  };
}
