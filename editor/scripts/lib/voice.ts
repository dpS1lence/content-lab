/**
 * Voice enhancement: phone audio → produced voice. Runs on ingest (and `lab voice`).
 * The enhanced audio is muxed back into a copy of the footage (`<name>.voice.mp4`, video stream copied)
 * so the speaker still plays from one element and lip sync can't drift. Timing is unchanged, so
 * transcripts, cuts and analysis stay valid. The untouched file is kept as `footage.original`.
 *
 * Chain (ffmpeg): rumble cut → adaptive denoise → de-mud → presence → air → de-ess → compression →
 * downward expander (compression lifts the room between words; the expander puts it back down) → limiter.
 * Measured on phone footage: speech-to-noise stays at the original's ~21 dB while the voice gets denser.
 * If DeepFilterNet's CLI (`deep-filter`) is installed, it replaces the ffmpeg denoiser (much better on
 * rooms, fans and street noise): https://github.com/Rikorose/DeepFilterNet/releases
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Footage } from "../../src/lab/schema";
import { spawn } from "node:child_process";
import { findTool, tool } from "../../../shared/platform";
import { FOOTAGE_ROOT, REPO, exec } from "./store";

/** 1-ms amplitude envelope of the first `seconds` of a file's audio (8 kHz mono). */
const envelope1ms = (abs: string, seconds = 12): Promise<number[]> =>
  new Promise((resolve, reject) => {
    const ff = spawn("ffmpeg", ["-v", "error", "-i", abs, "-vn", "-ac", "1", "-ar", "8000", "-t", String(seconds), "-f", "f32le", "-"]);
    const chunks: Buffer[] = [];
    ff.stdout.on("data", (c: Buffer) => chunks.push(c));
    ff.on("error", reject);
    ff.on("close", () => {
      const b = Buffer.concat(chunks);
      const out: number[] = [];
      for (let i = 0; i + 32 <= b.length; i += 32) {
        let a = 0;
        for (let k = 0; k < 32; k += 4) a += Math.abs(b.readFloatLE(i + k));
        out.push(a);
      }
      resolve(out);
    });
  });

/** How many ms `b`'s audio lags `a`'s (cross-correlation of envelopes, ±80 ms). Filters like FFT denoisers add latency. */
export const audioLagMs = async (a: string, b: string) => {
  const [x, y] = await Promise.all([envelope1ms(a), envelope1ms(b)]);
  const n = Math.min(x.length, y.length) - 100;
  const mean = (v: number[]) => v.reduce((p, q) => p + q, 0) / v.length;
  const mx = mean(x.slice(100, n));
  const my = mean(y.slice(100, n));
  let best = 0;
  let bestC = -Infinity;
  for (let lag = -80; lag <= 80; lag++) {
    let c = 0;
    for (let i = 100; i < n; i++) c += (x[i] - mx) * ((y[i + lag] ?? my) - my);
    if (c > bestC) {
      bestC = c;
      best = lag;
    }
  }
  return best;
};

export const VOICE_PRESETS = {
  /** Clean but honest: for good rooms and lav mics. */
  natural: [
    "highpass=f=75",
    "afftdn=nr=10:nf=-42:tn=1",
    "equalizer=f=280:t=q:w=1.1:g=-2",
    "equalizer=f=4200:t=q:w=0.9:g=2",
    "deesser=i=0.3",
    "acompressor=threshold=-21dB:ratio=2.5:attack=8:release=120:makeup=1.4",
    "agate=threshold=0.025:ratio=2:range=0.3:attack=5:release=200:knee=4",
    "alimiter=limit=0.95:level=disabled:latency=1",
  ],
  /** Radio/podcast voice: denser, closer, louder. The default for phone footage. */
  broadcast: [
    "highpass=f=85",
    "afftdn=nr=18:nf=-38:tn=1",
    "equalizer=f=130:t=q:w=1:g=1.5",
    "equalizer=f=300:t=q:w=1.1:g=-3",
    "equalizer=f=3800:t=q:w=0.9:g=3",
    "treble=g=1.5:f=10000",
    "deesser=i=0.4",
    "acompressor=threshold=-24dB:ratio=3.5:attack=5:release=90:makeup=1.8",
    "agate=threshold=0.03:ratio=3:range=0.18:attack=4:release=160:knee=4",
    "alimiter=limit=0.95:level=disabled:latency=1",
  ],
} as const;
/** `level`: loudness only (one gain to TARGET_LUFS + a peak limiter), for footage that must keep its own sound. */
export type VoicePreset = keyof typeof VOICE_PRESETS | "level" | "off";

