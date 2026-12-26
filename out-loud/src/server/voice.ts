// The `voice` need: an OpenAI-compatible server whose models are named `transcribe` and `speak`.

export interface Sound { rate: number; pcm: Int16Array }

export function wav(pcm: Int16Array, rate: number): Uint8Array {
  const bytes = new Uint8Array(44 + pcm.byteLength), view = new DataView(bytes.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) bytes[at + i] = s.charCodeAt(i); };
  text(0, "RIFF"); view.setUint32(4, 36 + pcm.byteLength, true); text(8, "WAVEfmt "); view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, "data"); view.setUint32(40, pcm.byteLength, true);
  bytes.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength), 44);
  return bytes;
}

// 16-bit or float WAV, first channel. A streamed one may give its length as 0 or all ones.
export function unwav(bytes: Uint8Array): Sound {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));
  if (bytes.length < 44 || tag(0) !== "RIFF") throw new Error("not a WAV file");
  let rate = 24000, channels = 1, bits = 16, format = 1;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const size = view.getUint32(at + 4, true);
    if (tag(at) === "fmt ") {
      format = view.getUint16(at + 8, true); channels = view.getUint16(at + 10, true); rate = view.getUint32(at + 12, true); bits = view.getUint16(at + 22, true);
      if (format === 0xfffe) format = view.getUint16(at + 32, true);
    } else if (tag(at) === "data") {
      const step = (bits / 8) * channels, start = at + 8, end = size === 0 || size > bytes.length - start ? bytes.length : start + size;
      if (!(bits === 16 && format === 1) && !(bits === 32 && format === 3)) throw new Error(`WAV format ${format}, ${bits} bits`);
      const pcm = new Int16Array(Math.floor((end - start) / step));
      for (let i = 0; i < pcm.length; i++) {
        pcm[i] = bits === 16 ? view.getInt16(start + i * step, true) : Math.max(-1, Math.min(1, view.getFloat32(start + i * step, true))) * 32767;
      }
      return { rate, pcm };
    }
    at += 8 + size + (size & 1);
  }
  throw new Error("a WAV file with no sound");
}

// A voice leaves up to a third of a second of quiet before the first word, which would be heard as a slow answer.
export function trim({ rate, pcm }: Sound): Sound {
  let loudest = 0;
  for (const x of pcm) loudest = Math.max(loudest, Math.abs(x));
  const floor = Math.max(60, loudest * 0.012);
  let start = 0, end = pcm.length;
  while (start < end && Math.abs(pcm[start]) < floor) start++;
  while (end > start && Math.abs(pcm[end - 1]) < floor) end--;
  return { rate, pcm: pcm.slice(Math.max(0, start - rate * 0.015), Math.min(pcm.length, end + rate * 0.05)) };
}

const reply = async (answer: Response) => {
  if (!answer.ok) throw new Error(`voice said ${answer.status}`);
  return answer;
};

export function createVoice(address: string) {
  let pace = 0.4;
  return {
    // Seconds of work for a second of speech, lately.
    get pace() { return pace; },
    async listen(pcm: Int16Array, signal: AbortSignal): Promise<string> {
      const form = new FormData();
      form.set("file", new Blob([wav(pcm, 16000) as BlobPart], { type: "audio/wav" }), "said.wav");
      form.set("model", "transcribe");
      form.set("response_format", "json");
      const answer = await reply(await fetch(`${address}/v1/audio/transcriptions`, { method: "POST", body: form, signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]) }));
      // What isn't JSON may be the words themselves, and the error would quote them in the log.
      const { text } = (await answer.json().catch(() => { throw new Error("voice sent something that isn't JSON"); })) as { text?: string };
      return (text ?? "").trim();
    },
    async speak(text: string, signal: AbortSignal): Promise<Sound> {
      // Several times what it lately took, and what may still be in front of it: past that they'd rather read.
      const began = performance.now(), most = Math.min(12_000, 4000 + (text.length / 15) * pace * 4000);
      const answer = await reply(await fetch(`${address}/v1/audio/speech`, {
        method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.any([signal, AbortSignal.timeout(most)]),
        // LocalAI keeps no file of an answer it streams, and requests that overlap can't get into each other's.
        body: JSON.stringify({ model: "speak", input: text, response_format: "wav", stream: true }),
      }));
      const sound = trim(unwav(new Uint8Array(await answer.arrayBuffer())));
      pace = pace * 0.7 + 0.3 * Math.min(2, (performance.now() - began) / 1000 / Math.max(0.3, sound.pcm.length / sound.rate));
      return sound;
    },
    async up(): Promise<boolean> {
      try { return (await fetch(`${address}/v1/models`, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
    },
  };
}
export type Voice = ReturnType<typeof createVoice>;
