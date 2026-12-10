"""Convert mlx-whisper JSON (with word timestamps) to Remotion's Caption[] format."""
import json
import sys

data = json.load(open(sys.argv[1]))
captions = []
for seg in data.get("segments", []):
    for w in seg.get("words", []):
        start, end = int(w["start"] * 1000), int(w["end"] * 1000)
        captions.append({
            "text": w["word"],  # keeps Whisper's leading space, which Remotion uses to join words
            "startMs": start,
            "endMs": end,
            "timestampMs": (start + end) // 2,
            "confidence": w.get("probability"),
        })
json.dump(captions, sys.stdout, ensure_ascii=False, indent=1)
