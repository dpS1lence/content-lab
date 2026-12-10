"""Tone balance of a voice recording: how much energy sits in each octave while the person is speaking.

Used to give every recording the same voice (scripts/lib/voice.ts): a phone held in the hand is boomy and dull,
a camera two metres away is thin and bright; measured per octave, each one gets the EQ that brings it to the
same target curve.

Run through uv so numpy never touches the system Python:
  uv run --quiet --python 3.12 --with numpy scripts/tone.py <audio or video> [ffmpeg audio filter] [ranges]
`ranges` = "from-to,from-to" in seconds: measure only those parts (the takes that are in the edit).
Prints JSON: {"bands": [dB per octave band, relative to the 300-4800 Hz average] | null}
Bands (Hz): 60-150, 150-300, 300-600, 600-1200, 1200-2400, 2400-4800, 4800-9600, 9600-16000.
"""
import json
import subprocess
import sys

import numpy as np

SR = 48000
BANDS = [(60, 150), (150, 300), (300, 600), (600, 1200), (1200, 2400), (2400, 4800), (4800, 9600), (9600, 16000)]


def main():
    path = sys.argv[1]
    af = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2] else None
    cmd = ["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", str(SR)] + (["-af", af] if af else []) + ["-f", "f32le", "-"]
    x = np.frombuffer(subprocess.run(cmd, capture_output=True).stdout, dtype=np.float32)
    n, hop = 4096, 2048
    spans = [tuple(float(v) for v in r.split("-")) for r in sys.argv[3].split(",")] if len(sys.argv) > 3 and sys.argv[3] else [(0, len(x) / SR)]
    # Frames never straddle two ranges: a jump between takes would read as a click across every band.
    parts = [x[int(a * SR) : int(b * SR)] for a, b in spans]
    parts = [p for p in parts if len(p) >= n]
    if sum(len(p) for p in parts) < n * 8:
        return print(json.dumps({"bands": None}))
    frames = np.concatenate([np.lib.stride_tricks.sliding_window_view(p, n)[::hop] for p in parts]) * np.hanning(n)
    power = np.abs(np.fft.rfft(frames, axis=1)) ** 2
    energy = power.sum(1)
    if energy.max() <= 1e-9:
        return print(json.dumps({"bands": None}))
    # The loudest 40% of the frames are the speaker; the rest is pauses and people behind the camera.
    spectrum = power[energy >= np.percentile(energy, 60)].mean(0)
    freq = np.fft.rfftfreq(n, 1 / SR)
    db = np.array([10 * np.log10(spectrum[(freq >= lo) & (freq < hi)].sum() + 1e-12) for lo, hi in BANDS])
    print(json.dumps({"bands": [round(float(v), 2) for v in db - db[2:6].mean()]}))


main()
