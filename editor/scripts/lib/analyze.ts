/**
 * Footage + music analysis for the rhythm engine and face tracking (Node side).
 *  - energy:  speech loudness envelope from ffmpeg PCM (50 ms hop)
 *  - faces:   Apple Vision tracker on a Mac (scripts/face/face.swift, compiled once into work/bin/face);
 *             MediaPipe elsewhere (scripts/face/vision.py through uv), same output
 *  - beats:   librosa via uv (scripts/beats.py): bpm, beats, downbeats, drops of a music asset
 * Results: projects/<id>/analysis/<footageId>.json (small, in git) and asset.music (library index).
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { FootageAnalysis, type Analysis } from "../../src/lab/analysis";
import { IS_MAC, tool } from "../../../shared/platform";
import type { Footage, Project } from "../../src/lab/schema";
import { loadLibrary, upsertAsset } from "./library";
import { FOOTAGE_ROOT, REPO, exec, projectDir, workDir } from "./store";

const HOP_MS = 50;
const FACE_HOP_MS = 200;
const file = (id: string, footageId: string) => path.join(projectDir(id), "analysis", `${footageId}.json`);

export const loadAnalysis = async (p: Project): Promise<Analysis> => {
  const out: Analysis = {};
  for (const f of p.footage) {
    const j = await fs.readFile(file(p.id, f.id), "utf8").catch(() => null);
    if (j) out[f.id] = FootageAnalysis.parse(JSON.parse(j));
  }
  return out;
};

const save = async (id: string, footageId: string, a: FootageAnalysis) => {
  await fs.mkdir(path.dirname(file(id, footageId)), { recursive: true });
  await fs.writeFile(file(id, footageId), JSON.stringify(a) + "\n");
};

/** Loudness envelope (dB per HOP_MS window) of a file's audio: 16 kHz mono float PCM straight from ffmpeg. */
export const energyEnvelope = (abs: string): Promise<number[]> =>
  new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-i", abs, "-vn", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"]);
    const win = (16000 * HOP_MS) / 1000;
    const db: number[] = [];
    let acc = 0;
    let n = 0;
    let rest = Buffer.alloc(0);
    ff.stdout.on("data", (chunk: Buffer) => {
      const buf = Buffer.concat([rest, chunk]);
      const usable = buf.length - (buf.length % 4);
      for (let i = 0; i < usable; i += 4) {
        const v = buf.readFloatLE(i);
        acc += v * v;
        if (++n === win) {
          db.push(Math.round(10 * Math.log10(acc / n + 1e-10) * 10) / 10);
          acc = 0;
          n = 0;
        }
      }
      rest = buf.subarray(usable);
    });
    ff.on("error", reject);
    ff.on("close", (code) => (code === 0 ? resolve(db) : reject(new Error(`ffmpeg exited ${code}`))));
  });

/** Compile a Vision tool from scripts/face/<name>.swift once (swiftc ships with Xcode / the command line tools). */
export const swiftTool = async (name: VisionTool) => {
  const bin = path.join(REPO, "work", "bin", name);
  const src = path.join(REPO, `scripts/face/${name}.swift`);
  const [b, s] = await Promise.all([fs.stat(bin).catch(() => null), fs.stat(src)]);
  if (!b || b.mtimeMs < s.mtimeMs) {
    await fs.mkdir(path.dirname(bin), { recursive: true });
    await exec("swiftc", ["-O", "-suppress-warnings", src, "-o", bin], { maxBuffer: 16 * 1024 * 1024 });
  }
  return bin;
};
type VisionTool = "face" | "cutout" | "people";
/** Python packages for the non-Apple version of each tool (scripts/face/vision.py). */
const PY_DEPS: Record<VisionTool, string[]> = { face: ["mediapipe>=0.10.14,<0.11"], cutout: ["rembg[cpu]>=2.0.60,<3", "pillow"], people: ["rembg[cpu]>=2.0.60,<3", "pillow"] };

/**
 * Run a vision tool and return its stdout. Apple Vision (Swift) on a Mac; on Windows/Linux, or on a Mac
 * without Xcode's command line tools, the Python version (MediaPipe / rembg via uv, models fetched once).
 */
