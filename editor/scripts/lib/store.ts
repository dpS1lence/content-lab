/** Node-side project store, shared by the lab CLI and the dashboard API. */
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { t } from "../../../shared/i18n.ts";
import { promisify } from "node:util";
import { Project, type Word } from "../../src/lab/schema";
import { BRAND, FOOTAGE_ROOT, PROJECTS, linkWorkspace } from "../../../shared/workspace";

export const exec = promisify(execFile);
export const REPO = path.resolve(import.meta.dirname, "../..");
export { FOOTAGE_ROOT, PROJECTS };
linkWorkspace();
export const BIN = path.join(os.homedir(), ".local", "bin");

export const projectDir = (id: string) => path.join(PROJECTS, id);
export const footageDir = (id: string) => path.join(FOOTAGE_ROOT, id);
export const exportsDir = (id: string) => path.join(FOOTAGE_ROOT, id, "exports");
export const workDir = (id: string) => path.join(FOOTAGE_ROOT, id, "work");
/** Everything the user uploaded for a new video (footage, logos, photos, docs, music), untouched. */
export const inboxDir = (id: string) => path.join(FOOTAGE_ROOT, id, "inbox");

const exists = (p: string) => fs.access(p).then(() => true, () => false);

const BG: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n",
  о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya",
};

/** ASCII slug; Bulgarian is transliterated (Streamlined System) so ids are URL- and path-safe. */
export const slugify = (s: string) =>
  [...s.toLowerCase()]
    .map((c) => BG[c] ?? c)
    .join("")
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48);

export const listProjects = async (): Promise<Project[]> => {
  if (!(await exists(PROJECTS))) return [];
  // Folders starting with "." (.trash) aren't videos.
  const ids = (await fs.readdir(PROJECTS, { withFileTypes: true })).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name);
  const out: Project[] = [];
  for (const id of ids) {
    try {
      out.push(await loadProject(id));
    } catch (e) {
      console.warn(`skipping ${id}: ${(e as Error).message}`);
    }
  }
  return out.sort((a, b) => b.updated.localeCompare(a.updated));
};

/**
 * Delete a video from the list: never really deleted, its project folder (edit, history, questions, notes) moves
 * to projects/.trash/<id>-<time>. The footage folder (raw clips, renders) stays where it is.
 */
export const trashProject = async (id: string) => {
  const dest = path.join(PROJECTS, ".trash", `${id}-${Date.now()}`);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.rename(projectDir(id), dest);
  return dest;
};

export const loadProject = async (id: string): Promise<Project> =>
  Project.parse(JSON.parse(await fs.readFile(path.join(projectDir(id), "project.json"), "utf8")));

export const saveProject = async (p: Project): Promise<Project> => {
  const next = Project.parse({ ...p, updated: new Date().toISOString() });
  await fs.mkdir(projectDir(next.id), { recursive: true });
  const file = path.join(projectDir(next.id), "project.json");
  await fs.writeFile(file + ".tmp", JSON.stringify(next, null, 2) + "\n");
  await fs.rename(file + ".tmp", file);
  return next;
};

export const loadTranscripts = async (p: Project): Promise<Record<string, Word[]>> => {
  const out: Record<string, Word[]> = {};
  for (const f of p.footage) {
    const file = path.join(projectDir(p.id), "transcripts", `${f.id}.json`);
    if (await exists(file)) out[f.id] = JSON.parse(await fs.readFile(file, "utf8"));
  }
  // A voice-over on the music lane can have its own transcript (keyed by the asset id) for captions.
  const voId = p.music?.asset;
  const vo = voId && path.join(projectDir(p.id), "transcripts", `${voId}.json`);
  if (voId && vo && (await exists(vo))) out[voId] = JSON.parse(await fs.readFile(vo, "utf8"));
  return out;
};

export const saveTranscript = async (projectId: string, footageId: string, words: Word[]) => {
  const dir = path.join(projectDir(projectId), "transcripts");
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, `${footageId}.json`), JSON.stringify(words, null, 1) + "\n");
};

