#!/usr/bin/env bash
# Prepare a video for editing: transcript with word timestamps, scene list,
# one thumbnail per scene, and a Remotion-ready captions file.
#
# Usage: scripts/prep.sh path/to/video.mp4 [whisper-model]
# Output: work/<name>/  (transcript.json, captions.srt, scenes.csv, scenes/*.jpg)
#         public/<name>.mp4 + public/<name>.captions.json  (for Remotion)
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

SRC="${1:?usage: scripts/prep.sh video.mp4 [model]}"
MODEL="${2:-mlx-community/whisper-large-v3-turbo}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NAME="$(basename "${SRC%.*}")"
OUT="$ROOT/work/$NAME"
mkdir -p "$OUT/scenes" "$ROOT/public"

echo "==> Probe"
ffprobe -v error -show_entries format=duration:stream=codec_type,width,height,r_frame_rate \
  -of compact "$SRC" | tee "$OUT/probe.txt"

echo "==> Extract audio (16 kHz mono)"
ffmpeg -v error -y -i "$SRC" -vn -ac 1 -ar 16000 "$OUT/audio.wav"

echo "==> Transcribe ($MODEL)"
mlx_whisper "$OUT/audio.wav" --model "$MODEL" --word-timestamps True \
  --output-format all --output-dir "$OUT" --output-name transcript --verbose False

echo "==> Detect scenes + thumbnails"
if ffprobe -v error -select_streams v -show_entries stream=index -of csv=p=0 "$SRC" | grep -q .; then
  scenedetect -q -i "$SRC" -o "$OUT" detect-adaptive \
    list-scenes -f scenes.csv save-images -n 1 -o "$OUT/scenes" || echo "(scene detection skipped)"
fi

echo "==> Remotion assets"
cp "$SRC" "$ROOT/public/$NAME.mp4"
python3 "$ROOT/scripts/whisper_to_captions.py" "$OUT/transcript.json" > "$ROOT/public/$NAME.captions.json"

echo "Done -> $OUT"
