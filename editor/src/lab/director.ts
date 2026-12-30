/**
 * Auto-director: turns the cut list into shots with camera motion.
 *  - engine "rhythm" (default, needs `lab analyze`): shots follow speech energy, sentences and the music
 *    beat; framing has three levels chosen by intensity; punchlines are held (src/lab/rhythm.ts).
 *  - engine "classic" (or no analysis): a visual change every `maxShotMs`, alternating wide/tight.
 * With `track`, every shot carries the speaker's face so the renderer frames and zooms on it.
 * Pure functions, no React.
 */
import type { Framing } from "../ds/Motion";
import { faceIn, type Analysis, type Face } from "./analysis";
import { rhythmShots, type Level } from "./rhythm";
import type { ManualShot, Project, Word } from "./schema";
import { type Segment, outputWords, toSegments } from "./timeline";

/** Extra inputs for the director: footage analysis and the music beat grid (output-timeline ms). */
export type DirectCtx = { analysis?: Analysis; beats?: number[] };

export type Shot = Segment & {
  /** Output-timeline start/end of this shot. */
  startMs: number;
  endMs: number;
  /** Offset into the source file where this shot starts. */
  srcInMs: number;
  framing: Framing;
  /** True when the shot starts at a real cut (different footage or a removed gap). */
  hardCut: boolean;
  /** Framing level (rhythm engine); the renderer turns it into a face-relative zoom. */
  level?: Level;
  /** Median face during the shot (source-normalized), when tracked. */
  face?: Face;
  /** A held punchline (never split). */
  hold?: boolean;
};

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Best split point near `target`: the middle of the widest word gap within ±600 ms. */
const splitPoint = (words: Word[], from: number, to: number, target: number) => {
  let best = target;
  let bestGap = -1;
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1].endMs;
    const b = words[i].startMs;
    const mid = (a + b) / 2;
    if (mid <= from + 900 || mid >= to - 900 || Math.abs(mid - target) > 600) continue;
    if (b - a > bestGap) {
      bestGap = b - a;
      best = mid;
    }
  }
  return Math.round(best);
};

/** Whip into this shot: every footage change when `whip` is on, otherwise only the cuts listed in `whipAt`. */
const whipAt = (cfg: Project["director"], startMs: number, footageCut: boolean) =>
  cfg.whip !== false ? footageCut : (cfg.whipAt ?? []).some((t) => Math.abs(t - startMs) <= 120);

export const direct = (project: Project, transcripts: Record<string, Word[]>, ctx: DirectCtx = {}): Shot[] => {
  const cfg = project.director;
  const analysis = ctx.analysis ?? {};
  if (cfg.manual?.length) return manualShots(project, analysis);
  if (cfg.enabled && !cfg.smooth && cfg.engine === "rhythm") {
    const r = rhythmShots(project, transcripts, analysis, ctx.beats);
    if (r) {
      const P = cfg.punchScale;
      const scaleOf = { wide: 1, medium: 1 + (P - 1) * 0.55, tight: P } as const;
      return r
        .filter((x) => x.end - x.start > 80)
        .map((x, i, all): Shot => {
          const prev = all[i - 1];
          let kind: Framing["kind"] = "push";
          if (x.snap) kind = "snap";
          else if (i === 0) kind = "pull";
          else if (whipAt(cfg, x.start, x.hardCut && x.seg.footageId !== prev?.seg.footageId)) kind = "whip";
          else if (prev?.hold) kind = "pull"; // breathe out after a held punchline
          return {
            ...x.seg,
            startMs: x.start,
            endMs: x.end,
            srcInMs: x.seg.inMs + (x.start - x.seg.startMs),
            framing: { kind, scale: scaleOf[x.level], x: cfg.focusX, y: cfg.focusY },
            hardCut: x.hardCut,
            level: x.level,
            face: x.face,
            hold: x.hold,
          };
        });
    }
  }
  return classic(project, transcripts, analysis);
};