export const createProject = async (title: string, opts: Partial<Project> = {}): Promise<Project> => {
  const now = new Date();
  const id = `${now.toISOString().slice(0, 7)}-${slugify(opts.id ?? title)}`;
  if (await exists(projectDir(id))) throw new Error(`Project ${id} already exists`);
  await Promise.all(["raw", "work", "exports", "inbox"].map((d) => fs.mkdir(path.join(footageDir(id), d), { recursive: true })));
  return saveProject(
    Project.parse({
      ...opts,
      id,
      title,
      created: now.toISOString(),
      updated: now.toISOString(),
    }),
  );
};

export type Probe = { durationMs: number; width?: number; height?: number; fps?: number; hasVideo: boolean };

export const probe = async (file: string): Promise<Probe> => {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration:stream=codec_type,width,height,r_frame_rate:stream_side_data=rotation:stream_tags=rotate", "-of", "json", file]);
  const j = JSON.parse(stdout);
  const v = j.streams?.find((s: { codec_type: string }) => s.codec_type === "video");
  const [n, d] = (v?.r_frame_rate ?? "0/1").split("/").map(Number);
  // Phones store portrait video as landscape + a rotation flag; players (and Remotion) show it upright.
  const rot = Number(v?.side_data_list?.find((x: { rotation?: number }) => x.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0);
  const sideways = Math.abs(rot) % 180 === 90;
  return {
    durationMs: Math.round(Number(j.format.duration) * 1000),
    width: sideways ? v?.height : v?.width,
    height: sideways ? v?.width : v?.height,
    fps: d ? Math.round((n / d) * 100) / 100 : undefined,
    hasVideo: Boolean(v),
  };
};

/**
 * The audio stream to keep: the first one ffmpeg can decode. Newer iPhones put spatial audio (APAC, no decoder)
 * before the regular stereo AAC track, so "0:a:0" would fail the whole conversion.
 */
const audioMap = async (file: string): Promise<string> => {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "a", "-show_entries", "stream=index,codec_name", "-of", "json", file]);
  const streams: { index: number; codec_name?: string }[] = JSON.parse(stdout).streams ?? [];
  const ok = streams.find((s) => s.codec_name && s.codec_name !== "unknown");
  return ok ? `0:${ok.index}` : "0:a:0?";
};

/** Per-clip color correction (see scripts/lib/color.ts): channel gains for white balance, gamma for exposure. */
export type Grade = { r: number; g: number; b: number; gamma: number };

/**
 * How to decode a camera file into upright, standard-color (BT.709) frames. iPhones film HDR (HLG / Dolby
 * Vision) by default: shown as-is it looks washed out in renders and over-bright next to the captions in the
 * browser. Apple's own converter (VideoToolbox) does the HDR → SDR tone mapping; it hands back unrotated
 * frames, so the phone's rotation flag is applied by hand.
 */
export const sdrChain = async (abs: string): Promise<{ input: string[]; filters: string[]; hdr: boolean }> => {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=color_transfer:stream_side_data=rotation:stream_tags=rotate", "-of", "json", abs]);
  const v = JSON.parse(stdout).streams?.[0];
  const hdr = ["arib-std-b67", "smpte2084"].includes(v?.color_transfer);
  if (!hdr) return { input: [], filters: [], hdr };
  const rot = Number(v?.side_data_list?.find((x: { rotation?: number }) => x.rotation !== undefined)?.rotation ?? v?.tags?.rotate ?? 0);
  const turn = rot === -90 || rot === 270 ? ["transpose=1"] : rot === 90 || rot === -270 ? ["transpose=2"] : Math.abs(rot) === 180 ? ["hflip", "vflip"] : [];
  return {
    hdr,
    input: ["-hwaccel", "videotoolbox", "-hwaccel_output_format", "videotoolbox_vld", "-display_rotation", "0"],
    filters: ["scale_vt=color_matrix=bt709:color_primaries=bt709:color_transfer=bt709", "hwdownload", "format=p010le", "setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709", ...turn],
  };
};

