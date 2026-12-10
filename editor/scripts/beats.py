"""Music analysis for the rhythm engine: beat grid, downbeats and "drops" (big energy jumps).

Run through uv so librosa never touches the system Python:
  uv run --quiet --python 3.12 --with librosa scripts/beats.py <audio>
Prints JSON: {"bpm": 122.4, "beats": [ms...], "downbeats": [ms...], "drops": [ms...]}
"""
import json
import sys

import librosa
import numpy as np

path = sys.argv[1]
y, sr = librosa.load(path, sr=22050, mono=True)
hop = 512
onset = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset, sr=sr, hop_length=hop, units="frames")
beat_ms = [int(round(t * 1000)) for t in librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop)]

# Downbeats: the beat phase (of 4) with the strongest average onset is "the one".
if len(beat_frames) >= 8:
    strength = onset[np.clip(beat_frames, 0, len(onset) - 1)]
    phase = int(np.argmax([strength[k::4].mean() for k in range(4)]))
    downbeats = beat_ms[phase::4]
else:
    downbeats = beat_ms[::4]

# Drops: downbeats where the 2-s RMS after is much louder than the 2-s RMS before (build → hit).
rms = librosa.feature.rms(y=y, hop_length=hop)[0]
fps = sr / hop
def window(ms, sec):
    i = int(ms / 1000 * fps)
    a, b = (i, i + int(sec * fps)) if sec > 0 else (i + int(sec * fps), i)
    seg = rms[max(0, a):max(0, b)]
    return float(seg.mean()) if len(seg) else 0.0
scores = []
for ms in downbeats:
    before, after = window(ms, -2.0), window(ms, 2.0)
    if before > 0:
        scores.append((after / before, ms))
scores.sort(reverse=True)
drops = sorted(ms for ratio, ms in scores[:6] if ratio >= 1.35)

bpm = float(np.atleast_1d(tempo)[0])
print(json.dumps({"bpm": round(bpm, 1), "beats": beat_ms, "downbeats": downbeats, "drops": drops}))
