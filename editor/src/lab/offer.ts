/** Timing for voice-over scenes: when each part appears, from the voice-over's words. Pure, no React. */
import type { Project, Word } from "./schema";
import { outputWords, toSegments, type Segment } from "./timeline";

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * Resolve word cues inside [startMs, startMs + lenMs) of the output timeline, in order: each cue matches the
 * first word (after the previous hit) that starts with it. Returns ms from startMs, or undefined per miss.
 */
export const wordCues = (
  project: Project,
  transcripts: Record<string, Word[]>,
  startMs: number,
  lenMs: number,
  cues: (string | undefined)[],
): (number | undefined)[] => {
  const words = outputWords(project, transcripts).filter((w) => w.startMs >= startMs - 1 && w.startMs < startMs + lenMs);
  let after = startMs;
  return cues.map((cue) => {
    const key = cue ? norm(cue) : "";
    const hit = key ? words.find((w) => w.startMs >= after && norm(w.text).startsWith(key)) : undefined;
    if (hit) after = hit.startMs;
    return hit ? hit.startMs - startMs : undefined;
  });
};

export type OfferCues = { items: number[]; priceMs: number; ctaMs: number; totalMs?: number };

/**
 * Reveal times (ms from `startMs`) for every offer item, the price and the CTA.
 * A part appears on the first word that starts with its cue, after the previous part. Missing cues are
 * spread evenly so the card always builds up step by step.
 */
export const offerCuesIn = (project: Project, transcripts: Record<string, Word[]>, startMs: number, lenMs: number): OfferCues => {
  const offer = project.overlays.offer;
  if (!offer) return { items: [], priceMs: 0, ctaMs: 0 };
  const times = wordCues(project, transcripts, startMs, lenMs, [...offer.items.map((i) => i.cue), offer.priceCue, offer.ctaCue]);
  const n = times.length;
  if (times[0] === undefined) times[0] = 400;
  if (times[n - 1] === undefined) times[n - 1] = Math.max(times[0]!, lenMs * 0.75);
  for (let i = 1; i < n - 1; i++) {
    if (times[i] !== undefined) continue;
    const prev = i - 1;
    let next = i + 1;
    while (times[next] === undefined) next++;
    times[i] = times[prev]! + ((times[next]! - times[prev]!) * (i - prev)) / (next - prev);
  }
  const t = times as number[];
  const [totalMs] = offer.totalCue ? wordCues(project, transcripts, startMs, lenMs, [offer.totalCue]) : [undefined];
  return { items: t.slice(0, offer.items.length), priceMs: t[n - 2], ctaMs: t[n - 1], totalMs };
};

/** Offer cues for the voice-over segment that carries the card (legacy single-scene layout). */
export const offerCues = (project: Project, transcripts: Record<string, Word[]>, seg: Segment): OfferCues =>
  offerCuesIn(project, transcripts, seg.startMs, seg.outMs - seg.inMs);

/** Absolute output-timeline times of every offer reveal (for sound events), or null without a legacy offer scene. */
export const offerTimeline = (project: Project, transcripts: Record<string, Word[]>): OfferCues | null => {
  if (!project.overlays.offer || project.overlays.motion.length) return null;
  const seg = toSegments(project).find((s) => project.footage.find((f) => f.id === s.footageId)?.kind === "audio");
  if (!seg) return null;
  const c = offerCues(project, transcripts, seg);
  return { items: c.items.map((t) => seg.startMs + t), priceMs: seg.startMs + c.priceMs, ctaMs: seg.startMs + c.ctaMs, totalMs: c.totalMs === undefined ? undefined : seg.startMs + c.totalMs };
};

export type MotionScene = Project["overlays"]["motion"][number];
export type KineticScene = Extract<MotionScene, { cues: { key: string }[] }>;
export const isKinetic = (m: MotionScene): m is KineticScene => Array.isArray((m as KineticScene).cues);

/** Kinetic scene cues: key → ms from the scene start (undefined when the word isn't spoken). */
export const sceneCues = (project: Project, transcripts: Record<string, Word[]>, m: KineticScene): Record<string, number | undefined> => {
  const times = wordCues(project, transcripts, m.atMs, m.durationMs, m.cues.map((c) => c.word));
  return Object.fromEntries(m.cues.map((c, i) => [c.key, times[i]]));
};

/** Resolved cue times (absolute, output timeline) for one motion scene: used by sound and retention. */
export const motionCues = (project: Project, transcripts: Record<string, Word[]>, m: MotionScene): Record<string, number> => {
  const abs = (t: number | undefined) => (t === undefined ? undefined : m.atMs + t);
  const out: Record<string, number> = {};
  const set = (k: string, v: number | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  if (isKinetic(m)) {
    for (const [k, v] of Object.entries(sceneCues(project, transcripts, m))) set(k, abs(v));
    return out;
  }
  if (m.kind === "chaos") {
    const [chips, messages, fees, months] = wordCues(project, transcripts, m.atMs, m.durationMs, [m.cues.chips, m.cues.messages, m.cues.fees, m.cues.months]);
    set("chips", abs(chips));
    set("messages", abs(messages));
    set("fees", abs(fees));
    set("months", abs(months));
    if (months !== undefined) set("shake", abs(months + 450));
  } else if (m.kind === "checklist") {
    const [title, ...items] = wordCues(project, transcripts, m.atMs, m.durationMs, [m.titleCue, ...m.items.map((i) => i.cue)]);
    set("title", abs(title));
    items.forEach((t, i) => set(`item${i}`, abs(t)));
  } else if (m.kind === "offer") {
    const c = offerCuesIn(project, transcripts, m.atMs, m.durationMs);
    c.items.forEach((t, i) => set(`item${i}`, abs(t)));
    set("total", abs(c.totalMs));
    set("price", abs(c.priceMs));
    set("cta", abs(c.ctaMs));
  }
  return out;
};
