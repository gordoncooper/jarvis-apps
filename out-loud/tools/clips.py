"""Record what ships as sound: Jarvis's fixed lines and the sample conversation, and the voices the tests speak with.

  python tools/clips.py <kokoro onnx> <voices npz> [part of a file name]     needs kokoro-onnx, numpy, and ffmpeg

Kokoro-82M (Apache-2.0) speaks all of it, Jarvis as af_heart, the voice localai's README picks for `speak`.
"""

import json
import re
import subprocess
import sys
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


if __name__ == "__main__":
    main()
