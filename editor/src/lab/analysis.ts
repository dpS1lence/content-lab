/**
 * Per-footage analysis (projects/<id>/analysis/<footageId>.json), written by `lab analyze` / ingest:
 *  - energy: speech loudness envelope (dB, every `hopMs`), drives the rhythm engine
 *  - faces:  face box + eyes-open per sample (source-normalized, y down), from Apple Vision
 * Pure helpers only (shared by Remotion, the CLI and the retention check). Times are SOURCE ms.
 */
import { z } from "zod";

/** [x, y, w, h, eyesOpen 0..1] in source-normalized coords (0..1, origin top-left); null = no face. */
export const FaceSample = z.tuple([z.number(), z.number(), z.number(), z.number(), z.number()]).nullable();

export const FootageAnalysis = z.object({
  energy: z.object({ hopMs: z.number(), db: z.array(z.number()) }).optional(),
  faces: z.object({ hopMs: z.number(), samples: z.array(FaceSample) }).optional(),
});
export type FootageAnalysis = z.infer<typeof FootageAnalysis>;
export type Analysis = Record<string, FootageAnalysis>;

export type Face = { x: number; y: number; w: number; h: number; eyes: number };

const SILENCE_DB = -60;

/** Mean loudness (dB) over [fromMs, toMs) of the source; undefined when there's no envelope. */
export const energyDb = (a: FootageAnalysis | undefined, fromMs: number, toMs: number): number | undefined => {
  const e = a?.energy;
  if (!e?.db.length) return undefined;
  const i0 = Math.max(0, Math.floor(fromMs / e.hopMs));
  const i1 = Math.min(e.db.length, Math.max(i0 + 1, Math.ceil(toMs / e.hopMs)));
  if (i0 >= e.db.length) return undefined;
  // Average in the power domain so a short shout counts more than a long murmur.
  let p = 0;
  for (let i = i0; i < i1; i++) p += Math.pow(10, Math.max(SILENCE_DB, e.db[i]) / 10);
  return 10 * Math.log10(p / (i1 - i0));
};

/** Face at a source time (nearest sample within 400 ms). */
export const faceAt = (a: FootageAnalysis | undefined, ms: number): Face | undefined => {
  const f = a?.faces;
  if (!f?.samples.length) return undefined;
  const i = Math.round(ms / f.hopMs);
  for (const d of [0, -1, 1, -2, 2]) {
    const s = f.samples[i + d];
    if (s && Math.abs((i + d) * f.hopMs - ms) <= 400) return { x: s[0], y: s[1], w: s[2], h: s[3], eyes: s[4] };
  }
  return undefined;
};

/** Median face over a source range: a steady framing target for one shot (ignores outliers / brief misses). */
export const faceIn = (a: FootageAnalysis | undefined, fromMs: number, toMs: number): Face | undefined => {
  const f = a?.faces;
  if (!f?.samples.length) return undefined;
  const got: Face[] = [];
  for (let i = Math.max(0, Math.floor(fromMs / f.hopMs)); i <= Math.min(f.samples.length - 1, Math.ceil(toMs / f.hopMs)); i++) {
    const s = f.samples[i];
    if (s) got.push({ x: s[0], y: s[1], w: s[2], h: s[3], eyes: s[4] });
  }
  if (got.length < 2) return undefined;
  const med = (k: keyof Face) => got.map((g) => g[k]).sort((p, q) => p - q)[Math.floor(got.length / 2)];
  return { x: med("x"), y: med("y"), w: med("w"), h: med("h"), eyes: med("eyes") };
};

/** True when the speaker is mid-blink at `ms` (never start a shot on closed eyes). */
export const blinkAt = (a: FootageAnalysis | undefined, ms: number) => {
  const f = faceAt(a, ms);
  return f ? f.eyes < 0.35 : false;
};

/**
 * Where a source-normalized point lands in the frame when the source is drawn `object-fit: cover`
 * with `objectPosition` (px, py as 0..1). Returns frame-normalized coords.
 */
export const coverMap = (sx: number, sy: number, srcW: number, srcH: number, W: number, H: number, px = 0.5, py = 0.5) => {
  const k = Math.max(W / srcW, H / srcH);
  const dw = srcW * k;
  const dh = srcH * k;
  const ox = (W - dw) * px;
  const oy = (H - dh) * py;
  return { x: (sx * dw + ox) / W, y: (sy * dh + oy) / H, k };
};

/**
 * Framing for a face in a cover-fit source: the object-position that keeps the face in the crop
 * (centered horizontally, or at `wantX`, when the source is wider than the frame; eyes a third down when taller),
 * and the face center in frame coords (zoom origin).
 */
export const coverFocus = (face: Face, srcW: number, srcH: number, W: number, H: number, wantX = 0.5) => {
  const k = Math.max(W / srcW, H / srcH);
  const spareX = srcW * k - W; // px of source hidden left+right
  const spareY = srcH * k - H;
  const cx = face.x + face.w / 2;
  const cy = face.y + face.h * 0.42; // eye line, not the chin
  const solve = (spare: number, center: number, size: number, want: number) =>
    spare <= 1 ? 0.5 : Math.min(1, Math.max(0, (center * size * k - want) / spare));
  const px = solve(spareX, cx, srcW, W * wantX);
  const py = solve(spareY, cy, srcH, H * 0.36);
  const at = coverMap(cx, cy, srcW, srcH, W, H, px, py);
  return { px, py, x: Math.min(1, Math.max(0, at.x)), y: Math.min(1, Math.max(0, at.y)), faceH: face.h * srcH * k / H };
};

/** Highest zoom that never upsamples past ~10 % (4K sources earn tighter punch-ins). */
export const cleanScale = (srcW: number | undefined, srcH: number | undefined, W: number, H: number) =>
  srcW && srcH ? Math.max(1, 1.1 / Math.max(W / srcW, H / srcH)) : 1.14;