/** DeepFilterNet's command (deep-filter, deep-filter.exe on Windows), from ~/.local/bin, PATH or Homebrew. */
const deepFilter = async () => findTool("deep-filter");

/**
 * The ffmpeg chain for a preset. After DeepFilterNet the denoiser and the expander are dropped: the noise
 * is already gone, and expanding further would leave dead-silent gaps between words.
 */
export const voiceChain = (preset: keyof typeof VOICE_PRESETS, deep = false) =>
  VOICE_PRESETS[preset].filter((f) => !(deep && (f.startsWith("afftdn") || f.startsWith("agate")))).join(",");

/** Speech loudness every enhanced recording is leveled to (the export is normalized to -14 LUFS as a whole). */
const TARGET_LUFS = -16;
/** Level going into the compressor, so it works equally hard on a quiet recording and a loud one. */
const COMPRESSOR_LUFS = -24;

/**
 * The house voice: energy per octave while speaking (dB, relative to the 300-4800 Hz average; bands in
 * scripts/tone.py). Average speech (the long-term average speech spectrum) with a little less mud and a
 * little more presence and air, the way a produced voice sits over music.
 */
const TONE_TARGET = [-4, 5.5, 6.5, 2.25, -2.5, -5.25, -7.75, -15.75];
const TONE_CENTERS = [95, 212, 424, 849, 1697, 3394, 6788, 9600];
/** Most a band may be cut / boosted. The edges are boosted carefully: that is where rumble and hiss live. */
const TONE_LIMITS: [number, number][] = [[-9, 6], [-9, 6], [-9, 9], [-9, 9], [-9, 9], [-9, 12], [-9, 12], [-9, 6]];