const classic = (project: Project, transcripts: Record<string, Word[]>, analysis: Analysis): Shot[] => {
  const cfg = project.director;
  const faceOf = (seg: Segment, start: number, end: number) =>
    cfg.track ? faceIn(analysis[seg.footageId], seg.inMs + (start - seg.startMs), seg.inMs + (end - seg.startMs)) : undefined;
  const segs = toSegments(project);
  const words = outputWords(project, transcripts);
  const focus = { x: cfg.focusX, y: cfg.focusY };
  // Voice-over segments show a designed scene, not footage: one shot, no splits, no snap zooms.
  const isAudio = (seg: Segment) => project.footage.find((f) => f.id === seg.footageId)?.kind === "audio";

  // 1. Split each segment into shots no longer than maxShotMs, cutting between words.
  type Raw = { seg: Segment; start: number; end: number; hardCut: boolean };
  const raw: Raw[] = [];
  segs.forEach((seg, i) => {
    const segEnd = seg.startMs + (seg.outMs - seg.inMs);
    const prev = segs[i - 1];
    const hardCut = i > 0 && (prev.footageId !== seg.footageId || prev.outMs !== seg.inMs);
    let start = seg.startMs;
    let first = true;
    if (!cfg.enabled || cfg.smooth || isAudio(seg)) {
      raw.push({ seg, start, end: segEnd, hardCut });
      return;
    }
    while (segEnd - start > cfg.maxShotMs * 1.35) {
      const cut = splitPoint(words, start, segEnd, start + cfg.maxShotMs);
      raw.push({ seg, start, end: cut, hardCut: first && hardCut });
      start = cut;
      first = false;
    }
    raw.push({ seg, start, end: segEnd, hardCut: first && hardCut });
  });

  // 2. Emphasis words become their own short snap-zoom shot.
  const emph = new Set(cfg.emphasis.map(norm));
  const withEmphasis: (Raw & { snap?: boolean })[] = [];
  for (const r of raw) {
    const hit = cfg.enabled && !cfg.smooth && !isAudio(r.seg)
      ? words.find((w) => w.startMs >= r.start - 50 && w.startMs < r.end - 500 && (emph.has(norm(w.text)) || /!$/.test(w.text.trim())))
      : undefined;
    if (!hit) {
      withEmphasis.push(r);
      continue;
    }
    const s = Math.max(r.start, hit.startMs - 60);
    const e = Math.min(r.end, s + 1300);
    withEmphasis.push({ ...r, end: s });
    withEmphasis.push({ seg: r.seg, start: s, end: e, hardCut: false, snap: true });
    if (e < r.end) withEmphasis.push({ seg: r.seg, start: e, end: r.end, hardCut: false });
  }

  // 3. Assign framing: alternate wide/tight on every change; vary motion so it never feels looped.
  return withEmphasis
    .filter((r) => r.end - r.start > 80)
    .map((r, i): Shot => {
      const tight = i % 2 === 1;
      if (cfg.enabled && cfg.smooth) {
        // Smooth: open with a gentle pull, then a slow push per take; alternate framing only at real cuts.
        const kind: Framing["kind"] = i === 0 ? "pull" : whipAt(cfg, r.start, r.hardCut && r.seg.footageId !== withEmphasis[i - 1]?.seg.footageId) ? "whip" : "push";
        return {
          ...r.seg,
          startMs: r.start,
          endMs: r.end,
          srcInMs: r.seg.inMs + (r.start - r.seg.startMs),
          framing: { kind, scale: tight ? 1 + (cfg.punchScale - 1) * 0.5 : 1, ...focus },
          hardCut: r.hardCut,
          level: tight ? "medium" : "wide",
          face: faceOf(r.seg, r.start, r.end),
        };
      }
      let kind: Framing["kind"] = "push";
      if (!cfg.enabled) kind = "none";
      else if (r.snap) kind = "snap";
      else if (i === 0) kind = "pull"; // opening reveal: motion from frame 1
      else if (whipAt(cfg, r.start, r.hardCut && r.seg.footageId !== withEmphasis[i - 1]?.seg.footageId)) kind = "whip";
      else if (i % 5 === 4) kind = "pull";
      const scale = !cfg.enabled ? 1 : r.snap ? cfg.punchScale : tight ? cfg.punchScale : 1;
      return {
        ...r.seg,
        startMs: r.start,
        endMs: r.end,
        srcInMs: r.seg.inMs + (r.start - r.seg.startMs),
        framing: { kind, scale, ...focus },
        hardCut: r.hardCut,
        level: !cfg.enabled ? "wide" : r.snap || tight ? "tight" : "wide",
        face: faceOf(r.seg, r.start, r.end),
      };
    });
};

