#!/usr/bin/env bash
# One-time setup for the free local stack. Safe to re-run.
#   npm run setup            → everything the planner and the editor run locally:
#                              yt-dlp, mlx-whisper (captions), PySceneDetect, DeepFilterNet, a better local text model
#   npm run setup -- images  → also the local image model (mflux + Z-Image Turbo, ~6 GB download, then ~30 s per sketch)
set -euo pipefail
cd "$(dirname "$0")/.."

say() { printf "\n\033[1;35m▸ %s\033[0m\n" "$1"; }

command -v uv >/dev/null || { echo "Needs uv: brew install uv"; exit 1; }
command -v ffmpeg >/dev/null || { say "Installing ffmpeg"; brew install ffmpeg; }
BIN="$HOME/.local/bin"
mkdir -p "$BIN"

say "yt-dlp (downloads TikTok / Instagram / YouTube videos for analysis)"
uv tool install --upgrade yt-dlp

if ! command -v mlx_whisper >/dev/null && [ ! -x "$HOME/.local/bin/mlx_whisper" ]; then
  say "mlx-whisper (transcribes saved videos, runs on the Mac's GPU)"
  uv tool install mlx-whisper
fi

if ! command -v scenedetect >/dev/null && [ ! -x "$BIN/scenedetect" ]; then
  say "PySceneDetect (finds the shots in imported footage)"
  uv tool install scenedetect --with opencv-python-headless
fi

DF_VERSION=0.5.6
if [ ! -x "$BIN/deep-filter" ] && ! command -v deep-filter >/dev/null; then
  case "$(uname -s)-$(uname -m)" in
    Darwin-arm64) DF_TARGET=aarch64-apple-darwin ;;
    Darwin-x86_64) DF_TARGET=x86_64-apple-darwin ;;
    Linux-x86_64) DF_TARGET=x86_64-unknown-linux-musl ;;
    Linux-aarch64) DF_TARGET=aarch64-unknown-linux-gnu ;;
    *) DF_TARGET= ;;
  esac
  if [ -n "$DF_TARGET" ]; then
    say "DeepFilterNet $DF_VERSION (AI noise removal for phone audio)"
    curl -fsSL -o "$BIN/deep-filter" "https://github.com/Rikorose/DeepFilterNet/releases/download/v$DF_VERSION/deep-filter-$DF_VERSION-$DF_TARGET"
    chmod +x "$BIN/deep-filter"
    xattr -d com.apple.quarantine "$BIN/deep-filter" 2>/dev/null || true
  else
    echo "DeepFilterNet: no build for this machine; voices are cleaned with ffmpeg only."
  fi
fi

if ! xcode-select -p >/dev/null 2>&1 && [ "$(uname -s)" = "Darwin" ]; then
  echo "Face tracking needs Xcode's command line tools: run  xcode-select --install"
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
say "Done. Check what's ready with: npm run doctor   ·   start with: npm run labs  →  http://localhost:4500"
