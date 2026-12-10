/**
 * Music timing (pure): where the payoff is, how the track is offset so its drop lands there,
 * the beat grid on the output timeline (for cut-on-beat), and the "breath" before the payoff.
 */
import type { Analysis } from "./analysis";
import type { Asset } from "./library";
import { scoredWords } from "./rhythm";
import type { Project, Word } from "./schema";
import { bodyDurationMs, outputWords } from "./timeline";

const SENTENCE = /[.!?…]["»”)]?$/;

/**
 * The payoff: `sound.payoffMs`, else the loudest sentence start in the last 45 % of the body
 * (needs energy analysis), else the start of the last sentence. Undefined for very short edits.
 */
export const payoffMs = (project: Project, transcripts: Record<string, Word[]>, analysis: Analysis = {}): number | undefined => {
  if (project.sound.payoffMs !== undefined) return project.sound.payoffMs;
  const body = bodyDurationMs(project);
  if (body < 8000) return undefined;
  const from = body * 0.55;
  const scored = scoredWords(project, transcripts, analysis);
  const words = scored ?? outputWords(project, transcripts).map((w) => ({ ...w, z: 0 }));
  const starts = words.filter((w, i) => w.startMs >= from && (i === 0 || SENTENCE.test(words[i - 1].text.trim())));
  if (!starts.length) return undefined;
  if (!scored) return starts[starts.length - 1].startMs;
  // Score a sentence start by the energy of its first words; results (numbers, listed emphasis words) win.
  const listed = new Set(project.director.emphasis.map((e) => e.toLowerCase()));
  const score = (w: (typeof words)[number]) => {
    const i = words.indexOf(w);
    const next = words.slice(i, i + 4);
    const sentence = words.slice(i, i + 10);
    const result = sentence.some((x) => /\d/.test(x.text) || listed.has(x.text.trim().toLowerCase().replace(/[^\p{L}\p{N}%]+/gu, "")));
    return next.reduce((a, x) => a + x.z, 0) / next.length + (result ? 1.5 : 0);
  };
  return [...starts].sort((a, b) => score(b) - score(a))[0].startMs;
};

/** Offset into the track: with align "payoff", the first drop at/after the payoff's track time lands on it. */
export const musicOffsetMs = (project: Project, track: Asset | undefined, payoff: number | undefined) => {
  const m = project.music;
  if (!m) return 0;
  if (m.align !== "payoff" || payoff === undefined || !track?.music?.drops.length) return m.offsetMs;
  const into = payoff - m.startMs; // how far into the music the payoff happens
  const drop = track.music.drops.find((d) => d >= into) ?? track.music.drops[track.music.drops.length - 1];
  return Math.max(0, drop - into);
};

/** Beats of the music bed on the output timeline (the bed loops, like the <Audio loop> in Short). */
export const timelineBeats = (project: Project, track: Asset | undefined, offsetMs: number, totalMs: number): number[] => {
  if (!project.music?.beatSync || !track?.music?.beats.length || !track.durationMs) return [];
  const out: number[] = [];
  const len = track.durationMs;
  for (let loop = 0; ; loop++) {
    const base = project.music.startMs - offsetMs + loop * len;
    const end = Math.min(totalMs, project.music.endMs ?? totalMs);
    if (base > end) break;
    for (const b of track.music.beats) {
      const t = base + b;
      if (t >= project.music.startMs && t <= end) out.push(t);
    }
    if (loop > 20) break;
  }
  return out;
};

/**
 * Music gain multiplier around the payoff: pulls out over the last ~0.5 s before it (the breath),
 * slams back on it with a short lift that settles over 1.2 s.
 */
export const payoffEnvelope = (ms: number, payoff: number | undefined) => {
  if (payoff === undefined) return 1;
  const pre = payoff - ms;
  if (pre > 0 && pre <= 520) return pre > 400 ? 0.08 + 0.92 * ((pre - 400) / 120) : 0.08;
  const post = ms - payoff;
  if (post >= 0 && post < 1200) return 1 + 0.35 * (1 - post / 1200);
  return 1;
};
