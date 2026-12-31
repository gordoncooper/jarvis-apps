#!/usr/bin/env python3
"""Makes the clips in src/src/voices/, which Qwen speaks like.

    python3 localai/src/tools/voices.py http://<address>:8080 <folder> [<voice> ...]

The server is a copy of this app with these `values`, on a CPU too (16 GiB of memory). Then listen, copy the one you like
to src/src/voices/, and pin its sha256 under `clips` in app.yaml.

    models:
      - speak-kokoro
      - name: design          # Qwen3-TTS 1.7B VoiceDesign: a voice from a description
        backend: qwen3-tts-cpp
        known_usecases: [tts]
        parameters: {model: design/qwen-talker-1.7b-voicedesign-Q8_0.gguf}
        download_files:
          - filename: design/qwen-talker-1.7b-voicedesign-Q8_0.gguf
            uri: https://huggingface.co/Serveurperso/Qwen3-TTS-GGUF/resolve/b7ee2e8c7459c3bea99da23e3d178125a7d1713c/qwen-talker-1.7b-voicedesign-Q8_0.gguf
            sha256: 575610ab1ddcca4dca6bd9a64bcd859d93bbad8764f9cab24e1dbc0c51f62276
          - filename: design/qwen-tokenizer-12hz-Q8_0.gguf
            uri: https://huggingface.co/Serveurperso/Qwen3-TTS-GGUF/resolve/b7ee2e8c7459c3bea99da23e3d178125a7d1713c/qwen-tokenizer-12hz-Q8_0.gguf
            sha256: 1883beeed99348fc35e23dd225e9082f93f6f8c109330a33d935baa8acdbfd94
      - name: presets         # Qwen3-TTS 0.6B CustomVoice: Qwen's own voices
        backend: qwen3-tts-cpp
        known_usecases: [tts]
        parameters: {model: presets/qwen-talker-0.6b-customvoice-Q8_0.gguf}
        download_files:
          - filename: presets/qwen-talker-0.6b-customvoice-Q8_0.gguf
            uri: https://huggingface.co/Serveurperso/Qwen3-TTS-GGUF/resolve/b7ee2e8c7459c3bea99da23e3d178125a7d1713c/qwen-talker-0.6b-customvoice-Q8_0.gguf
            sha256: 4eb38675c736ed6ac72012846ac8d6ef80e5af8bc05726870f0b3a6569588519
          - filename: presets/qwen-tokenizer-12hz-Q8_0.gguf
            uri: https://huggingface.co/Serveurperso/Qwen3-TTS-GGUF/resolve/b7ee2e8c7459c3bea99da23e3d178125a7d1713c/qwen-tokenizer-12hz-Q8_0.gguf
            sha256: 1883beeed99348fc35e23dd225e9082f93f6f8c109330a33d935baa8acdbfd94

American voices come out well from a description. British ones came out American in nearly every try, so Kokoro says theirs.
"""

import json
import pathlib
import sys
import urllib.request
import wave

EVENING = "Good evening. The kettle has just boiled, the front door is locked, and there is nothing in the calendar until ten tomorrow."
DESIGN = {"model": "design", "language": "en", "params": {"seed": "7"}, "input": f"{EVENING} Shall I dim the lights, or are you reading a little longer?"}
VOICES = {
    "wren": DESIGN | {"instructions": "A gentle, androgynous voice, neither clearly male nor clearly female, light, smooth and even. Calm, curious and precise, in neutral English. Natural conversation, clean studio sound."},
    "june": DESIGN | {"instructions": "An American woman in her forties with a low, smooth, slightly husky voice, like a late-night radio host. Relaxed, intimate and reassuring, never sleepy. Natural conversation, clean studio sound."},
    "silas": {"model": "speak-kokoro", "language": "en", "voice": "bm_lewis.6+bm_fable.4", "input": EVENING},
    "edmund": {"model": "speak-kokoro", "language": "en", "voice": "bm_george.5+bm_lewis.5", "input": EVENING},
    # Without a seed, so he says it a little differently each time. Of the recordings tried as a clip, this one made Qwen sound most like him.
    "uncle_fu": {"model": "presets", "voice": "uncle_fu", "input": "Rain ticked against the glass. Somewhere below, a door opened that had been locked for eleven years, and the old house held its breath."},
}


def main(server, folder, *wanted):
    for name in wanted or VOICES:
        request = urllib.request.Request(f"{server}/v1/audio/speech", json.dumps(VOICES[name] | {"stream": True}).encode(), {"content-type": "application/json"})
        with urllib.request.urlopen(request, timeout=900) as answer:
            sound = answer.read()[44:]  # The header of a stream says no length, so it gets another.
        with wave.open(str(pathlib.Path(folder) / f"{name}.wav"), "wb") as clip:
            clip.setparams((1, 2, 24000, 0, "NONE", ""))
            clip.writeframes(sound)
        print(f"{name}: {len(sound) / 48000:.1f} seconds")


main(*sys.argv[1:])