/** True when a browser would have to decode the file in software: not 8-bit 4:2:0, or more than 30 fps. */
export const browserUnfriendly = async (abs: string): Promise<boolean> => {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=pix_fmt,r_frame_rate", "-of", "json", abs]);
  const v = JSON.parse(stdout).streams?.[0];
  if (!v) return false;
  const [n, d] = String(v.r_frame_rate ?? "0/1").split("/").map(Number);
  return !["yuv420p", "yuvj420p"].includes(v.pix_fmt) || (d ? n / d : 0) > 30.5;
};

export const gradeFilters = (g: Grade) => [`colorchannelmixer=rr=${g.r.toFixed(4)}:gg=${g.g.toFixed(4)}:bb=${g.b.toFixed(4)}`, `eq=gamma=${g.gamma.toFixed(4)}`];

/**
 * Make a camera file safe to edit with. Three things can need fixing, all in one re-encode (`<name>.cfr.mp4`):
 *  - HDR footage → standard color, 30 fps (see sdrChain)
 *  - dropped frames (variable frame rate reads as stutter): more than 2% missing → rebuild a constant 30 fps
 *    with motion-interpolated in-between frames
 *  - an optional color grade that matches this clip to the others (`lab match`)
 * Returns the path to use (the original if nothing needed fixing).
 */
export const conform = async (abs: string, log: (s: string) => void = console.log, grade?: Grade): Promise<string> => {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "frame=pts_time", "-of", "csv=p=0", abs], { maxBuffer: 64 * 1024 * 1024 });
  const ts = stdout.split("\n").map((l) => parseFloat(l)).filter((x) => !Number.isNaN(x) && x > 0);
  let dropped = 0;
  if (ts.length >= 10) {
    const gaps = ts.slice(1).map((x, i) => x - ts[i]).sort((a, b) => a - b);
    const median = gaps[Math.floor(gaps.length / 2)];
    dropped = gaps.filter((g) => g > median * 1.5).length / gaps.length;
  }
  const sdr = await sdrChain(abs);
  const filters = [...sdr.filters];
  // Pro cameras (e.g. Sony XAVC S-I) record 4:2:2 10-bit H.264 at 50/60 fps and ~200 Mbps. Renders cope (ffmpeg),
  // but browsers can't hardware-decode it, so the monitor's Player stutters. Make it 8-bit 4:2:0, 30 fps,
  // at most 1440×2560: still above the 1080×1920 output, so a zoom up to ×1.33 stays sharp.
  const heavy = !sdr.hdr && (await browserUnfriendly(abs));
  if (dropped >= 0.02) {
    log(`Smoothing footage: ${(dropped * 100).toFixed(0)}% of frames were dropped by the camera; interpolating them…`);
    filters.push("minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1");
  } else if (sdr.hdr || heavy) filters.push("fps=30");
  if (heavy) {
    log(t("Camera footage ({name}): converting it to a format the browser plays smoothly…", { name: path.basename(abs) }));
    filters.push("scale='if(gt(iw,ih),min(2560,iw),min(1440,iw))':-2:flags=lanczos");
  }
  if (sdr.hdr) log(`HDR footage (${path.basename(abs)}): converting to standard color…`);
  if (grade) filters.push(...gradeFilters(grade));
  if (!filters.length) return abs;
  const out = abs.replace(/\.[^.]+$/, ".cfr.mp4");
  await exec(
    "ffmpeg",
    ["-v", "error", "-y", ...sdr.input, "-i", abs, "-map", "0:v:0", "-map", await audioMap(abs), "-vf", filters.join(","), "-c:v", "libx264", "-crf", "16", "-preset", "fast", "-g", "30", "-pix_fmt", "yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-c:a", "aac", "-b:a", "192k", "-ac", "2", "-movflags", "+faststart", out],
    { maxBuffer: 64 * 1024 * 1024 },
  );
  return out;
};

