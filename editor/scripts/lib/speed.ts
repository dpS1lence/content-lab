/**
 * Clip speed (×0.25 … ×4). A sped-up or slowed-down clip becomes its own footage: the exact source range is
 * rendered once with ffmpeg (picture via setpts at 30 fps, sound via atempo so voices keep their pitch) and the
 * clip switches to that file. Everything downstream (director, captions, sound, renderer, timeline) then works
 * on it like on any recording, with no speed maths anywhere else.
 *
 * The copy remembers where it came from (`footage.speedOf`), so changing the speed again, or going back to ×1,
 * always starts from the original recording: no quality is lost and the clip's range stays exact.
 * Transcript and analysis (energy, faces) are carried over, time-scaled.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { t } from "../../../shared/i18n.ts";
import type { Clip, Footage, Project, Word } from "../../src/lab/schema";
import { toSegments } from "../../src/lab/timeline";
import { FOOTAGE_ROOT, exec, loadTranscripts, probe, projectDir, saveTranscript } from "./store";

const atempo = (factor: number) => {
  // atempo takes 0.5 … 2 per filter: chain it for faster or slower speeds.
  const parts: number[] = [];
  let f = factor;
  while (f > 2) (parts.push(2), (f /= 2));
  while (f < 0.5) (parts.push(0.5), (f /= 0.5));
  parts.push(f);
  return parts.map((x) => `atempo=${x.toFixed(4)}`).join(",");
};

/** The original recording and source range behind a clip (through any earlier speed copy). */
const origin = (p: Project, c: Clip) => {
  const f = p.footage.find((x) => x.id === c.footageId);
  if (!f) throw new Error(`Unknown footage ${c.footageId}`);
  if (!f.speedOf) return { footage: f, inMs: c.inMs, outMs: c.outMs };
  const base = p.footage.find((x) => x.id === f.speedOf!.footageId);
  if (!base) throw new Error(`Speed copy ${f.id} lost its original ${f.speedOf.footageId}`);
  const { inMs, outMs, factor } = f.speedOf;
  // The encoded copy can run a few ms past the exact length: a clip that reaches the copy's end maps to the exact source end.
  const full = c.outMs >= Math.round((outMs - inMs) / factor) - 2;
  return { footage: base, inMs: Math.max(inMs, inMs + c.inMs * factor), outMs: full ? outMs : Math.min(outMs, inMs + c.outMs * factor) };
};

const scaleWords = (words: Word[], inMs: number, outMs: number, factor: number): Word[] =>
  words
    .filter((w) => w.endMs > inMs && w.startMs < outMs)
    .map((w) => ({ ...w, startMs: Math.round((Math.max(inMs, w.startMs) - inMs) / factor), endMs: Math.round((Math.min(outMs, w.endMs) - inMs) / factor) }));

const scaleAnalysis = async (projectId: string, fromId: string, toId: string, inMs: number, outMs: number, factor: number) => {
  const dir = path.join(projectDir(projectId), "analysis");
  const src = await fs.readFile(path.join(dir, `${fromId}.json`), "utf8").catch(() => null);
  if (!src) return;
  const a = JSON.parse(src) as { energy?: { hopMs: number; db: number[] }; faces?: { hopMs: number; samples: unknown[] } };
  const slice = <T,>(x: { hopMs: number } & Record<string, unknown>, key: string) => ({
    hopMs: x.hopMs / factor,
    [key]: (x[key] as T[]).slice(Math.floor(inMs / x.hopMs), Math.ceil(outMs / x.hopMs)),
  });
  const out = {
    ...(a.energy ? { energy: slice<number>(a.energy, "db") } : {}),
    ...(a.faces ? { faces: slice<unknown>(a.faces, "samples") } : {}),
  };
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${toId}.json`), JSON.stringify(out) + "\n");
};

/** The project with clip `i` playing at `factor` (1 = back to the original recording). */
export const speedClip = async (p: Project, i: number, factor: number): Promise<Project> => {
  if (!(factor >= 0.25 && factor <= 4)) throw new Error(t("Speed must be between ×0.25 and ×4."));
  const segs = toSegments(p);
  const seg = segs[i];
  if (!seg) throw new Error(t("There is no clip {n}.", { n: i + 1 }));
  const keep: Partial<Clip> = { ...(seg.mute ? { mute: seg.mute } : {}), ...(seg.gapMs ? { gapMs: seg.gapMs } : {}) };
  const o = origin(p, seg);
  const clips = p.clips.length ? [...p.clips] : segs.map(({ footageId, inMs, outMs }) => ({ footageId, inMs, outMs }));
  if (Math.abs(factor - 1) < 0.001) {
    clips[i] = { footageId: o.footage.id, inMs: Math.round(o.inMs), outMs: Math.round(o.outMs), ...keep };
    return { ...p, clips, cut: { ...p.cut, manual: true } };
  }
  const inMs = Math.round(o.inMs);
  const outMs = Math.round(o.outMs);
  const id = `${o.footage.id}-x${String(factor).replace(".", "_")}-${inMs}-${outMs}`;
  const rel = path.posix.join(path.posix.dirname(o.footage.file.replace(/\\/g, "/")), `${id}.mp4`);
  const abs = path.join(FOOTAGE_ROOT, rel);
  const exists = await fs.stat(abs).then(() => true).catch(() => false);
  if (!exists) {
    await exec("ffmpeg", [
      "-v", "error", "-y",
      "-ss", String(inMs / 1000), "-t", String((outMs - inMs) / 1000), "-i", path.join(FOOTAGE_ROOT, o.footage.file),
      "-filter:v", `setpts=PTS/${factor},fps=30`, "-filter:a", atempo(factor),
      "-c:v", "libx264", "-preset", "fast", "-crf", "16", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
      abs,
    ], { maxBuffer: 16 * 1024 * 1024 });
  }
  const info = await probe(abs);
  const copy: Footage = {
    id,
    file: rel,
    kind: o.footage.kind,
    source: o.footage.source,
    durationMs: info.durationMs,
    width: info.width ?? o.footage.width,
    height: info.height ?? o.footage.height,
    fps: 30,
    ...(o.footage.voice ? { voice: o.footage.voice } : {}),
    speedOf: { footageId: o.footage.id, inMs, outMs, factor },
  } as Footage;
  const transcripts = await loadTranscripts(p);
  await saveTranscript(p.id, id, scaleWords(transcripts[o.footage.id] ?? [], inMs, outMs, factor));
  await scaleAnalysis(p.id, o.footage.id, id, inMs, outMs, factor);
  clips[i] = { footageId: id, inMs: 0, outMs: Math.min(info.durationMs, Math.round((outMs - inMs) / factor)), ...keep };
  const footage = p.footage.some((f) => f.id === id) ? p.footage : [...p.footage, copy];
  return { ...p, footage, clips, cut: { ...p.cut, manual: true } };
};

/** The speed a clip plays at (1 unless it's a speed copy). */
export const clipSpeed = (p: Project, c: Clip) => p.footage.find((f) => f.id === c.footageId)?.speedOf?.factor ?? 1;
