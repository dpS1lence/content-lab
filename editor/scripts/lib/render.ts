/** Rendering through Remotion's Node APIs, shared by the CLI and the dashboard. */
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";
import fs from "node:fs/promises";
import path from "node:path";
import type { FORMATS, Project, ShortProps } from "../../src/lab/schema";
import { referencedAssets, visualHook } from "../../src/lab/sound";
import { loadAnalysis } from "./analyze";
import { assetsFor } from "./library";
import { log } from "./review";
import { REPO, exec, exportsDir, loadTranscripts, slugify } from "./store";

type Format = (typeof FORMATS)[number];

let bundlePromise: Promise<string> | null = null;
/** Bundle once per process (the dashboard reuses it across renders). */
export const getBundle = (fresh = false) => {
  if (!bundlePromise || fresh) {
    bundlePromise = bundle({ entryPoint: path.join(REPO, "src/index.ts"), publicDir: path.join(REPO, "public") });
  }
  return bundlePromise;
};

export type RenderJob = {
  format: Format;
  variant?: number;
  hook?: string;
  /** Fast half-resolution review render. */
  preview?: boolean;
  /** Output file name override (in exports/). */
  name?: string;
  /** Only render this frame range (inclusive), e.g. the first 10 s for option previews. */
  frameRange?: [number, number];
};

export const jobsFor = (p: Project, formats: Format[], variants: boolean): RenderJob[] => {
  const hooks = variants && p.overlays.hook?.variants.length ? [p.overlays.hook.text, ...p.overlays.hook.variants] : [undefined];
  return formats.flatMap((format) => hooks.map((hook, i) => ({ format, hook, variant: hooks.length > 1 ? i + 1 : undefined })));
};

export const renderProject = async (
  p: Project,
  job: RenderJob,
  onProgress?: (fraction: number) => void,
): Promise<string> => {
  const serveUrl = await getBundle();
  const inputProps: ShortProps & { hookOverride?: string } = {
    project: p,
    assets: await assetsFor(referencedAssets(p)),
    transcripts: await loadTranscripts(p),
    analysis: await loadAnalysis(p),
    format: job.format,
    hookOverride: job.hook,
  };
  const composition = await selectComposition({ serveUrl, id: "Short", inputProps });
  await fs.mkdir(exportsDir(p.id), { recursive: true });
  const name = job.name ?? (job.preview ? "_preview.mp4" : undefined) ?? `${slugify(p.title) || p.id}-${job.format}${job.variant ? `-hook${job.variant}` : ""}.mp4`;
  const out = path.join(exportsDir(p.id), name);
  await renderMedia({
    serveUrl,
    composition,
    inputProps,
    codec: "h264",
    crf: job.preview ? 26 : 18, // final: high quality, platforms re-encode anyway
    scale: job.preview ? 0.5 : 1,
    frameRange: job.frameRange ?? null,
    imageFormat: "jpeg",
    jpegQuality: 92,
    outputLocation: out,
    onProgress: ({ progress }) => onProgress?.(progress),
  });
  await normalizeLoudness(out);
  const black = await blackFrames(out);
  if (black.length) {
    const msg = `⚠ ${black.length} black flash(es) in ${path.basename(out)}: ${black.map(([a]) => `${a.toFixed(2)}s`).join(", ")}`;
    console.warn(msg);
    await log(p.id, msg, "warn").catch(() => undefined);
  }
  return out;
};

/** Post-render QA: near-black frames (a timeline gap or a missing asset shows up as one). */
export const blackFrames = async (file: string): Promise<[number, number][]> => {
  const { stderr } = await exec("ffmpeg", ["-hide_banner", "-i", file, "-vf", "blackdetect=d=0:pix_th=0.10:pic_th=0.90", "-an", "-f", "null", "-"], { maxBuffer: 32 * 1024 * 1024 });
  return [...stderr.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
};

/** Platforms play short-form at about -14 LUFS; normalize so we're not quieter than the feed. Video is copied. */
const normalizeLoudness = async (file: string) => {
  const tmp = file.replace(/\.mp4$/, ".norm.mp4");
  await exec("ffmpeg", ["-v", "error", "-y", "-i", file, "-c:v", "copy", "-af", "loudnorm=I=-14:TP=-1.5:LRA=11", "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", tmp]);
  await fs.rename(tmp, file);
};

/** First frame as the cover image (the hook is visible on it). */
export const renderCover = async (p: Project, format: Format = "vertical") => {
  const serveUrl = await getBundle();
  const inputProps = { project: p, assets: await assetsFor(referencedAssets(p)), transcripts: await loadTranscripts(p), analysis: await loadAnalysis(p), format };
  const composition = await selectComposition({ serveUrl, id: "Short", inputProps });
  const out = path.join(exportsDir(p.id), `cover-${format}.jpg`);
  // A text hook is readable on frame 1; a visual hook needs its entrance to land first (~0.6 s).
  const vh = p.overlays.hook ? undefined : visualHook(p.overlays);
  const frame = vh ? Math.min(composition.durationInFrames - 1, Math.round(((vh.atMs + 600) / 1000) * composition.fps)) : 1;
  await renderStill({ serveUrl, composition, inputProps, frame, output: out, imageFormat: "jpeg", jpegQuality: 90 });
  return out;
};

/** One frame of a (possibly modified) project, for option previews in the monitor. */
export const renderFrame = async (p: Project, frame: number, name: string, scale = 0.5) => {
  const serveUrl = await getBundle();
  const inputProps = { project: p, assets: await assetsFor(referencedAssets(p)), transcripts: await loadTranscripts(p), analysis: await loadAnalysis(p), format: "vertical" as Format };
  const composition = await selectComposition({ serveUrl, id: "Short", inputProps });
  await fs.mkdir(exportsDir(p.id), { recursive: true });
  const out = path.join(exportsDir(p.id), name);
  await renderStill({ serveUrl, composition, inputProps, frame, output: out, imageFormat: "jpeg", jpegQuality: 88, scale });
  return out;
};