/** Copy files into the project's footage folder and register them. */
export const ingest = async (p: Project, files: string[], kind?: Project["footage"][number]["kind"]): Promise<Project> => {
  const footage = [...p.footage];
  for (const src of files) {
    const base = slugify(path.basename(src, path.extname(src))) || "clip";
    let fid = base;
    for (let n = 2; footage.some((f) => f.id === fid); n++) fid = `${base}-${n}`;
    const rel = path.join(p.id, "raw", `${fid}${path.extname(src).toLowerCase()}`);
    await fs.copyFile(src, path.join(FOOTAGE_ROOT, rel));
    const smooth = (await probe(path.join(FOOTAGE_ROOT, rel))).hasVideo ? await conform(path.join(FOOTAGE_ROOT, rel)) : path.join(FOOTAGE_ROOT, rel);
    const relUsed = path.relative(FOOTAGE_ROOT, smooth);
    const info = await probe(smooth);
    footage.push({
      id: fid,
      file: relUsed,
      kind: kind ?? (info.hasVideo ? "camera" : "audio"),
      durationMs: info.durationMs,
      width: info.width,
      height: info.height,
      fps: info.fps,
    });
  }
  return saveProject({ ...p, footage, status: p.status === "idea" || p.status === "script" ? "filmed" : p.status });
};

const MODEL = process.env.LAB_WHISPER_MODEL ?? "mlx-community/whisper-large-v3-turbo";

/** Brand vocabulary: primes Whisper and fixes known mis-hearings (brand/vocabulary.json). */
const loadVocab = async (): Promise<{ prompt: string; replace: Record<string, string> }> =>
  JSON.parse(await fs.readFile(path.join(BRAND, "vocabulary.json"), "utf8").catch(() => '{"prompt":"","replace":{}}'));

/** Whisper sometimes splits a word ("по" + "-подредена"); tokens without a leading space belong to the previous word. */
export const mergeSubwords = (words: Word[]): Word[] =>
  words.reduce<Word[]>((out, w) => {
    const prev = out[out.length - 1];
    if (prev && !/^\s/.test(w.text)) {
      out[out.length - 1] = { ...prev, text: prev.text + w.text, endMs: w.endMs, confidence: Math.min(prev.confidence ?? 1, w.confidence ?? 1) };
    } else out.push(w);
    return out;
  }, []);

export const applyVocab = (words: Word[], replace: Record<string, string>): Word[] =>
  words.map((w) => {
    const m = w.text.match(/^(\s*)([\p{L}\p{N}-]+)(.*)$/u);
    const fixed = m && replace[m[2]];
    return fixed ? { ...w, text: m[1] + fixed + m[3] } : w;
  });

/** Transcribe (word timestamps), detect scenes, make thumbnails. Skips footage already done unless force. */
export const prep = async (p: Project, opts: { force?: boolean; log?: (s: string) => void } = {}) => {
  const log = opts.log ?? console.log;
  const have = await loadTranscripts(p);
  for (const f of p.footage) {
    const src = path.join(FOOTAGE_ROOT, f.file);
    const out = path.join(workDir(p.id), f.id);
    await fs.mkdir(path.join(out, "scenes"), { recursive: true });

    if (f.kind !== "audio" && (opts.force || !(await exists(path.join(out, "poster.jpg"))))) {
      log(`[${f.id}] poster + scenes`);
      await exec("ffmpeg", ["-v", "error", "-y", "-ss", "0.3", "-i", src, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "3", path.join(out, "poster.jpg")]);
      await exec(path.join(BIN, "scenedetect"), ["-q", "-i", src, "-o", out, "detect-adaptive", "list-scenes", "-f", "scenes.csv", "save-images", "-n", "1", "--width", "360", "-o", path.join(out, "scenes")]).catch((e) =>
        log(`[${f.id}] scene detection skipped: ${e.message.split("\n")[0]}`),
      );
    }

    if (f.kind === "screen" && !opts.force) continue; // screen recordings are usually silent
    if (have[f.id] && !opts.force) continue;
    log(`[${f.id}] transcribing (${p.language})…`);
    const vocab = await loadVocab();
    const wav = path.join(out, "audio.wav");
    await exec("ffmpeg", ["-v", "error", "-y", "-i", src, "-vn", "-ac", "1", "-ar", "16000", wav]);
    await exec(
      path.join(BIN, "mlx_whisper"),
      [wav, "--model", MODEL, "--language", p.language, "--initial-prompt", vocab.prompt, "--word-timestamps", "True", "--output-format", "all", "--output-dir", out, "--output-name", "transcript", "--verbose", "False", "--condition-on-previous-text", "False"],
      { maxBuffer: 64 * 1024 * 1024 },
    );
    const j = JSON.parse(await fs.readFile(path.join(out, "transcript.json"), "utf8"));
    const words: Word[] = j.segments.flatMap((s: { words?: { word: string; start: number; end: number; probability?: number }[] }) =>
      (s.words ?? []).map((w) => ({
        text: w.word,
        startMs: Math.round(w.start * 1000),
        endMs: Math.round(w.end * 1000),
        confidence: w.probability ?? null,
      })),
    );
    await saveTranscript(p.id, f.id, applyVocab(mergeSubwords(words), vocab.replace));
    await fs.rm(wav, { force: true });
    log(`[${f.id}] ${words.length} words`);
  }
};

