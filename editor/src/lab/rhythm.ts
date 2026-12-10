/**
 * Rhythm engine: decides where the camera changes and how tight it is from the performance itself,
 * not a timer. Pure functions (used by the director, the renderer and the retention check).
 *
 *  - Phrases: words grouped at pauses and punctuation; each gets an energy z-score (speech loudness vs the video's average).
 *  - Shot length follows intensity: loud/fast phrases → short shots, calm explanation → longer ones;
 *    the hook (first 3 s) cuts fastest. A small deterministic variation breaks any felt pattern.
 *  - Holds: a punchline (ends in "!" or a loud, short sentence end) is never split.
 *  - Framing has three levels (wide / medium / tight) chosen by intensity, never the same twice in a row.
 *  - Cuts snap to the music beat when the beat falls in a word gap, and never land on a blink.
 *  - Emphasis words: listed ones, "!" words, and (autoEmphasis) loudness peaks, at most one per ~5 s.
 */
import { blinkAt, energyDb, faceIn, type Analysis, type Face } from "./analysis";
import { FILLERS } from "./edit";
import type { Project, Word } from "./schema";
import { outputWords, toSegments, type Segment } from "./timeline";

export type Level = "wide" | "medium" | "tight";
export type RhythmShot = {
  seg: Segment;
  start: number;
  end: number;
  hardCut: boolean;
  level: Level;
  snap?: boolean;
  hold?: boolean;
  face?: Face;
};

