// Which files Recall can't read, by how they begin. The page asks before it sends one, and the server before it keeps one.

/** As much of a file as `unreadable` wants to see. */
export const HEAD = 4096;
const PICTURE = /^(?:\x89PNG|\xff\xd8\xff|GIF8[79]a|BM.{4}\0{4}|II\*\0|MM\0\*|\0\0\x01\0|8BPS\0|RIFF.{4}WEBP|.{4}ftyp(?:hei|hev|mif|msf|avif|avis))/s;
const SOUND = /^(?:ID3[\x02-\x04]|\xff[\xf1-\xf3\xf9-\xfb]|OggS\0|fLaC[\0\x80]|MThd\0|#!AMR|FLV\x01|RIFF.{4}(?:WAVE|AVI )|FORM.{4}AIF|\x1aE\xdf\xa3|\x30\x26\xb2\x75|\0\0\x01[\xb3\xba]|.{4}ftyp)/s;
const ARCHIVE = /^(?:\x1f\x8b|BZh[1-9]1AY|\xfd7zXZ|7z\xbc\xaf|Rar!\x1a|\x28\xb5\x2f\xfd|.{257}ustar)/s, ZIP = /^PK[\x03\x05\x07]/, OLD = /^\xd0\xcf\x11\xe0/;

/** Why a file of this name can't be read, whatever it says, or "" where that's still to be seen. @param {string} name @param {Uint8Array} head */
export function unreadable(name, head) {
  if (!head.length) return "The file is empty.";
  const start = Array.from(head.subarray(0, 1024), (b) => String.fromCharCode(b)).join(""), ours = /\.(?:pdf|docx)$/i.test(name);
  if (start.includes("%PDF-")) return "";
  if (PICTURE.test(start)) return "Recall can't read pictures.";
  if (SOUND.test(start)) return "Recall can't read sound or video.";
  if ((ZIP.test(start) || OLD.test(start)) && /\.(?:xlsx?|pptx?|od[tsp]|epub|pages|numbers|key)$/i.test(name)) return "Recall can't read this kind of document yet. Save it as PDF and drop it in again.";
  if (OLD.test(start)) return "It's an old Word file (.doc) or one locked with a password. Save it as .docx without a password and drop it in again.";
  if (ARCHIVE.test(start) || ZIP.test(start) && !ours) return "It's an archive. Unpack it and drop in the files.";
  // One that says it's a PDF or a Word file and isn't has something wrong with it, and that's told where it's read.
  return !ours && !/^(?:\xff\xfe|\xfe\xff)/.test(start) && odd(head) > ODD ? "Recall can't read this kind of file." : "";
}

/** How much of a text no text would hold, control characters and zeros, and how much of that is too much. @param {Uint8Array} bytes */
export function odd(bytes) {
  const n = Math.min(bytes.length, 262_144);
  let bad = 0;
  for (let i = 0; i < n; i++) if (bytes[i] < 9 || (bytes[i] > 13 && bytes[i] < 32 && bytes[i] !== 27)) bad++;
  return n ? bad / n : 0;
}
export const ODD = 0.02;
