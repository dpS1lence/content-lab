/**
 * Cuts on the beat (pure): where the cuts between clips fall against the music, and how far each can move to
 * land on a beat without touching a spoken word. The director already snaps camera moves INSIDE a clip
 * (rhythm.ts); this is for the clips themselves, which matters most in montages and music-led videos.
 *
 * A cut moves by trimming or extending the outgoing clip's end, so every later clip shifts with it: cuts are
 * solved left to right against the already-moved timeline, on beats that stay where they are.
 */
import type { Analysis } from "./analysis";
import type { Asset } from "./library";
import { musicOffsetMs, payoffMs, timelineBeats } from "./music";
import type { Project, Word } from "./schema";
import { toSegments, totalDurationMs } from "./timeline";

/** Closer than this reads as "on the beat" (about two frames). */
export const ON_BEAT_MS = 70;
/** Longest move of a cut, by default. */
export const MAX_MOVE_MS = 250;
/** Shortest clip a trim may leave. */
const MIN_CLIP_MS = 400;
/** Room kept around words when an edge moves. */
const WORD_PAD_MS = 60;

export type BeatCut = {
  /** The outgoing clip (index); the cut is at its end. */
  clip: number;
  atMs: number;
  /** Distance to the nearest beat after the earlier moves (+ = the cut is late). */
  offMs: number;
  /** How far to move the clip's end (0 = leave it), and the new source out point. */
  moveMs: number;
  outMs: number;
};

/** The music's beats on the output timeline as they are now, and the track offset they were read at. */
export const projectBeats = (project: Project, transcripts: Record<string, Word[]>, assets: Record<string, Asset>, analysis: Analysis) => {
  const track = project.music?.asset ? assets[project.music.asset] : undefined;
  const offsetMs = musicOffsetMs(project, track, payoffMs(project, transcripts, analysis));
  // A little past the end: moving cuts later can make the video longer.
  return { offsetMs, beats: timelineBeats(project, track, offsetMs, totalDurationMs(project) + 5000) };
};

export const beatCuts = (project: Project, transcripts: Record<string, Word[]>, assets: Record<string, Asset>, analysis: Analysis, maxMs = MAX_MOVE_MS): BeatCut[] => {
  const { beats } = projectBeats(project, transcripts, assets, analysis);
  if (!beats.length) return [];
  const last = beats[beats.length - 1];
  const segs = toSegments(project);
  const out: BeatCut[] = [];
  let shift = 0; // how far the earlier moves pushed everything after them
  for (let i = 0; i + 1 < segs.length; i++) {
    const s = segs[i];
    const next = segs[i + 1];
    const cut = s.startMs + (s.outMs - s.inMs) + shift;
    if (cut < beats[0] || cut > last) continue; // no music here
    if (next.gapMs) continue; // freely placed: empty time, not a cut
    if (next.footageId === s.footageId && next.inMs === s.outMs) continue; // a split clip plays on: nothing to see
    const near = [...beats].sort((a, b) => Math.abs(a - cut) - Math.abs(b - cut)).slice(0, 2);
    const c: BeatCut = { clip: i, atMs: cut, offMs: Math.round(cut - near[0]), moveMs: 0, outMs: s.outMs };
    if (Math.abs(c.offMs) > ON_BEAT_MS) {
      const words = s.mute ? [] : (transcripts[s.footageId] ?? []);
      const end = project.footage.find((f) => f.id === s.footageId)?.durationMs ?? s.outMs;
      // Extending must not replay what the next clip shows.
      const limit = next.footageId === s.footageId && next.inMs > s.outMs ? Math.min(end, next.inMs) : end;
      for (const b of near) {
        const move = Math.round(b - cut);
        const to = s.outMs + move;
        if (Math.abs(move) > maxMs || to > limit || to - s.inMs < MIN_CLIP_MS) continue;
        const [a, z] = move < 0 ? [to - WORD_PAD_MS, s.outMs] : [s.outMs, to + WORD_PAD_MS];
        if (words.some((w) => w.endMs > a && w.startMs < z)) continue;
        c.moveMs = move;
        c.outMs = to;
        break;
      }
    }
    shift += c.moveMs;
    out.push(c);
  }
  return out;
};
