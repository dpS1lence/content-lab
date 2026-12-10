/** Pure timeline math: cut list → output segments, captions and pages. No React here. */
import type { Clip, Project, Word } from "./schema";
import type { Analysis, FootageAnalysis } from "./analysis";

export type Segment = Clip & { startMs: number; file: string };

export const resolveClips = (project: Project): Clip[] =>
  project.clips.length
    ? project.clips
    : project.footage
        .filter((f) => f.kind !== "audio")
        .map((f) => ({ footageId: f.id, inMs: 0, outMs: f.durationMs }));

/** Clips placed one after another on the output timeline. */
export const toSegments = (project: Project): Segment[] => {
  let t = 0;
  return resolveClips(project).map((c) => {
    const f = project.footage.find((x) => x.id === c.footageId);
    if (!f) throw new Error(`Clip references unknown footage "${c.footageId}"`);
    t += Math.max(0, c.gapMs ?? 0); // a freely placed clip leaves empty time before it
    const seg = { ...c, startMs: t, file: f.file };
    t += c.outMs - c.inMs;
    return seg;
  });
};

/**
 * Frame range of a segment on the output timeline. Start and end are both rounded from the running
 * timeline (never start + rounded length), so consecutive segments always meet with no gap or overlap.
 */
export const segmentFrames = (seg: Segment, fps: number): [from: number, to: number] => {
  const f = (ms: number) => Math.round((ms / 1000) * fps);
  return [f(seg.startMs), f(seg.startMs + (seg.outMs - seg.inMs))];
};

/** Where the footage ends: the end of the last clip (clips may have empty time between them). */
export const bodyDurationMs = (project: Project) =>
  toSegments(project).reduce((end, s) => Math.max(end, s.startMs + (s.outMs - s.inMs)), 0);

export const totalDurationMs = (project: Project) => {
  const end = project.overlays.endCard;
  // Only the "app" ending adds a card after the footage; "overlay" sits on the last line, "loop" has none.
  return bodyDurationMs(project) + (end.enabled && end.style === "app" ? end.durationMs : 0);
};

/** Words that survive the cut, shifted onto the output timeline. */
export const outputWords = (project: Project, transcripts: Record<string, Word[]>): (Word & { footageId?: string })[] =>
  toSegments(project).flatMap((s) =>
    (transcripts[s.footageId] ?? [])
      .filter((w) => w.startMs >= s.inMs - 40 && w.endMs <= s.outMs + 40)
      .map((w) => ({
        ...w,
        footageId: s.footageId,
        startMs: Math.max(s.startMs, s.startMs + w.startMs - s.inMs),
        endMs: Math.min(s.startMs + (s.outMs - s.inMs), s.startMs + w.endMs - s.inMs),
      })),
  );

/** Words the viewer actually hears: muted clips (e.g. B-roll under a later voice-over) get no captions and duck nothing. */
export const heardWords = (project: Project, transcripts: Record<string, Word[]>) => {
  const muted = toSegments(project).filter((s) => s.mute);
  const clipWords = outputWords(project, transcripts).filter((w) => !muted.some((s) => w.startMs >= s.startMs - 1 && w.startMs < s.startMs + (s.outMs - s.inMs)));
  return [...clipWords, ...voiceOverWords(project, transcripts)].sort((a, b) => a.startMs - b.startMs);
};

/** Words of a voice-over recorded separately and placed on the music lane (when it has a transcript under its asset id). */
export const voiceOverWords = (project: Project, transcripts: Record<string, Word[]>): (Word & { footageId?: string })[] => {
  const m = project.music;
  const words = m?.asset ? transcripts[m.asset] : undefined;
  if (!m || !words?.length) return [];
  const shift = (m.startMs ?? 0) - (m.offsetMs ?? 0);
  return words
    .map((w) => ({ ...w, footageId: m.asset, startMs: w.startMs + shift, endMs: w.endMs + shift }))
    .filter((w) => w.startMs >= (m.startMs ?? 0) && (m.endMs === undefined || w.startMs < m.endMs));
};

/**
 * Audio fades at a clip's edges (ms), like an editor's handles: a clip whose speech ends well before the cut
 * lets the word ring out, then fades the room away over the tail (up to 400 ms) instead of stopping dead; the
 * lead-in before the first word fades up (up to 120 ms). Cuts inside speech get a short ease (EDGE_MS) so they never stop dead.
 */
/** Shortest edge fade (ms): a cut right next to speech still eases out instead of stopping dead. */
export const EDGE_MS = 40;

