/**
 * Speech to text, one interface on every system:
 *  - mlx:    mlx-whisper on the Mac's GPU (Apple silicon; the fast path)
 *  - faster: faster-whisper (editor/scripts/transcribe.py through uv) on Windows, Linux and Intel Macs:
 *            an NVIDIA GPU when CUDA works, else the CPU (several times slower)
 * Both write <outDir>/transcript.json in mlx-whisper's shape (segments with word timestamps).
 * LAB_TRANSCRIBER=mlx|faster picks one; LAB_WHISPER_MODEL overrides the model.
 */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { APPLE_SILICON, findTool, tool } from "./platform.ts";

const exec = promisify(execFile);

export type WhisperWord = { word: string; start: number; end: number; probability?: number };
export type WhisperJson = { text: string; language?: string; segments: { start: number; end: number; text: string; words?: WhisperWord[] }[] };

const want = process.env.LAB_TRANSCRIBER;
export const TRANSCRIBER: "mlx" | "faster" = want === "mlx" || want === "faster" ? want : APPLE_SILICON ? "mlx" : "faster";

/** The model: mlx-community's turbo on a Mac, faster-whisper's turbo elsewhere (a mlx-community/ name only fits mlx). */
export const WHISPER_MODEL = (() => {
  const m = process.env.LAB_WHISPER_MODEL;
  if (TRANSCRIBER === "mlx") return m ?? "mlx-community/whisper-large-v3-turbo";
  return m && !m.startsWith("mlx-community/") ? m : "large-v3-turbo";
})();

export const TRANSCRIBE_PY = path.resolve(import.meta.dirname, "../editor/scripts/transcribe.py");
/** faster-whisper's package, as uv installs it (cached after the first run). */
export const FASTER_WHISPER = "faster-whisper>=1.1,<2";

/** Can this machine transcribe? (mlx: the mlx_whisper command; faster: uv, which fetches the rest on first use.) */
export const transcriberReady = () => (TRANSCRIBER === "mlx" ? !!findTool("mlx_whisper") : !!findTool("uv"));

/**
 * Transcribe a media file into outDir (transcript.json; transcript.txt too).
 * `words`: word timestamps (captions, cutting). Without them only the text is wanted (inspiration breakdowns).
 */
export const transcribe = async (
  media: string,
  outDir: string,
  opts: { language?: string; prompt?: string; words?: boolean; timeoutMs?: number } = {},
): Promise<WhisperJson> => {
  await fs.mkdir(outDir, { recursive: true });
  const run = { maxBuffer: 64 * 1024 * 1024, timeout: opts.timeoutMs, windowsHide: true };
  if (TRANSCRIBER === "mlx") {
    if (!opts.words) {
      await exec(tool("mlx_whisper"), [media, "--model", WHISPER_MODEL, "--output-format", "txt", "--output-dir", outDir, "--output-name", "transcript"], run);
      return { text: (await fs.readFile(path.join(outDir, "transcript.txt"), "utf8")).trim(), segments: [] };
    }
    await exec(
      tool("mlx_whisper"),
      [media, "--model", WHISPER_MODEL, ...(opts.language ? ["--language", opts.language] : []), "--initial-prompt", opts.prompt ?? "", "--word-timestamps", "True", "--output-format", "all", "--output-dir", outDir, "--output-name", "transcript", "--verbose", "False", "--condition-on-previous-text", "False"],
      run,
    );
  } else {
    await exec(
      tool("uv"),
      [
        "run", "--quiet", "--python", "3.12", "--with", FASTER_WHISPER, TRANSCRIBE_PY, media, outDir, "--model", WHISPER_MODEL,
        ...(opts.language ? ["--language", opts.language] : []),
        ...(opts.prompt ? ["--prompt", opts.prompt] : []),
        ...(opts.words ? ["--words"] : []),
      ],
      run,
    );
  }
  return JSON.parse(await fs.readFile(path.join(outDir, "transcript.json"), "utf8")) as WhisperJson;
};