export const visionTool = async (name: VisionTool, args: string[]) => {
  const big = { maxBuffer: 64 * 1024 * 1024 };
  if (IS_MAC) {
    const bin = await swiftTool(name).catch(() => null);
    if (bin) return (await exec(bin, args, big)).stdout;
  }
  const py = path.join(REPO, "scripts/face/vision.py");
  const extra = name === "face" ? [path.join(REPO, "work", "models")] : [];
  const deps = PY_DEPS[name].flatMap((d) => ["--with", d]);
  return (await exec(tool("uv"), ["run", "--quiet", "--python", "3.12", ...deps, py, name, ...args, ...extra], { ...big, timeout: 30 * 60 * 1000 })).stdout;
};

/** Cut the subject out of an image (Vision foreground mask / rembg), cropped to it, as a transparent PNG. */
export const cutout = async (src: string, out: string) => {
  await visionTool("cutout", [src, out]);
  return out;
};

/**
 * Face track of a video. Eye openness is normalized per clip (1 = this speaker's usual open eyes,
 * < 0.35 = blink), since eye shape differs between people and lenses.
 */
export const trackFaces = async (abs: string): Promise<NonNullable<FootageAnalysis["faces"]>> => {
  const stdout = await visionTool("face", [abs, String(FACE_HOP_MS)]);
  const raw = JSON.parse(stdout) as { hopMs: number; samples: ([number, number, number, number, number] | null)[] };
  const eyes = raw.samples.flatMap((s) => (s && s[4] > 0 ? [s[4]] : [])).sort((a, b) => a - b);
  const usual = eyes[Math.floor(eyes.length * 0.6)] ?? 0.3;
  return {
    hopMs: raw.hopMs,
    samples: raw.samples.map((s) => (s ? [s[0], s[1], s[2], s[3], s[4] < 0 ? 1 : Math.min(1, Math.round((s[4] / usual) * 100) / 100)] : null)),
  };
};

/** Analyze footage (energy for anything with sound, faces for camera/b-roll). Skips done work unless force. */
export const analyzeFootage = async (p: Project, opts: { force?: boolean; only?: string; log?: (s: string) => void } = {}) => {
  const log = opts.log ?? console.log;
  const have = await loadAnalysis(p);
  for (const f of p.footage.filter((x) => !opts.only || x.id === opts.only)) {
    const abs = path.join(FOOTAGE_ROOT, f.file);
    // Energy from the untouched recording: voice compression flattens exactly the dynamics we read.
    const raw = path.join(FOOTAGE_ROOT, f.original ?? f.file);
    const a: FootageAnalysis = opts.force ? {} : { ...(have[f.id] ?? {}) };
    if (!a.energy && f.kind !== "screen") {
      a.energy = { hopMs: HOP_MS, db: await energyEnvelope(raw) };
      log(`[${f.id}] energy envelope (${a.energy.db.length} samples)`);
    }
    if (!a.faces && (f.kind === "camera" || f.kind === "broll")) {
      try {
        a.faces = await trackFaces(abs);
        const found = a.faces.samples.filter(Boolean).length;
        log(`[${f.id}] face found in ${Math.round((found / Math.max(1, a.faces.samples.length)) * 100)}% of frames`);
      } catch (e) {
        log(`[${f.id}] face tracking skipped: ${(e as Error).message.split("\n")[0]}`);
      }
    }
    await save(p.id, f.id, a);
  }
};

/** Beat grid + drops for a music asset (cached on the asset). */
export const analyzeMusic = async (assetId: string, opts: { force?: boolean } = {}) => {
  const a = (await loadLibrary()).find((x) => x.id === assetId);
  if (!a) throw new Error(`No asset ${assetId}`);
  if (a.music && !opts.force) return a;
  const tmp = path.join(workDir("_music"), `${assetId}.wav`);
  await fs.mkdir(path.dirname(tmp), { recursive: true });
  await exec("ffmpeg", ["-v", "error", "-y", "-i", path.join(FOOTAGE_ROOT, a.file), "-ac", "1", "-ar", "22050", tmp]);
  try {
    const { stdout } = await exec(tool("uv"), ["run", "--quiet", "--python", "3.12", "--with", "librosa", path.join(REPO, "scripts/beats.py"), tmp], { maxBuffer: 16 * 1024 * 1024 });
    return upsertAsset({ ...a, music: JSON.parse(stdout) });
  } finally {
    await fs.rm(tmp, { force: true });
  }
};

/** Footage that still needs analysis (for status / warnings). */
export const missingAnalysis = async (p: Project): Promise<Footage[]> => {
  const have = await loadAnalysis(p);
  return p.footage.filter((f) => f.kind !== "screen" && !have[f.id]?.energy);
};
