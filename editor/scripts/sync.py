"""Find which external recording belongs to a camera clip, and where the clip starts inside it.

A second phone or a recorder next to the speaker sounds far better than the camera's own microphone, but its
files are separate. Both devices heard the same take, so the camera's audio is cross-correlated against every
recording: first the loudness envelopes (finds the take and the rough offset), then the waveforms themselves
(sample-accurate offset, and a score that tells a real match from a similar-sounding other take).

Run through uv so numpy never touches the system Python:
  uv run --quiet --python 3.12 --with numpy scripts/sync.py <video> <recording...>
Prints JSON: {"rec": path | null, "offsetMs": ms into the recording where the video starts (negative = the
recording started later), "score": 0..1}. A score under ~0.15 means no recording matches.
"""
import json
import subprocess
import sys

import numpy as np

SR = 8000


def load(path):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-map", "0:a:0", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def envelope(x, hop=8):  # 1 ms
    n = len(x) // hop
    return np.abs(x[: n * hop]).reshape(n, hop).mean(1)


def xcorr(a, b):
    """Lag such that b[t] ~ a[t + lag], and the normalized peak."""
    a = (a - a.mean()) / (a.std() + 1e-9)
    b = (b - b.mean()) / (b.std() + 1e-9)
    n = 1
    while n < len(a) + len(b):
        n *= 2
    c = np.fft.irfft(np.fft.rfft(a, n) * np.conj(np.fft.rfft(b, n)), n)
    lags = np.concatenate([np.arange(0, n // 2), np.arange(-n // 2, 0)])
    i = int(np.argmax(c))
    return int(lags[i]), float(c[i] / max(1, min(len(a), len(b))))


def main():
    video, recs = sys.argv[1], sys.argv[2:]
    v = load(video)
    best = {"rec": None, "offsetMs": 0, "score": 0.0}
    if len(v) < SR:
        return print(json.dumps(best))
    rough = []
    for path in recs:
        r = load(path)
        if len(r) < SR:
            continue
        lag, score = xcorr(envelope(r), envelope(v))
        rough.append((score, path, lag, r))
    for _, path, lag, r in sorted(rough, key=lambda x: -x[0])[:4]:
        s0 = lag * 8
        lo, vo = max(0, s0), max(0, -s0)
        seg_r = r[lo : lo + len(v) - vo]
        seg_v = v[vo : vo + len(seg_r)]
        if len(seg_r) < SR:
            continue
        fine, score = xcorr(seg_r, seg_v)
        if score > best["score"]:
            best = {"rec": path, "offsetMs": round((lo + fine - vo) / SR * 1000, 1), "score": round(score, 3)}
    print(json.dumps(best))


main()
