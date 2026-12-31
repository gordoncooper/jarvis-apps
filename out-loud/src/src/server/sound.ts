// WAV, whole or while it's still being written, and where the words in it are.

// open: it ends in the middle of a word, so what comes after it is wanted at once.
export interface Sound { rate: number; pcm: Int16Array; open?: boolean }

export function wav(pcm: Int16Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + pcm.byteLength), view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, "RIFF"); view.setUint32(4, 36 + pcm.byteLength, true); text(8, "WAVEfmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, pcm.byteLength, true);
  bytes.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 44);
  return bytes;
}

// What an engine that broke off puts behind the header, or behind the sound it had made by then.
const OOPS = '{"error"';

// 16-bit or float WAV, first channel, however it's cut. A streamed one may give its length as 0 or all ones.
export function createUnwav() {
  let bytes = new Uint8Array(0), rate = 0, bits = 16, step = 2, left = 0, broken = false;
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  // Reads the header, once all of it is there.
  function head() {
    if (bytes.length >= 4 && tag(0) !== "RIFF") throw new Error("not a WAV file");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let channels = 1, format = 1, given = 24000;
    for (let at = 12; at + 8 <= bytes.length; ) {
      const size = view.getUint32(at + 4, true);
      if (tag(at) === "data") {
        if (!(bits === 16 && format === 1) && !(bits === 32 && format === 3)) throw new Error(`WAV format ${format}, ${bits} bits`);
        rate = given; step = (bits / 8) * channels; left = size === 0 || size === 0xffffffff ? Infinity : size; bytes = bytes.subarray(at + 8);
        return;
      }
      if (tag(at) === "fmt ") {
        if (at + 8 + size > bytes.length) return;
        format = view.getUint16(at + 8, true); channels = view.getUint16(at + 10, true); given = view.getUint32(at + 12, true); bits = view.getUint16(at + 22, true);
        if (format === 0xfffe && size > 25) format = view.getUint16(at + 32, true);
      }
      at += 8 + size + (size & 1);
    }
  }
  return {
    // 0 until the header has come.
    get rate() { return rate; },
    get broken() { return broken; },
    // The samples in what has come. `last`: nothing comes after this.
    push(more: Uint8Array, last = false): Int16Array {
      if (broken) return new Int16Array(0);
      const all = new Uint8Array(bytes.length + more.length); all.set(bytes); all.set(more, bytes.length); bytes = all;
      if (!rate) head();
      if (!rate) return new Int16Array(0);
      const oops = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).indexOf(OOPS);
      if (oops >= 0) { broken = true; bytes = bytes.subarray(0, oops); }
      // Until the end a few bytes wait, since they may be how that begins.
      const pcm = new Int16Array(Math.max(0, Math.floor(Math.min(left, last || broken ? bytes.length : bytes.length - OOPS.length) / step))), view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      for (let i = 0; i < pcm.length; i++) pcm[i] = bits === 16 ? view.getInt16(i * step, true) : Math.max(-1, Math.min(1, view.getFloat32(i * step, true))) * 32767;
      bytes = bytes.subarray(pcm.length * step); left -= pcm.length * step;
      return pcm;
    },
  };
}
export function unwav(bytes: Uint8Array): Sound {
  const it = createUnwav(), pcm = it.push(bytes, true);
  if (!it.rate) throw new Error(bytes.length < 44 ? "not a WAV file" : "a WAV file with no sound");
  return { rate: it.rate, pcm };
}

// All of it, for whoever can't use a part.
export async function gather(sounds: AsyncIterable<Sound>): Promise<Sound> {
  let all = new Int16Array(0), rate = 0;
  for await (const sound of sounds) { const pcm = new Int16Array(all.length + sound.pcm.length); pcm.set(all); pcm.set(sound.pcm, all.length); all = pcm; ({ rate } = sound); }
  return { rate, pcm: all };
}

// Quiet as long as GAP is between words: the one inside "kettle" or "stopping" is shorter. And a stretch is at least LEAST,
// since one word and then a long wait is worse than the wait.
const GAP = 0.11, LEAST = 0.8, HOP = 0.005, LEAD = 0.015, TAIL = 0.05;