export const edgeFades = (seg: Pick<Segment, "inMs" | "outMs">, words: Word[]): { inMs: number; outMs: number } => {
  const inside = words.filter((w) => w.endMs > seg.inMs && w.startMs < seg.outMs);
  if (!inside.length) return { inMs: EDGE_MS, outMs: EDGE_MS };
  const lead = inside[0].startMs - seg.inMs;
  const tail = seg.outMs - inside[inside.length - 1].endMs;
  return {
    inMs: lead >= 60 ? Math.min(120, lead) : EDGE_MS,
    outMs: tail >= 200 ? Math.min(400, tail - 100) : EDGE_MS,
  };
};

/** Half-length of the sound crossfade at a cut between two clips (ms). */
export const XFADE_HALF_MS = 100;

/** Longest room-tone handle at a cut (ms): how far a clip's own room sound may run past the cut, or start before it. */
export const ROOM_HANDLE_MS = 250;

/** Source ms from `ms` to the nearest transcribed word after (dir 1) or before (dir -1) it; Infinity when there is none. */
const wordGapMs = (words: Word[], ms: number, dir: 1 | -1): number =>
  dir > 0
    ? words.reduce((m, w) => (w.startMs >= ms - 1 ? Math.min(m, w.startMs - ms) : m), Infinity)
    : words.reduce((m, w) => (w.endMs <= ms + 1 ? Math.min(m, ms - w.endMs) : m), Infinity);

/** Below this a clip is in a pause (room tone only): its 30th-percentile loudness + 3 dB. Cached per envelope. */
const quietDbCache = new WeakMap<number[], number>();
const quietDb = (db: number[]) => {
  let q = quietDbCache.get(db);
  if (q === undefined) {
    const s = [...db].sort((a, b) => a - b);
    q = s[Math.floor(s.length * 0.3)] + 3;
    quietDbCache.set(db, q);
  }
  return q;
};

/**
 * Room tone available at a source time (ms): how long the clip stays in a pause after (dir 1) or before (dir -1)
 * `ms` per its energy envelope, capped at ROOM_HANDLE_MS and never reaching a transcribed word (40 ms margin),
 * so no syllable that was cut out leaks back in. 0 without an envelope.
 */
export const roomHandleMs = (a: FootageAnalysis | undefined, words: Word[], ms: number, dir: 1 | -1, capMs = ROOM_HANDLE_MS): number => {
  const e = a?.energy;
  if (!e?.db.length) return 0;
  const quiet = quietDb(e.db);
  const i0 = Math.floor(ms / e.hopMs);
  let n = 0;
  while ((n + 1) * e.hopMs <= capMs) {
    const i = dir > 0 ? i0 + n : i0 - 1 - n;
    if (i < 0 || i >= e.db.length || e.db[i] >= quiet) break;
    n++;
  }
  return Math.max(0, Math.min(n * e.hopMs, wordGapMs(words, ms, dir) - 40));
};

/**
 * Sound crossfades at the cuts, in whole frames (index i = the cut before segment i).
 * `out`: the outgoing clip's sound keeps running that many frames past the cut while it fades out.
 * `in`: the incoming clip's sound starts that many frames before the cut while it fades in.
 * Where a clip has room tone at the cut (a pause, see roomHandleMs) that side *holds*: the clip plays at full
 * level up to the cut and its room sound fades over the handle (up to 250 ms), so the background of one place
 * flows into the next with no dip and no jump. Elsewhere it is an equal-power crossfade centred on the cut
 * (up to 100 ms a side), shortened so it never reaches into a word. Each side is limited by the spare audio
 * that clip has beyond its in/out point. Without room tone it is 0 where that clip already fades its own edge
 * over a pause (a long tail or lead-in, see edgeFades) or has no sound.
 */
export type Crossfade = { out: number; in: number; outHold?: boolean; inHold?: boolean; joined?: boolean };
/** Where a clip point sits on its sound's master clock: the synced-to file's time for a `syncTo` footage, else its own. */
const masterMs = (project: Project, footageId: string, ms: number) => {
  const f = project.footage.find((x) => x.id === footageId);
  return f?.syncTo ? { id: f.syncTo.footageId, ms: ms - f.syncTo.offsetMs } : { id: footageId, ms };
};

/** Two neighbouring clips that are one continuous sound (same master recording, no time jump at the cut). */
export const joinedSound = (project: Project, prev: Clip, next: Clip) => {
  const a = masterMs(project, prev.footageId, prev.outMs);
  const b = masterMs(project, next.footageId, next.inMs);
  return a.id === b.id && Math.abs(a.ms - b.ms) < 40;
};

/** Frame offset of a file's audio against its master (0 for the master itself). */
export const syncFrames = (project: Project, footageId: string, fps: number) => {
  const f = project.footage.find((x) => x.id === footageId);
  return f?.syncTo ? Math.round((f.syncTo.offsetMs * fps) / 1000) : 0;
};

