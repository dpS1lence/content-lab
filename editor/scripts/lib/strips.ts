/**
 * What the timeline editor shows on its blocks: a filmstrip per footage file (one sprite image of small
 * frames) and loudness peaks for music. Both are generated once with ffmpeg and cached next to the footage.
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Project } from "../../src/lab/schema";
import { energyEnvelope } from "./analyze";
import { loadLibrary } from "./library";
import { FOOTAGE_ROOT, exec, workDir } from "./store";

export type Filmstrip = { url: string; intervalMs: number; count: number; tileW: number; tileH: number };

const TILE_H = 96;
const exists = (p: string) => fs.access(p).then(() => true, () => false);

export const filmstrips = async (p: Project): Promise<Record<string, Filmstrip>> => {
  const out: Record<string, Filmstrip> = {};
  await fs.mkdir(workDir(p.id), { recursive: true });
  for (const f of p.footage.filter((x) => x.kind !== "audio")) {
    // Aim for a frame every 0.5 s; long takes get fewer so the sprite stays a sane size.
    const intervalMs = Math.max(500, Math.ceil(f.durationMs / 240 / 100) * 100);
    const count = Math.max(1, Math.ceil(f.durationMs / intervalMs));
    const name = `filmstrip-${f.id}-${intervalMs}.jpg`;
    const abs = path.join(workDir(p.id), name);
    const meta = abs + ".json";
    if (!(await exists(abs)) || !(await exists(meta))) {
      await exec("ffmpeg", ["-v", "error", "-y", "-i", path.join(FOOTAGE_ROOT, f.file), "-vf", `fps=${1000 / intervalMs},scale=-2:${TILE_H},tile=${count}x1`, "-frames:v", "1", "-q:v", "6", abs]);
      const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", abs]);
      const [w, h] = stdout.trim().split(",").map(Number);
      await fs.writeFile(meta, JSON.stringify({ tileW: w / count, tileH: h }));
    }
    const m = JSON.parse(await fs.readFile(meta, "utf8")) as { tileW: number; tileH: number };
    out[f.id] = { url: `/footage/${p.id}/work/${name}`, intervalMs, count, ...m };
  }
  return out;
};

/** Loudness of a library sound/music asset every 50 ms (dB), for drawing its waveform. */
export const assetPeaks = async (assetId: string): Promise<{ hopMs: number; db: number[] } | null> => {
  const a = (await loadLibrary()).find((x) => x.id === assetId);
  if (!a) return null;
  const dir = path.join(FOOTAGE_ROOT, "_library", ".peaks");
  const cache = path.join(dir, `${assetId}.json`);
  if (await exists(cache)) return JSON.parse(await fs.readFile(cache, "utf8"));
  const peaks = { hopMs: 50, db: (await energyEnvelope(path.join(FOOTAGE_ROOT, a.file))).map((v) => Math.round(v * 10) / 10) };
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(cache, JSON.stringify(peaks));
  return peaks;
};
