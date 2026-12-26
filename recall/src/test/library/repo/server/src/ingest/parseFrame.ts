/**
 * Reader for the Open Buoy Message Format, version 1.1.
 *
 *   0      1      2      3..4     5..8       9..n     n+1..n+2
 *   0xB5   ver    type   length   seconds    fields   crc16
 *
 * Version 1.0 had no version byte and a checksum of one byte. We do not read it.
 */

const START_BYTE = 0xb5;
const SUPPORTED_VERSION = 0x11;
const HEADER_LENGTH = 9;
const CRC_LENGTH = 2;
const MAX_PAYLOAD = 240;

export enum FrameType {
  Hello = 0x01,
  Readings = 0x10,
  Battery = 0x12,
  Position = 0x20,
  Goodbye = 0x7f,
}

export type FrameErrorCode = "frame_start" | "frame_version" | "frame_short" | "frame_long" | "frame_crc";

export class FrameError extends Error {
  constructor(readonly code: FrameErrorCode, message: string) {
    super(message);
  }
}

export interface Frame {
  type: FrameType;
  at: Date;
  fields: Map<number, number>;
}

export function parseFrame(bytes: Uint8Array): Frame {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < HEADER_LENGTH + CRC_LENGTH) {
    throw new FrameError("frame_short", `Only ${bytes.length} bytes, the smallest frame has ${HEADER_LENGTH + CRC_LENGTH}.`);
  }
  if (view.getUint8(0) !== START_BYTE) {
    throw new FrameError("frame_start", "Does not begin with 0xB5. Are both ends at the same baud rate?");
  }
  const version = view.getUint8(1);
  if (version !== SUPPORTED_VERSION) {
    throw new FrameError("frame_version", `Frame is version ${(version >> 4) + "." + (version & 15)}, this reader knows 1.1.`);
  }
  const length = view.getUint16(3);
  if (length > MAX_PAYLOAD) throw new FrameError("frame_long", `Says that it carries ${length} bytes, the most is ${MAX_PAYLOAD}.`);

  const end = HEADER_LENGTH + length;
  if (bytes.length < end + CRC_LENGTH) throw new FrameError("frame_short", "Ends before its checksum.");
  const expected = view.getUint16(end);
  const actual = crc16(bytes.subarray(0, end));
  if (expected !== actual) {
    throw new FrameError("frame_crc", `Checksum mismatch: got 0x${hex(actual)}, frame says 0x${hex(expected)}.`);
  }

  return {
    type: view.getUint8(2) as FrameType,
    at: new Date(view.getUint32(5) * 1000),
    fields: readFields(view, HEADER_LENGTH, end),
  };
}

/** Each field is a number (one byte), a power of ten (one signed byte) and a mantissa (four). */
function readFields(view: DataView, from: number, to: number): Map<number, number> {
  const fields = new Map<number, number>();
  for (let p = from; p + 6 <= to; p += 6) {
    const id = view.getUint8(p);
    const exponent = view.getInt8(p + 1);
    const mantissa = view.getInt32(p + 2);
    // 0x80000000 is how a sensor says "I have nothing for you".
    if (mantissa === -2147483648) continue;
    fields.set(id, mantissa * 10 ** exponent);
  }
  return fields;
}

/** CCITT, start value 0xFFFF, no reflection. The buoy people call it "the usual one". There are five usual ones. */
export function crc16(bytes: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

const hex = (n: number) => n.toString(16).padStart(4, "0");

/**
 * Cuts a stream of bytes into frames. Rubbish between frames is skipped until the
 * next start byte, which may also turn up inside a frame, so a failed checksum
 * moves on by one byte and not by a whole frame.
 */
export class FrameSplitter {
  private held = new Uint8Array(0);
  skippedBytes = 0;

  push(chunk: Uint8Array): Uint8Array[] {
    const joined = new Uint8Array(this.held.length + chunk.length);
    joined.set(this.held);
    joined.set(chunk, this.held.length);
    const frames: Uint8Array[] = [];
    let p = 0;
    while (p < joined.length) {
      if (joined[p] !== START_BYTE) {
        p++;
        this.skippedBytes++;
        continue;
      }
      if (p + HEADER_LENGTH > joined.length) break;
      const length = (joined[p + 3]! << 8) | joined[p + 4]!;
      if (length > MAX_PAYLOAD) {
        p++;
        this.skippedBytes++;
        continue;
      }
      const total = HEADER_LENGTH + length + CRC_LENGTH;
      if (p + total > joined.length) break;
      frames.push(joined.slice(p, p + total));
      p += total;
    }
    this.held = joined.slice(p);
    return frames;
  }
}
