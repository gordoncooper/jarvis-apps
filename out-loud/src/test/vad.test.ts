import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createVad, FRAME } from "../src/page/vad.js";
import { unwav } from "../src/server/voice.ts";

const weights = readFileSync(`${import.meta.dir}/../src/page/vad.bin`), clips = `${import.meta.dir}/clips`;
const vad = () => createVad(weights.buffer.slice(weights.byteOffset, weights.byteOffset + weights.length));
const { pcm } = unwav(readFileSync(`${clips}/vad.wav`));
const sound = Float32Array.from(pcm, (x) => x / 32768);

test("says what upstream's own runtime says about the same recording", () => {
  const theirs: number[] = JSON.parse(readFileSync(`${clips}/vad.json`, "utf8")), ours = vad();
  expect(theirs.filter((p) => p > 0.5).length).toBeGreaterThan(80);
  expect(theirs.filter((p) => p < 0.1).length).toBeGreaterThan(40);
  theirs.forEach((p, n) => expect(Math.abs(ours.step(sound.subarray(n * FRAME, (n + 1) * FRAME)) - p)).toBeLessThan(0.01));
});

test("a frame takes a small part of the 32 ms it lasts", () => {
  const ours = vad(), began = performance.now();
  for (let n = 0; n < 200; n++) ours.step(sound.subarray(n * FRAME, (n + 1) * FRAME));
  expect((performance.now() - began) / 200).toBeLessThan(8);
});