export const crossfades = (project: Project, transcripts: Record<string, Word[]>, fps: number, analysis: Analysis = {}): Crossfade[] => {
  const segs = toSegments(project);
  const half = project.cut.crossfadeMs ?? XFADE_HALF_MS;
  const frames = (ms: number) => Math.floor((Math.max(0, ms) * fps) / 1000);
  // Camera and B-roll clips carry their own sound (room, hall); screen recordings and voice files don't crossfade.
  const audible = (s: Segment) => !s.mute && ["camera", "broll"].includes(project.footage.find((x) => x.id === s.footageId)?.kind ?? "camera");
  return segs.map((next, i) => {
    const prev = segs[i - 1];
    if (!prev || (!audible(prev) && !audible(next))) return { out: 0, in: 0 };
    // One unbroken sound across the cut (another angle of the same take): no handles, nothing to blend.
    if (joinedSound(project, prev, next)) return { out: 0, in: 0, joined: true };
    // A cut to another recording (another place, another room) blends twice as long as a jump cut in one take.
    const want = Math.round(((prev.footageId === next.footageId ? half : half * 2) * fps) / 1000);
    const dur = project.footage.find((x) => x.id === prev.footageId)?.durationMs ?? prev.outMs;
    const spareAfter = Math.floor(((dur - prev.outMs) * fps) / 1000) - 1;
    const spareBefore = Math.floor((next.inMs * fps) / 1000);
    const pw = transcripts[prev.footageId] ?? [];
    const nw = transcripts[next.footageId] ?? [];
    const outLong = edgeFades(prev, pw).outMs > EDGE_MS;
    const inLong = edgeFades(next, nw).inMs > EDGE_MS;
    // Room tone wins: a clip that would fade its own edge over a pause holds instead, so the cut never dips to silence.
    const side = (long: boolean, room: number, gap: number, spare: number) => {
      const hold = Math.min(frames(room), spare);
      if (hold >= 2) return { n: hold, hold: true };
      if (long) return { n: 0, hold: false };
      return { n: Math.max(0, Math.min(want, spare, frames(gap - 20))), hold: false };
    };
    // Room tone between two places blends longer than within one take.
    const cap = (prev.footageId === next.footageId ? 1 : 2) * Math.max(ROOM_HANDLE_MS, half);
    const o = side(outLong, roomHandleMs(analysis[prev.footageId], pw, prev.outMs, 1, cap), wordGapMs(pw, prev.outMs, 1), spareAfter);
    const n = side(inLong, roomHandleMs(analysis[next.footageId], nw, next.inMs, -1, cap), wordGapMs(nw, next.inMs, -1), spareBefore);
    // A muted clip has no sound to blend: the other side still eases out/in over its own handle.
    return { out: audible(prev) ? o.n : 0, in: audible(next) ? n.n : 0, outHold: o.hold, inHold: n.hold };
  });
};

/** Equal-power crossfade gains for a frame of a `half`-frame crossfade: p = position in the whole 2·half window (0..1). */
export const xfadeIn = (p: number) => Math.sin((Math.min(1, Math.max(0, p)) * Math.PI) / 2);
export const xfadeOut = (p: number) => Math.cos((Math.min(1, Math.max(0, p)) * Math.PI) / 2);

export type CaptionPage = { startMs: number; endMs: number; words: Word[] };

const SENTENCE_END = /[.!?…]["»”)]?$/;

/**
 * Group words into on-screen pages. A page breaks at sentence ends, pauses over 600 ms,
 * or when it would exceed maxWords / maxChars.
 */
export const toPages = (words: (Word & { footageId?: string })[], maxWords = 6, maxChars = 30): CaptionPage[] => {
  const pages: CaptionPage[] = [];
  let cur: (Word & { footageId?: string })[] = [];
  const flush = () => {
    if (!cur.length) return;
    pages.push({ startMs: cur[0].startMs, endMs: cur[cur.length - 1].endMs, words: cur });
    cur = [];
  };
  for (const w of words) {
    const prev = cur[cur.length - 1];
    const chars = cur.reduce((n, x) => n + x.text.trim().length + 1, 0) + w.text.trim().length;
    // A new speaker (different source file) always starts a new page.
    const speakerChange = prev && prev.footageId !== w.footageId;
    if (prev && (speakerChange || w.startMs - prev.endMs > 600 || cur.length >= maxWords || chars > maxChars)) flush();
    cur.push(w);
    if (SENTENCE_END.test(w.text.trim())) flush();
  }
  flush();
  // Hold each page until the next one starts (max +700 ms) so captions don't flicker.
  return pages.map((p, i) => ({
    ...p,
    endMs: Math.min(pages[i + 1]?.startMs ?? p.endMs + 700, p.endMs + 700),
  }));
};