/** Files in the project's exports folder, newest first. */
export const listExports = async (id: string) => {
  const dir = exportsDir(id);
  if (!(await exists(dir))) return [];
  const names = (await fs.readdir(dir)).filter((n) => n.endsWith(".mp4"));
  const stats = await Promise.all(
    names.map(async (n) => {
      const st = await fs.stat(path.join(dir, n));
      return { name: n, size: st.size, mtimeMs: st.mtimeMs, mtime: st.mtime };
    }),
  );
  return stats.sort((a, b) => b.mtimeMs - a.mtimeMs).map((s) => ({ name: s.name, size: s.size, mtime: s.mtime.toISOString(), url: `/footage/${id}/exports/${s.name}` }));
};

/* ── brief + inbox (filled from the monitor's "+ New video") ─────────── */

export type InboxFile = { name: string; size: number; kind: "video" | "audio" | "image" | "document" | "other"; url: string };

export const fileKind = (name: string): InboxFile["kind"] => {
  const ext = path.extname(name).toLowerCase();
  if ([".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".hevc"].includes(ext)) return "video";
  if ([".mp3", ".wav", ".m4a", ".aac", ".flac", ".ogg", ".aif", ".aiff"].includes(ext)) return "audio";
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg", ".heic", ".avif"].includes(ext)) return "image";
  if ([".pdf", ".doc", ".docx", ".txt", ".md", ".rtf", ".pages", ".key", ".pptx", ".xlsx", ".csv"].includes(ext)) return "document";
  return "other";
};

/** A safe, non-clobbering file name inside the inbox. */
export const inboxPath = async (id: string, original: string) => {
  const base = path.basename(original).replace(/[\/\\:\u0000-\u001f]/g, "_").slice(-120) || "file";
  const ext = path.extname(base);
  const stem = base.slice(0, base.length - ext.length);
  await fs.mkdir(inboxDir(id), { recursive: true });
  let name = base;
  for (let n = 2; await exists(path.join(inboxDir(id), name)); n++) name = `${stem}-${n}${ext}`;
  return path.join(inboxDir(id), name);
};

export const listInbox = async (id: string): Promise<InboxFile[]> => {
  if (!(await exists(inboxDir(id)))) return [];
  const names = (await fs.readdir(inboxDir(id))).filter((n) => !n.startsWith("."));
  return Promise.all(
    names.sort().map(async (name) => ({
      name,
      size: (await fs.stat(path.join(inboxDir(id), name))).size,
      kind: fileKind(name),
      url: `/footage/${id}/inbox/${encodeURIComponent(name)}`,
    })),
  );
};

const briefFile = (id: string) => path.join(projectDir(id), "brief.md");
export const readBrief = async (id: string) => fs.readFile(briefFile(id), "utf8").catch(() => "");
export const writeBrief = async (id: string, text: string) => {
  await fs.mkdir(projectDir(id), { recursive: true });
  await fs.writeFile(briefFile(id), text.trim() + "\n");
};
