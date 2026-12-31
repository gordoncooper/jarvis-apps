"""Record what ships as sound: Jarvis's fixed lines and the sample conversation, through an OpenAI-compatible speech server.

  python tools/clips.py <server> <Jarvis's voice> <the person's voice> [part of a file name]     needs ffmpeg

A voice is written as "<model> <voice>", or "<model>" alone for that model's own. What's here was made with localai 0.2.1:

  python tools/clips.py http://localhost:8080 "speak-qwen /voices/wren.wav" "speak-kokoro am_michael"

Listen to them before they ship: a voice may add a word, or leave one out. The clips in test/ are older. They're
Kokoro-82M's too, in the voices said.json names.
"""

import array
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

PAGE = Path(__file__).resolve().parents[1] / "src/page"


def say(server, voice, text):
    model, _, name = voice.partition(" ")
    asked = {"model": model, "input": text.replace("\u2019", "'"), "response_format": "wav", "stream": True} | ({"voice": name} if name else {})
    request = urllib.request.Request(f"{server}/v1/audio/speech", json.dumps(asked).encode(), {"content-type": "application/json"})
    with urllib.request.urlopen(request, timeout=300) as answer:
        header, _, body = answer.read().partition(b"data")
    # 16-bit, one channel. Four bytes of length come first, which a streamed WAV doesn't know.
    sound, rate = array.array("h", body[4 : len(body) // 2 * 2]), int.from_bytes(header[24:28], "little")
    floor = 0.012 * max(map(abs, sound), default=0)
    loud = [at for at, x in enumerate(sound) if abs(x) > max(floor, 60)]
    if not loud or b'{"error"' in body:
        sys.exit(f"{voice} made no sound of: {text}")
    # The quiet a voice leaves on both ends would be heard as a slow answer.
    return sound[max(0, loud[0] - rate // 50) : loud[-1] + rate // 16], rate


def main():
    server, jarvis, person, *part = sys.argv[1:]
    lines = dict(re.findall(r"^  (\w+): '(.*)',$", (PAGE / "lines.js").read_text(encoding="utf-8"), re.M))
    clips = [(name, jarvis, json.loads(f'"{text}"')) for name, text in lines.items()]
    sample = json.loads((PAGE / "sample.json").read_text(encoding="utf-8"))
    for turn in [*sample["turns"], sample["typed"]]:
        clips += [(f"sample/{turn['clip']}", person, turn["say"])] if turn.get("say") else []
        clips += [(f"sample/{turn['clip']}-{number}", jarvis, piece) for number, piece in enumerate(turn.get("answer", []))]
    for name, voice, text in clips:
        if part and part[0] not in f"{name}.mp3":
            continue
        sound, rate = say(server, voice, text)
        command = ["ffmpeg", "-y", "-loglevel", "error", "-f", "s16le", "-ar", str(rate), "-ac", "1", "-i", "-", "-map_metadata", "-1"]
        subprocess.run([*command, "-c:a", "libmp3lame", "-b:a", "40k", str(PAGE / f"sound/{name}.mp3")], input=sound.tobytes(), check=True)
        print(f"{name}: {len(sound) / rate:.1f} s", flush=True)


if __name__ == "__main__":
    main()
