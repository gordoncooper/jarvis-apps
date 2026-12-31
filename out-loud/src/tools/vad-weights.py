"""Take Silero VAD's 16 kHz weights out of upstream's ONNX file, as half floats in the order src/page/vad.js reads them,
and write what upstream's own runtime makes of a recording, for test/vad.test.ts to compare with: three of the clips over a
faint hiss, one of them at a quarter of its loudness, with quiet around them.

  pip install onnx onnxruntime numpy silero-vad==6.3
  python tools/vad-weights.py <site-packages>/silero_vad/data/silero_vad_16k_op15.onnx
"""

import json
import sys
import wave
from pathlib import Path

import numpy as np
import onnx
import onnxruntime
from onnx import numpy_helper

APP = Path(__file__).resolve().parents[1]
ORDER = [f"model.encoder.{n}.reparam_conv.{part}" for n in range(4) for part in ("weight", "bias")] + [
    "model.decoder.rnn.weight_ih", "model.decoder.rnn.weight_hh", "model.decoder.rnn.bias_ih", "model.decoder.rnn.bias_hh",
    "model.decoder.decoder.2.weight", "model.decoder.decoder.2.bias",
]  # fmt: skip

model = onnx.load(sys.argv[1])
weights = {each.name: numpy_helper.to_array(each) for each in model.graph.initializer}
flat = np.concatenate([weights[name].ravel() for name in ORDER])
(APP / "src/page/vad.bin").write_bytes(flat.astype("<f2").tobytes())
print(len(flat), "weights")

with wave.open(str(APP / "test/clips/vad.wav")) as clip:
    sound = np.frombuffer(clip.readframes(clip.getnframes()), "<i2").astype(np.float32) / 32768
session = onnxruntime.InferenceSession(sys.argv[1])
state, before, says = np.zeros((2, 1, 128), np.float32), np.zeros(64, np.float32), []
for start in range(0, len(sound) - 511, 512):
    frame = sound[start : start + 512]
    out, state = session.run(None, {"input": np.concatenate([before, frame])[None], "state": state, "sr": np.array(16000)})
    before = frame[-64:]
    says.append(round(float(out[0, 0]), 4))
(APP / "test/clips/vad.json").write_text(json.dumps(says) + "\n")
print(len(says), "frames, speech in", sum(each > 0.5 for each in says))