const toneOf = async (abs: string, af: string, ranges = ""): Promise<number[] | null> => {
  const { stdout } = await exec(tool("uv"), ["run", "--quiet", "--python", "3.12", "--with", "numpy", path.join(REPO, "scripts/tone.py"), abs, af, ranges], { maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(stdout).bands;
};

const toneFilters = (g: number[]) =>
  g.flatMap((x, i) =>
    Math.abs(x) < 0.3 ? [] : [i === 0 ? `lowshelf=f=150:g=${x.toFixed(1)}` : i === g.length - 1 ? `highshelf=f=${TONE_CENTERS[i]}:g=${x.toFixed(1)}` : `equalizer=f=${TONE_CENTERS[i]}:t=o:w=1:g=${x.toFixed(1)}`],
  );

/**
 * The EQ gains that bring this recording's voice to the house tone, measured through `chain(eq)`. Neighbouring
 * bands overlap and the de-esser and compressor shift the balance again, so the gains are found in small measured
 * steps (a full step overshoots and never settles). null when there is no speech to measure.
 */
const matchTone = async (abs: string, chain: (eq: string[]) => string, passes: number, step: number, ranges: string, start?: number[]): Promise<number[] | null> => {
  let gains = start ?? TONE_TARGET.map(() => 0);
  for (let pass = 0; pass < passes; pass++) {
    const got = await toneOf(abs, chain(toneFilters(gains)), ranges).catch(() => null);
    if (!got) return null;
    if (process.env.LAB_DEBUG_TONE) console.error(`tone pass ${pass}: gains ${gains.map((g) => g.toFixed(1)).join(" ")} → measured ${got.join(" ")}`);
    gains = gains.map((g, i) => Math.max(TONE_LIMITS[i][0], Math.min(TONE_LIMITS[i][1], g + step * (TONE_TARGET[i] - got[i]))));
  }
  return gains;
};

/** Integrated loudness (LUFS) of a file's audio after a filter chain; undefined for silence. */
const loudness = async (abs: string, af: string): Promise<number | undefined> => {
  const { stderr } = await exec("ffmpeg", ["-hide_banner", "-nostats", "-i", abs, "-vn", "-map", "0:a:0", "-af", `${af},ebur128`, "-f", "null", "-"], { maxBuffer: 64 * 1024 * 1024 });
  const m = [...stderr.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].pop();
  const v = m ? Number(m[1]) : NaN;
  return Number.isFinite(v) && v > -60 ? v : undefined;
};

/**
 * Enhance one footage file. Returns the updated footage entry (file → the enhanced copy).
 * Always works from the original, so presets can be switched freely.
 */
export const enhanceVoice = async (f: Footage, preset: VoicePreset, log: (s: string) => void = console.log, used: [number, number][] = []): Promise<Footage> => {
  const original = f.original ?? f.file;
  if (preset === "off") return { ...f, file: original, original: undefined, voice: undefined };
  const src = path.join(FOOTAGE_ROOT, original);
  const isVideo = f.kind !== "audio";
  const outRel = original.replace(/(\.cfr)?\.[^.]+$/, `.voice${isVideo ? ".mp4" : ".m4a"}`);
  const out = path.join(FOOTAGE_ROOT, outRel);
  // The sound comes from the external microphone when one is attached (`lab mic`), else from the camera.
  const audioSrc = f.mic ? path.join(FOOTAGE_ROOT, f.mic) : src;
  if (preset === "level") return levelOnly(f, { original, src, audioSrc, out, outRel, isVideo }, log, used);
  let input = audioSrc;
  const df = await deepFilter();
  const tmpDir = path.join(path.dirname(out), `.voice-${f.id}`);
  if (df) {
    // DeepFilterNet works on 48 kHz WAV; run it first, then the tone chain.
    await fs.mkdir(tmpDir, { recursive: true });
    const wav = path.join(tmpDir, "in.wav");
    await exec("ffmpeg", ["-v", "error", "-y", "-i", audioSrc, "-vn", "-ac", "1", "-ar", "48000", wav]);
    const cleanDir = path.join(tmpDir, "clean");
    // -D: compensate its own lookahead (lip sync); -a 30: remove up to 30 dB of noise, not all of it (full removal sounds "underwater").
    await exec(df, ["-D", "-a", String(process.env.LAB_DEEPFILTER_ATTEN ?? 30), "-o", cleanDir, wav], { maxBuffer: 32 * 1024 * 1024 });
    const cleaned = (await fs.readdir(cleanDir)).find((n) => n.endsWith(".wav"));
    if (!cleaned) throw new Error("deep-filter produced no output");
    input = path.join(cleanDir, cleaned);
    log(`[${f.id}] DeepFilterNet denoise`);
  }
  // One voice in every clip: same tone (match EQ), same compression (leveled before the compressor), same loudness.
  const all = voiceChain(preset, Boolean(df)).split(",");
  const pre = all.filter((x) => /^(highpass|afftdn)/.test(x));
  const fixedEq = all.filter((x) => /^(equalizer|treble)/.test(x));
  const dynamics = all.filter((x) => /^(deesser|acompressor|agate)/.test(x));
  const limiter = all.filter((x) => x.startsWith("alimiter"));
  // Measure only the parts that are in the edit (source ms): the crew talking before a take must not set the tone or the level.
  const ranges = used.map(([a, b]) => `${(a / 1000).toFixed(3)}-${(b / 1000).toFixed(3)}`).join(",");
  const span = used.length ? `,atrim=${(Math.min(...used.map((u) => u[0])) / 1000).toFixed(3)}:${(Math.max(...used.map((u) => u[1])) / 1000).toFixed(3)},asetpts=N/SR/TB` : "";
  const join = (parts: string[]) => parts.filter(Boolean).join(",");
  const rough = await matchTone(input, (e) => join([...pre, ...e]), 5, 0.55, ranges);
  const level = async (eq: string[]) => {
    const lufs = await loudness(input, join([...pre, ...eq]) + span);
    return { lufs, gain: lufs === undefined ? 0 : Math.max(-20, Math.min(34, COMPRESSOR_LUFS - lufs)) };
  };
  let eq = rough ? toneFilters(rough) : fixedEq;
  let { lufs: before, gain: preGain } = await level(eq);
  if (rough) {
    // Second round through the de-esser and compressor, which change the balance again.
    const fine = await matchTone(input, (e) => join([...pre, ...e, `volume=${preGain.toFixed(1)}dB`, ...dynamics]), 4, 0.4, ranges, rough);
    if (fine) {
      eq = toneFilters(fine);
      ({ lufs: before, gain: preGain } = await level(eq));
      log(`[${f.id}] tone EQ per octave (95 Hz → 9.6 kHz): ${fine.map((g) => `${g > 0 ? "+" : ""}${g.toFixed(0)}`).join(" ")}`);
    }
  }
  const body = [...pre, ...eq, `volume=${preGain.toFixed(1)}dB`, ...dynamics];
  const after = await loudness(input, body.join(",") + span);
  const trim = after === undefined ? 0 : Math.max(-12, Math.min(12, TARGET_LUFS - after));
  const chain = [...body, `volume=${trim.toFixed(1)}dB`, ...limiter].join(",");
  if (before !== undefined) log(`[${f.id}] leveled ${preGain + trim > 0 ? "+" : ""}${(preGain + trim).toFixed(1)} dB (was ${before.toFixed(1)} LUFS)${rough ? ", tone matched" : ""}`);
  if (process.env.LAB_DEBUG_TONE) console.error(`chain: ${chain}`);
  const second = input !== src;
  const args = isVideo
    ? ["-v", "error", "-y", "-i", src, ...(second ? ["-i", input] : []), "-map", "0:v:0", "-map", `${second ? 1 : 0}:a:0`, "-c:v", "copy", "-af", chain, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out]
    : ["-v", "error", "-y", "-i", input, "-af", chain, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", out];
  await exec("ffmpeg", args, { maxBuffer: 32 * 1024 * 1024 });
  await fs.rm(tmpDir, { recursive: true, force: true });
  // Lip sync: shift the processed audio back by whatever latency the chain added (never trust filters).
  const lag = await audioLagMs(audioSrc, out);
  if (Math.abs(lag) >= 3) {
    const fixed = out.replace(/(\.[^.]+)$/, ".sync$1");
    const shift = lag > 0 ? `atrim=start=${lag / 1000},asetpts=PTS-STARTPTS,apad` : `adelay=${-lag}:all=1`;
    const dur = String((await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src])).stdout.trim());
    await exec("ffmpeg", ["-v", "error", "-y", "-i", out, ...(isVideo ? ["-map", "0:v:0", "-map", "0:a:0", "-c:v", "copy"] : []), "-af", shift, "-t", dur, "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", fixed]);
    await fs.rename(fixed, out);
    log(`[${f.id}] corrected ${lag} ms of processing latency`);
  }
  log(`[${f.id}] voice enhanced (${preset}${df ? " + DeepFilterNet" : ""})`);
  return { ...f, file: outRel, original, voice: preset };
};

/**
 * Loudness only: the speech in the edit (`used`, source ms) brought to TARGET_LUFS with one fixed gain, and a
 * limiter so a big boost can't clip. No EQ, denoise or compression: the recording keeps its own sound.
 */
const levelOnly = async (
  f: Footage,
  io: { original: string; src: string; audioSrc: string; out: string; outRel: string; isVideo: boolean },
  log: (s: string) => void,
  used: [number, number][],
): Promise<Footage> => {
  const span = used.length ? `atrim=${(Math.min(...used.map((u) => u[0])) / 1000).toFixed(3)}:${(Math.max(...used.map((u) => u[1])) / 1000).toFixed(3)},asetpts=N/SR/TB` : "anull";
  const before = await loudness(io.audioSrc, span);
  const gain = before === undefined ? 0 : Math.max(-20, Math.min(30, TARGET_LUFS - before));
  const chain = `volume=${gain.toFixed(1)}dB,${VOICE_PRESETS.natural.find((x) => x.startsWith("alimiter"))}`;
  const second = io.audioSrc !== io.src;
  const args = io.isVideo
    ? ["-v", "error", "-y", "-i", io.src, ...(second ? ["-i", io.audioSrc] : []), "-map", "0:v:0", "-map", `${second ? 1 : 0}:a:0`, "-c:v", "copy", "-af", chain, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", io.out]
    : ["-v", "error", "-y", "-i", io.audioSrc, "-af", chain, "-ar", "48000", "-c:a", "aac", "-b:a", "192k", io.out];
  await exec("ffmpeg", args, { maxBuffer: 32 * 1024 * 1024 });
  const lag = await audioLagMs(io.audioSrc, io.out);
  if (Math.abs(lag) >= 3) log(`[${f.id}] warning: leveled audio is ${lag} ms off the original`);
  log(`[${f.id}] level only: ${gain > 0 ? "+" : ""}${gain.toFixed(1)} dB (was ${before?.toFixed(1) ?? "silent"} LUFS)`);
  return { ...f, file: io.outRel, original: io.original, voice: "level" };
};

/** 10-second before/after audio clips for an A/B decision in the monitor. */
export const voiceSamples = async (f: Footage, dir: string, fromMs = 0) => {
  await fs.mkdir(dir, { recursive: true });
  const cut = ["-ss", String(fromMs / 1000), "-t", "10"];
  const before = path.join(dir, `voice-${f.id}-before.m4a`);
  const after = path.join(dir, `voice-${f.id}-after.m4a`);
  await exec("ffmpeg", ["-v", "error", "-y", ...cut, "-i", path.join(FOOTAGE_ROOT, f.original ?? f.file), "-vn", "-c:a", "aac", "-b:a", "192k", before]);
  await exec("ffmpeg", ["-v", "error", "-y", ...cut, "-i", path.join(FOOTAGE_ROOT, f.file), "-vn", "-c:a", "aac", "-b:a", "192k", after]);
  return { before, after };
};
