"""The clips that ship are the ones app.yaml pins, in the form Qwen reads. It doesn't resample, so another rate changes the voice."""

import hashlib
import pathlib
import wave

import yaml

APP = pathlib.Path(__file__).resolve().parents[2]
PINS = yaml.safe_load((APP / "app.yaml").read_text())["spec"]["chart"]["values"]["clips"]["sha256"]


def test_every_clip_is_pinned():
    assert {clip.stem: hashlib.sha256(clip.read_bytes()).hexdigest() for clip in (APP / "src/src/voices").iterdir()} == PINS


def test_every_clip_is_six_to_thirty_seconds_at_24_khz_mono_16_bit():
    for clip in (APP / "src/src/voices").iterdir():
        with wave.open(str(clip)) as sound:
            assert (sound.getframerate(), sound.getnchannels(), sound.getsampwidth()) == (24000, 1, 2), clip.name
            assert 6 <= sound.getnframes() / 24000 <= 30, clip.name
