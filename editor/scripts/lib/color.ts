/**
 * Color matching between clips (`lab match`). Clips filmed in different places come out with different white
 * balance and exposure; the one thing they share is the speaker's face. So: measure the skin tone of every
 * camera file (inside the tracked face box), take the median clip as the target, and give each clip the
 * channel gains (white balance) and gamma (exposure) that bring its skin to that target. The grade is baked
 * in by conform() in the same re-encode as the HDR conversion, always from the untouched raw file.
 */
import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { faceAt, type FootageAnalysis } from "../../src/lab/analysis";
import type { Footage } from "../../src/lab/schema";
import { FOOTAGE_ROOT, probe, sdrChain, type Grade } from "./store";

export type Rgb = [number, number, number];

/** The untouched camera file of a footage entry (not the .cfr / .voice copies made from it). */
export const rawOf = async (f: Footage): Promise<string | undefined> => {
  const dir = path.dirname(path.join(FOOTAGE_ROOT, f.original ?? f.file));
  const names = (await fs.readdir(dir)).filter((n) => n.startsWith(`${f.id}.`) && !/\.(cfr|voice|sync|mic)\./.test(n));
  return names[0] ? path.join(dir, names[0]) : undefined;
};

const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];

/** Median skin color (0..255, display-referred) of the tracked face across the file; undefined without a face. */
export const skinTone = async (raw: string, a: FootageAnalysis | undefined): Promise<Rgb | undefined> => {
  if (!a?.faces?.samples.some(Boolean)) return undefined;
  const info = await probe(raw);
  if (!info.width || !info.height) return undefined;
  const H = 240;
  const W = Math.round((H * info.width) / info.height / 2) * 2;
  const sdr = await sdrChain(raw);
  const buf = await new Promise<Buffer>((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", ...sdr.input, "-i", raw, "-an", "-vf", [...sdr.filters, "fps=2", `scale=${W}:${H}`].join(","), "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
    const chunks: Buffer[] = [];
    ff.stdout.on("data", (c: Buffer) => chunks.push(c));
    ff.on("error", reject);
    ff.on("close", () => resolve(Buffer.concat(chunks)));
  });
  const size = W * H * 3;
  const perFrame: Rgb[] = [];
  for (let k = 0; (k + 1) * size <= buf.length; k++) {
    const face = faceAt(a, k * 500 + 250);
    if (!face) continue;
    // Inner part of the box: cheeks and nose, not hair, background or the collar.
    const x0 = Math.max(0, Math.round((face.x + face.w * 0.22) * W));
    const x1 = Math.min(W, Math.round((face.x + face.w * 0.78) * W));
    const y0 = Math.max(0, Math.round((face.y + face.h * 0.3) * H));
    const y1 = Math.min(H, Math.round((face.y + face.h * 0.85) * H));
    const px: { y: number; c: Rgb }[] = [];
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = k * size + (y * W + x) * 3;
        const c: Rgb = [buf[i], buf[i + 1], buf[i + 2]];
        px.push({ y: 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], c });
      }
    if (px.length < 40) continue;
    // Drop the darkest quarter (brows, moustache, glasses frame) and the brightest 15% (glare).
    px.sort((p, q) => p.y - q.y);
    const kept = px.slice(Math.floor(px.length * 0.25), Math.floor(px.length * 0.85));
    perFrame.push([0, 1, 2].map((ch) => kept.reduce((s, p) => s + p.c[ch], 0) / kept.length) as Rgb);
  }
  if (perFrame.length < 3) return undefined;
  return [0, 1, 2].map((ch) => median(perFrame.map((c) => c[ch]))) as Rgb;
};

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const luma = (c: Rgb) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

/** Grades that bring every clip's skin tone to the median clip's. `strength` 0 = untouched, 1 = identical skin. */
export const matchGrades = (skin: Record<string, Rgb>, strength = 0.8): { target: Rgb; grades: Record<string, Grade> } => {
  const all = Object.values(skin);
  const tRg = median(all.map((c) => c[0] / c[1]));
  const tBg = median(all.map((c) => c[2] / c[1]));
  const tY = median(all.map(luma));
  const grades: Record<string, Grade> = {};
  for (const [id, c] of Object.entries(skin)) {
    const gr = clamp(Math.pow(tRg / (c[0] / c[1]), strength), 0.8, 1.25);
    const gb = clamp(Math.pow(tBg / (c[2] / c[1]), strength), 0.8, 1.25);
    // White balance only: keep the skin's brightness, exposure is the gamma's job (it protects highlights).
    const k = luma(c) / luma([c[0] * gr, c[1], c[2] * gb]);
    const y = clamp(luma(c), 0.02, 0.98);
    const wanted = Math.pow(y, 1 - strength) * Math.pow(tY, strength);
    grades[id] = { r: gr * k, g: k, b: gb * k, gamma: clamp(Math.log(y) / Math.log(wanted), 0.75, 1.35) };
  }
  return { target: [tRg * tY * 255, tY * 255, tBg * tY * 255].map((x) => Math.round(x)) as Rgb, grades };
};
