"""Record what ships as sound: Jarvis's fixed lines and the sample conversation, and the voices the tests speak with.

  python tools/clips.py <kokoro onnx> <voices npz> [part of a file name]     needs kokoro-onnx, numpy, and ffmpeg

Kokoro-82M (Apache-2.0) speaks all of it, Jarvis as af_heart, the voice localai's README picks for `speak`. What's here
was made with kokoro-onnx 0.6.1 and two npm packages, one after the other:

  npm pack kokoro-q8-shards@1.0.0     its kokoro-q8.part*.bin joined are the model
                                      (sha256 fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478)
  npm pack kokoro-js@1.2.1            its voices/*.bin are the voices, in one file by
                                      np.savez("voices.npz", **{p.stem: np.fromfile(p, "<f4").reshape(-1, 1, 256) for p in ...})

After a change to vad.wav, run vad-weights.py: the test compares with what upstream makes of that very recording.
"""

import json
import re
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from kokoro_onnx import Kokoro

APP = Path(__file__).resolve().parents[1]
JARVIS, YOU = "af_heart", "am_michael"


def trim(sound, rate, lead=0.02, tail=0.06):
    """Cut the quiet Kokoro leaves on both ends."""
    loud = np.flatnonzero(np.abs(sound) > 0.012 * max(1e-6, np.abs(sound).max()) + 0.002)
    return sound[max(0, loud[0] - int(lead * rate)) : loud[-1] + int(tail * rate)]


def say(kokoro, text, voice):
    sound, rate = kokoro.create(text.replace("\u2019", "'"), voice=voice, lang="en-us")
    sound = trim(sound, rate)
    return sound * (0.7 / np.abs(sound).max()), rate


def write(path, kokoro, text, voice, *how):
    if len(sys.argv) > 3 and sys.argv[3] not in path.name:
        return
    sound, rate = say(kokoro, text, voice)
    path.parent.mkdir(parents=True, exist_ok=True)
    raw = (np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes()
    command = ["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "-", "-map_metadata", "-1", *how, str(path)]
    subprocess.run(command, input=raw, check=True)


def detector_test():
    """vad.wav: three of the clips over a faint hiss, one of them at a quarter of its loudness, with quiet around them."""
    parts = []
    for quiet, name, gain in [(0.5, "egg", 1), (1.05, "runny", 0.25), (0.5, "mmhm", 1), (0.3, None, 0)]:
        parts.append(np.zeros(int(quiet * 16000)))
        if name:
            with wave.open(str(APP / f"test/clips/{name}.wav")) as clip:
                parts.append(gain * np.frombuffer(clip.readframes(clip.getnframes()), "<i2"))
    sound = np.concatenate(parts)
    sound += np.random.default_rng(6).normal(0, 60, len(sound))
    with wave.open(str(APP / "test/clips/vad.wav"), "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
        out.writeframes(np.clip(sound, -32768, 32767).astype("<i2").tobytes())


def main():
    kokoro = Kokoro(sys.argv[1], sys.argv[2])
    mp3 = ["-c:a", "libmp3lame", "-b:a", "40k"]
    lines = dict(re.findall(r"^  (\w+): '(.*)',$", (APP / "src/page/lines.js").read_text(encoding="utf-8"), re.M))
    for name, text in lines.items():
        write(APP / f"src/page/sound/{name}.mp3", kokoro, json.loads(f'"{text}"'), JARVIS, *mp3)
    sample = json.loads((APP / "src/page/sample.json").read_text(encoding="utf-8"))
    for turn in [*sample["turns"], sample["typed"]]:
        if turn.get("say"):
            write(APP / f"src/page/sound/sample/{turn['clip']}.mp3", kokoro, turn["say"], YOU, *mp3)
        for number, piece in enumerate(turn.get("answer", [])):
            write(APP / f"src/page/sound/sample/{turn['clip']}-{number}.mp3", kokoro, piece, JARVIS, *mp3)
    for name, (voice, text) in json.loads((APP / "test/clips/said.json").read_text(encoding="utf-8")).items():
        write(APP / f"test/clips/{name}.wav", kokoro, text, voice, "-ar", "16000", "-c:a", "pcm_s16le")
    if len(sys.argv) < 4 or sys.argv[3] in "vad.wav":
        detector_test()


if __name__ == "__main__":
    main()
