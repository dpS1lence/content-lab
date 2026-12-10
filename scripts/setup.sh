#!/usr/bin/env bash
# One-time setup for the free local stack. Safe to re-run.
#   npm run setup            → yt-dlp (TikTok/IG downloads) + a better local text model
#   npm run setup -- images  → also the local image model (mflux + Z-Image Turbo, ~6 GB download, then ~30 s per sketch)
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf "\n\033[1;35m▸ %s\033[0m\n" "$1"; }

command -v uv >/dev/null || { echo "Needs uv: brew install uv"; exit 1; }
command -v ffmpeg >/dev/null || { say "Installing ffmpeg"; brew install ffmpeg; }

say "yt-dlp (downloads TikTok / Instagram / YouTube videos for analysis)"
uv tool install --upgrade yt-dlp

if ! command -v mlx_whisper >/dev/null && [ ! -x "$HOME/.local/bin/mlx_whisper" ]; then
  say "mlx-whisper (transcribes saved videos, runs on the Mac's GPU)"
  uv tool install mlx-whisper
fi

if command -v ollama >/dev/null; then
  MODEL="${OLLAMA_MODEL:-gemma4:12b}"
  say "Local text model: $MODEL (better storyboards than the small default; ~7 GB once)"
  ollama pull "$MODEL"
else
  echo "Ollama not found: install it from https://ollama.com (free), then re-run."
fi

if [ "${1:-}" = "images" ]; then
  say "mflux (local image model on Apple Silicon)"
  uv tool install --upgrade mflux
  say "Downloading Z-Image Turbo and drawing a test frame (first run takes a while)"
  "$HOME/.local/bin/mflux-generate-z-image-turbo" --prompt "rough pencil storyboard sketch of a tennis player falling on a court, vertical frame" \
    --width 576 --height 1024 --steps 9 -q 4 --seed 1 --output /tmp/content-lab-test.png
  echo "Test frame: /tmp/content-lab-test.png"
fi

[ -f .env ] || cp .env.example .env
say "Done. Start the lab with: npm run lab  →  http://localhost:4500"
