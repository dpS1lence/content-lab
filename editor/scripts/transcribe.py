"""Transcription for Windows, Linux and Intel Macs (faster-whisper; Apple silicon uses mlx-whisper instead).

Usage (run through uv, which brings the Python and the package):
  uv run --python 3.12 --with faster-whisper transcribe.py <media> <out-dir> [--model M] [--language bg]
      [--prompt "..."] [--words] [--device auto|cpu|cuda]

Writes <out-dir>/transcript.json in mlx-whisper's shape ({text, language, segments: [{start, end, text,
words: [{word, start, end, probability}]}]}; words keep Whisper's leading space) and <out-dir>/transcript.txt.
A GPU (CUDA) is used when one works; otherwise the CPU, which is several times slower than a Mac's GPU.
"""
import argparse
import json
import os
import subprocess
import sys

import numpy as np
from faster_whisper import WhisperModel

ap = argparse.ArgumentParser()
ap.add_argument("media")
ap.add_argument("out")
ap.add_argument("--model", default="large-v3-turbo")
ap.add_argument("--language", default=None)
ap.add_argument("--prompt", default=None)
ap.add_argument("--words", action="store_true")
ap.add_argument("--device", default=os.environ.get("LAB_WHISPER_DEVICE", "auto"))
a = ap.parse_args()


def load(device):
    if device == "cpu":
        return WhisperModel(a.model, device="cpu", compute_type="int8", cpu_threads=os.cpu_count() or 4)
    return WhisperModel(a.model, device="cuda", compute_type="float16")


def audio():
    # Decode with ffmpeg (always installed) rather than faster-whisper's PyAV, whose API changes between versions.
    pcm = subprocess.run(["ffmpeg", "-v", "error", "-nostdin", "-i", a.media, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(pcm, dtype=np.float32)


samples = audio()


def run(model):
    segments, info = model.transcribe(
        samples,
        language=a.language or None,
        initial_prompt=a.prompt or None,
        word_timestamps=a.words,
        condition_on_previous_text=False,
        beam_size=5,
    )
    out = []
    for s in segments:  # a generator: the work happens here
        seg = {"start": round(s.start, 3), "end": round(s.end, 3), "text": s.text}
        if a.words:
            seg["words"] = [
                {"word": w.word, "start": round(w.start, 3), "end": round(w.end, 3), "probability": round(w.probability, 4)}
                for w in (s.words or [])
            ]
        out.append(seg)
    return out, info


segments = info = None
if a.device in ("auto", "cuda"):
    try:
        segments, info = run(load("cuda"))
        print("transcribe: GPU (CUDA)", file=sys.stderr)
    except Exception as e:  # no NVIDIA GPU, or CUDA/cuDNN libraries missing
        if a.device == "cuda":
            raise
        print(f"transcribe: no usable GPU ({str(e).splitlines()[0][:120]}), using the CPU", file=sys.stderr)
if segments is None:
    segments, info = run(load("cpu"))

os.makedirs(a.out, exist_ok=True)
text = "".join(s["text"] for s in segments).strip()
with open(os.path.join(a.out, "transcript.json"), "w", encoding="utf-8") as f:
    json.dump({"text": text, "language": info.language, "segments": segments}, f, ensure_ascii=False)
with open(os.path.join(a.out, "transcript.txt"), "w", encoding="utf-8") as f:
    f.write(text + "\n")