type OW = Word & { footageId?: string; z: number };
type Phrase = { words: OW[]; start: number; end: number; z: number; sentenceEnd: boolean; punch: boolean };

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const BREAK = /[,.!?…:;—–-]["»”)]?$/;
const SENTENCE = /[.!?…]["»”)]?$/;
const VARY = [1, 0.84, 1.16, 0.92, 1.08, 0.88];
const MIN_SHOT = 700;

/** Output-timeline words with an energy z-score each (null when no energy envelope exists). */
export const scoredWords = (project: Project, transcripts: Record<string, Word[]>, analysis: Analysis): OW[] | null => {
  const segs = toSegments(project);
  const audio = new Set(project.footage.filter((f) => f.kind === "audio").map((f) => f.id));
  const words = outputWords(project, transcripts).filter((w) => !audio.has(w.footageId ?? ""));
  if (!words.length || !words.every((w) => analysis[w.footageId ?? ""]?.energy)) return null;
  const db = words.map((w) => {
    const s = segs.find((g) => g.footageId === w.footageId && w.startMs >= g.startMs - 1 && w.startMs < g.startMs + (g.outMs - g.inMs));
    const src = s ? s.inMs + (w.startMs - s.startMs) : w.startMs;
    return energyDb(analysis[w.footageId ?? ""], src, src + Math.max(80, w.endMs - w.startMs)) ?? -40;
  });
  const mean = db.reduce((a, b) => a + b, 0) / db.length;
  const sd = Math.sqrt(db.reduce((a, b) => a + (b - mean) ** 2, 0) / db.length) || 1;
  return words.map((w, i) => ({ ...w, z: (db[i] - mean) / sd }));
};

/** Emphasis words (output start ms): listed words, "!" words, and loudness peaks. */
export const emphasisTimes = (project: Project, words: OW[]): number[] => {
  const cfg = project.director;
  const listed = new Set(cfg.emphasis.map(norm));
  const picks: { at: number; score: number }[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const key = norm(w.text);
    if (!key || FILLERS.has(key)) continue;
    if (listed.has(key)) picks.push({ at: w.startMs, score: 10 });
    else if (/!$/.test(w.text.trim())) picks.push({ at: w.startMs, score: 5 });
    else if (cfg.autoEmphasis && key.length >= 4 && w.startMs > 1200) {
      // A peak: loud overall and clearly louder than its neighbours.
      const around = words.slice(Math.max(0, i - 3), i + 4).filter((x) => x !== w);
      const local = around.reduce((a, x) => a + x.z, 0) / Math.max(1, around.length);
      if (w.z > 0.9 && w.z - local > 0.8) picks.push({ at: w.startMs, score: w.z + (w.z - local) });
    }
  }
  // Strongest first; spaced ~5 s apart in long videos, closer in very short ones (a 12-s ad still gets 3).
  const span = (words[words.length - 1]?.endMs ?? 0) - (words[0]?.startMs ?? 0);
  const gap = Math.min(4800, Math.max(2500, span / 4));
  const out: number[] = [];
  for (const p of picks.sort((a, b) => b.score - a.score || a.at - b.at)) {
    if (out.length >= Math.max(2, Math.floor(span / 6000)) && p.score < 10) continue;
    if (out.every((t) => Math.abs(t - p.at) >= gap)) out.push(p.at);
  }
  return out.sort((a, b) => a - b);
};

const phrasesOf = (words: OW[]): Phrase[] => {
  const out: Phrase[] = [];
  let cur: OW[] = [];
  const flush = () => {
    if (!cur.length) return;
    const last = cur[cur.length - 1].text.trim();
    const z = cur.reduce((a, w) => a + w.z, 0) / cur.length;
    const sentenceEnd = SENTENCE.test(last);
    const start = cur[0].startMs;
    const end = cur[cur.length - 1].endMs;
    // Listed emphasis words get a snap zoom (emphasisTimes), not a hold: they can appear in every sentence.
    const punch = /!["»”)]?$/.test(last) || (sentenceEnd && z > 1 && end - start < 3500);
    out.push({ words: cur, start, end, z, sentenceEnd, punch });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    if (prev && (w.startMs - prev.endMs > 160 || w.footageId !== prev.footageId)) flush();
    cur.push(w);
    if (BREAK.test(w.text.trim())) flush();
  }
  flush();
  return out;
};

/** Widest word gap near `target` inside (from, to): the natural place for an extra cut in a long phrase. */
const splitIn = (words: OW[], from: number, to: number, target: number) => {
  let best = target;
  let gap = -1;
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1].endMs;
    const b = words[i].startMs;
    const mid = (a + b) / 2;
    if (mid <= from + MIN_SHOT || mid >= to - MIN_SHOT || Math.abs(mid - target) > 900) continue;
    if (b - a > gap) {
      gap = b - a;
      best = mid;
    }
  }
  return Math.round(best);
};

/** Move a cut onto a beat inside the same word gap, then off any blink. */
const refineCut = (t: number, words: OW[], beats: number[], seg: Segment, analysis: Analysis) => {
  const i = words.findIndex((w) => w.startMs >= t);
  const lo = (i > 0 ? words[i - 1].endMs : t - 120) - 40;
  const hi = (i >= 0 ? words[i].startMs : t + 120) + 40;
  const beat = beats.filter((b) => b >= lo && b <= hi).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
  let cut = beat ?? t;
  const a = analysis[seg.footageId];
  const src = (ms: number) => seg.inMs + (ms - seg.startMs);
  if (blinkAt(a, src(cut + 66))) {
    for (const d of [100, -100, 200, -200, 300]) {
      if (cut + d > lo && cut + d < hi && !blinkAt(a, src(cut + d + 66))) {
        cut += d;
        break;
      }
    }
  }
  return Math.round(cut);
};

/**
 * Shots for the rhythm engine, or null when the footage has no energy analysis (the director then
 * falls back to the classic timer). `beats` are output-timeline ms (already offset/looped).
 */
export const rhythmShots = (project: Project, transcripts: Record<string, Word[]>, analysis: Analysis, beats: number[] = []): RhythmShot[] | null => {
  const cfg = project.director;
  const words = scoredWords(project, transcripts, analysis);
  if (!words) return null;
  const emph = emphasisTimes(project, words);
  const segs = toSegments(project);
  const isAudio = (seg: Segment) => project.footage.find((f) => f.id === seg.footageId)?.kind === "audio";
  const base = cfg.maxShotMs;
  const raw: RhythmShot[] = [];
  let n = 0;

  segs.forEach((seg, si) => {
    const segEnd = seg.startMs + (seg.outMs - seg.inMs);
    const prev = segs[si - 1];
    const hardCut = si > 0 && (prev.footageId !== seg.footageId || prev.outMs !== seg.inMs);
    const push = (start: number, end: number, extra: Partial<RhythmShot> = {}) => {
      if (end - start < 80) return;
      raw.push({ seg, start, end, hardCut: hardCut && start === seg.startMs, level: "medium", ...extra });
      n++;
    };
    if (isAudio(seg)) return push(seg.startMs, segEnd);
    const sw = words.filter((w) => w.startMs >= seg.startMs - 1 && w.startMs < segEnd);
    const ph = phrasesOf(sw);
    if (!ph.length) return push(seg.startMs, segEnd);
    const target = (at: number, z: number) => base * Math.min(1.45, Math.max(0.65, 1.15 - 0.35 * z)) * (at < 3000 ? 0.6 : 1) * VARY[n % VARY.length];
    const gapAfter = (i: number) => (i + 1 < ph.length ? Math.round((ph[i].end + ph[i + 1].start) / 2) : segEnd);

    let cursor = seg.startMs;
    let zAcc: number[] = [];
    for (let i = 0; i < ph.length; i++) {
      const p = ph[i];
      if (p.punch && p.end - p.start <= 5000) {
        // Close what came before (if it's a real shot), then hold the punchline in one take.
        const before = i > 0 ? gapAfter(i - 1) : cursor;
        if (before - cursor >= MIN_SHOT) {
          push(cursor, before, { level: levelFor(avg(zAcc)) });
          cursor = before;
        }
        const end = gapAfter(i);
        push(cursor, end, { hold: true, level: "tight" });
        cursor = end;
        zAcc = [];
        continue;
      }
      zAcc.push(p.z);
      const end = gapAfter(i);
      const t = target(cursor, avg(zAcc));
      if (end - cursor >= t && end - cursor >= MIN_SHOT) {
        // A long phrase on its own gets an extra cut at its widest inner pause.
        if (end - cursor > t * 1.6) {
          const mid = splitIn(sw, cursor, end, cursor + t);
          if (mid > cursor + MIN_SHOT && mid < end - MIN_SHOT) {
            push(cursor, mid, { level: levelFor(avg(zAcc)) });
            cursor = mid;
          }
        }
        push(cursor, end, { level: levelFor(avg(zAcc)) });
        cursor = end;
        zAcc = [];
      }
    }
    if (segEnd - cursor >= 1) {
      // Fold a tiny tail into the previous shot of this segment.
      const last = raw[raw.length - 1];
      if (segEnd - cursor < MIN_SHOT && last && last.seg === seg) last.end = segEnd;
      else push(cursor, segEnd, { level: levelFor(avg(zAcc)) });
    }
  });

  // Beat + blink refinement of every internal cut (shared boundary of two shots in the same segment).
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1];
    const b = raw[i];
    if (a.seg !== b.seg || isAudio(b.seg)) continue;
    const t = refineCut(b.start, words, beats, b.seg, analysis);
    if (t - a.start >= MIN_SHOT * 0.7 && b.end - t >= MIN_SHOT * 0.7) {
      a.end = t;
      b.start = t;
    }
  }

  // Emphasis: a short snap shot on the word (not inside holds; those already sit tight).
  const out: RhythmShot[] = [];
  for (const r of raw) {
    const at = emph.find((t) => t >= r.start - 60 && t < r.end - 500);
    if (at === undefined || r.hold || isAudio(r.seg)) {
      out.push(r);
      continue;
    }
    const s = Math.max(r.start, at - 60);
    const e = Math.min(r.end, s + 1300);
    const before = s - r.start >= MIN_SHOT;
    if (before) out.push({ ...r, end: s });
    out.push({ ...r, start: before ? s : r.start, end: e, snap: true, level: "tight", hardCut: before ? false : r.hardCut });
    if (r.end - e >= MIN_SHOT) out.push({ ...r, start: e, hardCut: false, level: r.level });
    else out[out.length - 1].end = r.end;
  }

  // Never the same framing twice in a row (a change must be visible, and it hides jump cuts):
  // snaps and holds keep "tight", so the neighbour moves instead.
  const fixed = (x: RhythmShot) => x.snap || x.hold;
  const other = (l: Level, x: RhythmShot) => (l === "medium" ? (avgZ(words, x) >= 0 ? "tight" : "wide") : "medium");
  if (out[0] && !out[0].hold) out[0].level = "wide"; // the opening reveal
  for (let i = 1; i < out.length; i++) {
    const s = out[i];
    const p = out[i - 1];
    if (p.level !== s.level || isAudio(s.seg)) continue;
    if (!fixed(s)) s.level = other(s.level, s);
    else if (!fixed(p) && i - 1 > 0) p.level = other(p.level, p) === out[i - 2].level ? "wide" : other(p.level, p);
  }
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    if (cfg.track) s.face = faceIn(analysis[s.seg.footageId], s.seg.inMs + (s.start - s.seg.startMs), s.seg.inMs + (s.end - s.seg.startMs));
  }
  return out;
};

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const avgZ = (words: OW[], s: { start: number; end: number }) => avg(words.filter((w) => w.startMs >= s.start && w.startMs < s.end).map((w) => w.z));
const levelFor = (z: number): Level => (z > 0.6 ? "tight" : z < -0.5 ? "wide" : "medium");

/** Shot-length variety (coefficient of variation): < 0.25 reads as a metronome. */
export const shotVariety = (lengths: number[]) => {
  const m = avg(lengths);
  return m ? Math.sqrt(avg(lengths.map((l) => (l - m) ** 2))) / m : 0;
};