// One spoken piece as it comes. It leaves out the quiet around it, up to half a second before the first word, which
// would be heard as a slow answer, and hands the rest on in stretches that end between words, or wherever it's asked to.
// `before`: how loud this voice got lately, which its first breath doesn't show.
export function createWords(rate: number, before = 8000) {
  let kept = new Int16Array(0), begun = false, open = false, given = 0, come = 0, loudest = 0;
  const size = (seconds: number) => Math.round(seconds * rate), share = (part: number) => Math.max(60, part * (come > rate ? loudest : Math.max(loudest, before)));
  const give = (end: number, mid: boolean): Sound => { const pcm = kept.slice(0, end); kept = kept.slice(end); given += pcm.length; if (pcm.length) open = mid; return { rate, pcm, open }; };
  // Drops the quiet in front, and a faint sound that stands alone in it: all but `keep`, and no more than `most`.
  const skip = (keep: number, most = Infinity) => {
    const loud = share(0.1), floor = share(0.012), gap = size(GAP / 2);
    let at = kept.findIndex((x) => Math.abs(x) >= loud), run = 0;
    if (at < 0) return;
    for (; at > 0 && run < gap; at--) run = Math.abs(kept[at - 1]) < floor ? run + 1 : 0;
    begun = true; kept = kept.slice(Math.max(0, Math.min(at + run - size(keep), most)));
  };
  // Where the quiet at its end begins.
  const tail = () => { const floor = share(0.012); let at = kept.length; while (at > 0 && Math.abs(kept[at - 1]) < floor) at--; return at; };
  // The end of the last word there is, with a breath of quiet; and the last place between two words, or none.
  const finish = () => { const last = tail(); return last || open ? Math.min(kept.length, last + size(TAIL)) : 0; };
  const pause = () => kept.length - tail() >= size(GAP);
  const between = () => {
    if (pause()) return finish();
    const floor = share(0.02), hop = size(HOP), last = tail();
    let run = 0;
    for (let end = last; end >= hop; end -= hop) {
      let loud = false; for (let i = end - hop; i < end && !loud; i++) loud = Math.abs(kept[i]) >= floor;
      if (!loud) { run++; continue; }
      if (run * HOP >= GAP) return end + run * hop - size(LEAD);
      run = 0;
    }
    return 0;
  };
  return {
    get loudest() { return loudest; },
    get open() { return open; },
    // In seconds: handed on, not yet handed on, and all that ever came.
    get given() { return given / rate; }, get there() { return begun ? kept.length / rate : 0; }, get come() { return come / rate; },
    push(more: Int16Array) {
      come += more.length;
      const all = new Int16Array(kept.length + more.length); all.set(kept); all.set(more, kept.length); kept = all;
      for (const x of more) loudest = Math.max(loudest, Math.abs(x));
      if (!begun) skip(LEAD);
    },
    // Whole words, if there are any, and the rest of one that's begun. `all`: the rest in any case. `waited`: seconds it
    // has been quiet by now, which is as good a pause as the one the voice makes there.
    take(all: boolean, waited = 0): Sound {
      if (!begun) return give(0, open);
      if (waited > 0 && !open) skip(2 * TAIL, size(waited));
      const end = between();
      // The last of an open word stays, so that there's something to fade out if no more comes.
      if (all ? !pause() : open && !end) return give(Math.max(0, kept.length - size(LEAD)), true);
      return give(all || open || end >= size(LEAST) ? end : 0, false);
    },
    // Nothing more comes. Without the end of its last word, that word isn't handed on either, unless it's begun.
    end(whole: boolean): Sound {
      if (whole) return give(finish(), false);
      const sound = open ? give(kept.length, false) : give(between(), false), fade = Math.min(size(LEAD), sound.pcm.length);
      if (sound.pcm.length && kept.length === 0) for (let i = 0; i < fade; i++) sound.pcm[sound.pcm.length - 1 - i] *= i / fade;
      return sound;
    },
    // Whether what has come stops as speech does, with its sound dying away.
    get faded() { const floor = share(0.15); return kept.subarray(-size(HOP)).every((x) => Math.abs(x) < floor); },
  };
}