export type Zoom = { atMs: number; durationMs: number; scale: number; x: number; y: number; easeInMs?: number; easeOutMs?: number; track?: { ms: number; x: number; y?: number }[] };

/**
 * Smooth mode: an eased zoom-in on every emphasis word, held to the end of its sentence (max 3 s),
 * so the camera moves with the meaning instead of on a timer.
 */
export const autoZooms = (project: Project, transcripts: Record<string, Word[]>): Zoom[] => {
  const cfg = project.director;
  if (!cfg.enabled || !cfg.smooth || !cfg.emphasis.length) return [];
  const emph = new Set(cfg.emphasis.map(norm));
  const audio = new Set(project.footage.filter((f) => f.kind === "audio").map((f) => f.id));
  const words = outputWords(project, transcripts).filter((w) => !audio.has(w.footageId ?? ""));
  const segs = toSegments(project);
  const out: Zoom[] = [];
  words.forEach((w, i) => {
    if (!emph.has(norm(w.text))) return;
    const start = w.startMs - 250;
    if (out.length && start < out[out.length - 1].atMs + out[out.length - 1].durationMs) return; // never overlap
    let end = w.endMs;
    for (let j = i; j < words.length; j++) {
      if (words[j].footageId !== w.footageId || words[j].startMs - end > 450) break;
      end = words[j].endMs;
      if (/[.!?…]$/.test(words[j].text.trim()) || end - start > 3000) break;
    }
    // Finish inside the clip it starts in, so a zoom never carries across a cut.
    const seg = segs.find((g) => w.startMs >= g.startMs && w.startMs < g.startMs + (g.outMs - g.inMs));
    const segEnd = seg ? seg.startMs + (seg.outMs - seg.inMs) : Infinity;
    const durationMs = Math.min(3000, Math.max(1400, end - start + 400), segEnd - start);
    if (durationMs < 1000) return;
    out.push({ atMs: start, durationMs, scale: 1 + (cfg.punchScale - 1), x: cfg.focusX, y: cfg.focusY });
  });
  return out;
};

/**
 * Shots set by the user on the timeline (director.manual), cut at clip boundaries so each shot belongs to one
 * segment. Gaps (the timeline grew after the shots were placed) get a plain wide shot. Faces still come from
 * the analysis, so the framing follows the speaker exactly like the engine's shots.
 */
const manualShots = (project: Project, analysis: Analysis): Shot[] => {
  const cfg = project.director;
  const P = cfg.punchScale;
  const scaleOf = { wide: 1, medium: 1 + (P - 1) * 0.55, tight: P } as const;
  const manual = [...(cfg.manual ?? [])].sort((a, b) => a.startMs - b.startMs);
  const out: Shot[] = [];
  const push = (seg: Segment, s: number, e: number, m: Pick<ManualShot, "kind" | "level">, first: boolean) => {
    if (e - s < 40) return;
    const srcInMs = seg.inMs + (s - seg.startMs);
    out.push({
      ...seg,
      startMs: s,
      endMs: e,
      srcInMs,
      framing: { kind: first ? m.kind : "none", scale: scaleOf[m.level], x: cfg.focusX, y: cfg.focusY },
      hardCut: s === seg.startMs && out.length > 0,
      level: m.level,
      face: cfg.track ? faceIn(analysis[seg.footageId], srcInMs, srcInMs + (e - s)) : undefined,
    });
  };
  for (const seg of toSegments(project)) {
    const end = seg.startMs + (seg.outMs - seg.inMs);
    let t = seg.startMs;
    for (const m of manual) {
      if (m.endMs <= t || m.startMs >= end) continue;
      if (m.startMs > t) push(seg, t, m.startMs, { kind: "none", level: "wide" }, true);
      const s = Math.max(t, m.startMs);
      const e = Math.min(end, m.endMs);
      // A move that started in an earlier clip carries on as a held framing after the cut.
      push(seg, s, e, m, s === m.startMs || s === seg.startMs);
      t = e;
    }
    if (t < end) push(seg, t, end, { kind: "none", level: "wide" }, true);
  }
  return out;
};
