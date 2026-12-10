/**
 * Edit commands (pure). Every change the timeline editor can make is one `Op`; the editor applies them
 * as you drag, and Claude applies the same ones from the CLI (`lab edit <id> '<op json>'`), so both edit
 * the video the same way and share one undo history.
 *
 * Times are ms on the output timeline unless a field says "source". Touching a track freezes what the
 * engine decided there (clips → cut.manual, camera → director.manual, sounds → sound.auto off, music →
 * fixed offset); `track.auto` hands a track back.
 *
 * Ripple (default on): when the clips change, everything placed on the timeline (graphics, sounds, manual
 * camera shots, the payoff) moves with the footage it sat on.
 */
import { t } from "../../brand/i18n";
import type { Analysis } from "./analysis";
import { engineState } from "./engine";
import type { Asset } from "./library";
import type { Clip, ManualShot, Project, Word } from "./schema";
import { bodyDurationMs, toSegments } from "./timeline";

export const OVERLAY_KINDS = ["elements", "devices", "motion", "broll", "stickers", "lowerThirds", "callouts", "titleCards", "zooms", "graphics", "inScene", "explainers"] as const;
export type OverlayKind = (typeof OVERLAY_KINDS)[number];
export type TrackName = "clips" | "camera" | "sounds" | "music";

export type Op =
  // Clips (the cut)
  | { type: "clip.trim"; i: number; inMs?: number; outMs?: number } // source ms
  | { type: "clip.move"; i: number; to: number }
  | { type: "clip.place"; i: number; atMs: number } // free placement on the output timeline (gaps allowed; pushes later clips right on overlap)
  | { type: "clip.split"; atMs: number }
  | { type: "clip.delete"; i: number }
  | { type: "clip.cut"; fromMs: number; toMs: number } // remove an output range (a word, a pause)
  | { type: "clip.add"; footageId: string; inMs?: number; outMs?: number; at?: number } // source ms; `at` = clip index
  | { type: "clip.set"; i: number; footageId: string }
  | { type: "clip.mute"; i: number; mute: boolean } // silence a clip's own sound
  | { type: "captions.set"; patch: { enabled?: boolean; maxWords?: number; maxChars?: number } }
  // Camera
  | { type: "shot.set"; i: number; kind?: ManualShot["kind"]; level?: ManualShot["level"] }
  | { type: "shot.edge"; i: number; endMs: number }
  | { type: "shot.split"; atMs: number; kind?: ManualShot["kind"]; level?: ManualShot["level"] }
  | { type: "shot.delete"; i: number }
  // Graphics (patch values of null remove a field, e.g. { x: null, y: null } = auto-place again)
  | { type: "overlay.set"; kind: OverlayKind; i: number; patch: Record<string, unknown> }
  | { type: "overlay.add"; kind: OverlayKind; item: Record<string, unknown> }
  | { type: "overlay.delete"; kind: OverlayKind; i: number }
  | { type: "element.add"; asset: string; atMs: number; durationMs?: number; size?: number; anim?: string }
  | { type: "endcard.set"; patch: Record<string, unknown> }
  // Sounds
  | { type: "sfx.set"; i: number; patch: { atMs?: number; volume?: number; asset?: string } }
  | { type: "sfx.delete"; i: number }
  | { type: "sfx.add"; asset: string; atMs: number; volume?: number }
  // Music
  | { type: "music.set"; patch: { asset?: string; offsetMs?: number; volume?: number; duck?: boolean; align?: "none" | "payoff"; endMs?: number | null } }
  // Hand a track back to the engine
  | { type: "track.auto"; track: TrackName };

export type OpEnv = { transcripts: Record<string, Word[]>; assets: Record<string, Asset>; analysis: Analysis; ripple?: boolean };

const MIN_CLIP = 120;
const MIN_SHOT = 150;
const len = (c: Clip) => c.outMs - c.inMs;
const clipsOf = (p: Project): Clip[] => toSegments(p).map(({ footageId, inMs, outMs, mute, gapMs }) => ({ footageId, inMs, outMs, ...(mute ? { mute } : {}), ...(gapMs ? { gapMs } : {}) }));
const bad = (msg: string): never => {
  throw new Error(msg);
};
const at = <T,>(list: T[], i: number, what: string): T => list[i] ?? bad(`No ${what} #${i} (there are ${list.length}).`);

// ---------- freezing what the engine decided ----------

export const freezeCamera = (p: Project, env: OpEnv): Project => {
  if (p.director.manual?.length) return p;
  const { shots } = engineState(p, env.transcripts, env.assets, env.analysis);
  const manual: ManualShot[] = shots.map((s) => ({
    startMs: s.startMs,
    endMs: s.endMs,
    kind: s.framing.kind,
    level: s.level ?? (s.framing.scale > 1.08 ? "tight" : s.framing.scale > 1.02 ? "medium" : "wide"),
  }));
  return { ...p, director: { ...p.director, manual } };
};

export const freezeSounds = (p: Project, env: OpEnv): Project => {
  if (!p.sound.auto) return p;
  const { sfx } = engineState(p, env.transcripts, env.assets, env.analysis);
  const g = p.sound.gain || 1;
  return { ...p, sound: { ...p.sound, auto: false, sfx: sfx.map((e) => ({ atMs: Math.round(e.atMs), asset: e.asset, volume: +(e.volume / g).toFixed(3), role: e.role })) } };
};

// ---------- ripple ----------

/** Where a moment of the old timeline lives on the new one (it follows its footage). */
export const remapper = (before: Project, after: Project) => {
  const A = toSegments(before);
  const B = toSegments(after);
  const bodyA = bodyDurationMs(before);
  const bodyB = bodyDurationMs(after);
  return (t: number): number => {
    if (t >= bodyA) return bodyB + (t - bodyA); // the end card and anything after the footage
    const inClip = A.find((s) => t >= s.startMs && t < s.startMs + len(s));
    if (!inClip) {
      // In empty time between clips: stay the same distance before the next clip.
      const next = A.find((s) => s.startMs > t);
      if (next) return remapper(before, after)(next.startMs) - (next.startMs - t);
    }
    const a = inClip ?? A[A.length - 1];
    if (!a) return Math.min(t, bodyB);
    const src = a.inMs + (t - a.startMs);
    const same = B.filter((s) => s.footageId === a.footageId);
    const hit = same.find((s) => src >= s.inMs && src < s.outMs) ?? same.find((s) => src === s.outMs);
    if (hit) return hit.startMs + (src - hit.inMs);
    if (!same.length) return Math.min(t, bodyB);
    // That moment was cut out: land on the nearest remaining edge of the same footage.
    let best = 0;
    let d = Infinity;
    for (const s of same) {
      const dist = src < s.inMs ? s.inMs - src : src - s.outMs;
      if (dist < d) {
        d = dist;
        best = src < s.inMs ? s.startMs : s.startMs + len(s);
      }
    }
    return best;
  };
};

const rippleItems = (before: Project, after: Project): Project => {
  const map = remapper(before, after);
  const r = (t: number) => Math.round(map(t));
  const body = bodyDurationMs(after);
  const overlays = { ...after.overlays } as Record<string, unknown>;
  for (const k of OVERLAY_KINDS) overlays[k] = (after.overlays[k] as { atMs: number }[]).map((x) => ({ ...x, atMs: r(x.atMs) }));
  let manual = after.director.manual;
  if (manual?.length) {
    const starts = [...new Set(manual.map((m) => r(m.startMs)))];
    const byStart = new Map(manual.map((m) => [r(m.startMs), m] as const));
    const sorted = starts.sort((a, b) => a - b).filter((s, i, all) => s < body - 80 && (i === 0 || s - all[i - 1] >= 80));
    manual = sorted.map((s, i) => ({ ...byStart.get(s)!, startMs: i === 0 ? 0 : s, endMs: sorted[i + 1] ?? body }));
  }
  return {
    ...after,
    overlays: overlays as Project["overlays"],
    director: { ...after.director, manual },
    sound: {
      ...after.sound,
      sfx: after.sound.sfx.map((x) => ({ ...x, atMs: r(x.atMs) })),
      payoffMs: after.sound.payoffMs === undefined ? undefined : r(after.sound.payoffMs),
    },
  };
};

const withClips = (p: Project, clips: Clip[], env: OpEnv): Project => {
  if (!clips.length) bad("A video needs at least one clip.");
  // Freeze the engine's camera and sounds only if they are already manual; auto tracks just recompute.
  const next: Project = { ...p, clips, cut: { ...p.cut, manual: true } };
  return env.ripple === false ? clampCamera(next) : rippleItems(p, next);
};

/** Manual shots must still cover exactly the footage after a non-ripple clip change. */
const clampCamera = (p: Project): Project => {
  const m = p.director.manual;
  if (!m?.length) return p;
  const body = bodyDurationMs(p);
  const kept = m.filter((s) => s.startMs < body - 80).map((s) => ({ ...s }));
  if (!kept.length) return { ...p, director: { ...p.director, manual: undefined } };
  kept[kept.length - 1].endMs = body;
  return { ...p, director: { ...p.director, manual: kept } };
};

// ---------- apply ----------

export const applyOp = (p: Project, op: Op, env: OpEnv): Project => {
  switch (op.type) {
    case "clip.trim": {
      const clips = clipsOf(p);
      const c = at(clips, op.i, "clip");
      const dur = p.footage.find((f) => f.id === c.footageId)?.durationMs ?? Infinity;
      const inMs = Math.round(Math.min(Math.max(0, op.inMs ?? c.inMs), (op.outMs ?? c.outMs) - MIN_CLIP));
      const outMs = Math.round(Math.max(inMs + MIN_CLIP, Math.min(dur, op.outMs ?? c.outMs)));
      clips[op.i] = { ...c, inMs, outMs };
      return withClips(p, clips, env);
    }
    case "clip.move": {
      const clips = clipsOf(p);
      const [c] = clips.splice(op.i, 1);
      if (!c) bad(`No clip #${op.i}.`);
      clips.splice(Math.max(0, Math.min(clips.length, op.to)), 0, c);
      return withClips(p, clips, env);
    }
    case "clip.place": {
      // Absolute starts of every clip as they are now; the moved clip goes to atMs, the others stay put.
      const segs = toSegments(p);
      const items = segs.map((s, j) => ({ c: clipsOf(p)[j], start: j === op.i ? Math.max(0, Math.round(op.atMs)) : s.startMs, len: s.outMs - s.inMs, moved: j === op.i }));
      at(items, op.i, "clip");
      // Order by start (the moved clip wins a tie, so dropping exactly on a clip's start puts it before that clip).
      items.sort((x, y) => x.start - y.start || (x.moved ? -1 : y.moved ? 1 : 0));
      // No overlaps: anything that would start inside the previous clip is pushed right to its end.
      let end = 0;
      for (const it of items) {
        if (it.start < end) it.start = end;
        end = it.start + it.len;
      }
      let t = 0;
      const clips = items.map((it) => {
        const gap = it.start - t;
        t = it.start + it.len;
        const { gapMs: _old, ...rest } = it.c;
        void _old;
        return gap > 0 ? { ...rest, gapMs: gap } : rest;
      });
      return withClips(p, clips, env);
    }
    case "clip.split": {
      const segs = toSegments(p);
      const i = segs.findIndex((s) => op.atMs > s.startMs && op.atMs < s.startMs + len(s));
      if (i < 0) return p;
      const s = segs[i];
      const src = Math.round(s.inMs + (op.atMs - s.startMs));
      if (src - s.inMs < MIN_CLIP || s.outMs - src < MIN_CLIP) return p;
      const clips = clipsOf(p);
      // The first half keeps the empty time before the clip; both halves keep its mute.
      const keep = { ...(s.mute ? { mute: s.mute } : {}) };
      clips.splice(i, 1, { footageId: s.footageId, inMs: s.inMs, outMs: src, ...keep, ...(s.gapMs ? { gapMs: s.gapMs } : {}) }, { footageId: s.footageId, inMs: src, outMs: s.outMs, ...keep });
      return withClips(p, clips, env);
    }
    case "clip.delete": {
      const clips = clipsOf(p);
      at(clips, op.i, "clip");
      if (clips.length < 2) bad("Can't delete the only clip.");
      clips.splice(op.i, 1);
      return withClips(p, clips, env);
    }
    case "clip.cut": {
      const from = Math.min(op.fromMs, op.toMs);
      const to = Math.max(op.fromMs, op.toMs);
      const clips: Clip[] = [];
      for (const s of toSegments(p)) {
        const end = s.startMs + len(s);
        if (to <= s.startMs || from >= end) {
          clips.push({ footageId: s.footageId, inMs: s.inMs, outMs: s.outMs });
          continue;
        }
        const a = { footageId: s.footageId, inMs: s.inMs, outMs: Math.round(s.inMs + (from - s.startMs)) };
        const b = { footageId: s.footageId, inMs: Math.round(s.inMs + (to - s.startMs)), outMs: s.outMs };
        if (from > s.startMs && len(a) >= 80) clips.push(a);
        if (to < end && len(b) >= 80) clips.push(b);
      }
      return withClips(p, clips, env);
    }
    case "clip.add": {
      const f = p.footage.find((x) => x.id === op.footageId) ?? bad(`Unknown footage "${op.footageId}".`);
      const clips = clipsOf(p);
      const c = { footageId: f.id, inMs: Math.max(0, Math.round(op.inMs ?? 0)), outMs: Math.round(Math.min(f.durationMs, op.outMs ?? f.durationMs)) };
      if (len(c) < MIN_CLIP) bad("That clip is too short.");
      clips.splice(Math.max(0, Math.min(clips.length, op.at ?? clips.length)), 0, c);
      return withClips(p, clips, env);
    }
    case "clip.mute": {
      const clips = clipsOf(p);
      const c = at(clips, op.i, "clip");
      clips[op.i] = op.mute ? { ...c, mute: true } : { footageId: c.footageId, inMs: c.inMs, outMs: c.outMs };
      return withClips(p, clips, { ...env, ripple: false });
    }
    case "captions.set":
      return { ...p, captions: { ...p.captions, ...op.patch } };
    case "clip.set": {
      const clips = clipsOf(p);
      const c = at(clips, op.i, "clip");
      const f = p.footage.find((x) => x.id === op.footageId) ?? bad(`Unknown footage "${op.footageId}".`);
      clips[op.i] = { footageId: f.id, inMs: Math.min(c.inMs, f.durationMs - MIN_CLIP), outMs: Math.min(c.outMs, f.durationMs) };
      return withClips(p, clips, env);
    }

    case "shot.set": {
      const q = freezeCamera(p, env);
      const m = q.director.manual!.map((s) => ({ ...s }));
      const s = at(m, op.i, "shot");
      m[op.i] = { ...s, kind: op.kind ?? s.kind, level: op.level ?? s.level };
      return { ...q, director: { ...q.director, manual: m } };
    }
    case "shot.edge": {
      const q = freezeCamera(p, env);
      const m = q.director.manual!.map((s) => ({ ...s }));
      const s = at(m, op.i, "shot");
      const next = m[op.i + 1];
      if (!next) return q; // the last shot ends with the footage
      s.endMs = Math.round(Math.min(next.endMs - MIN_SHOT, Math.max(s.startMs + MIN_SHOT, op.endMs)));
      next.startMs = s.endMs;
      return { ...q, director: { ...q.director, manual: m } };
    }
    case "shot.split": {
      const q = freezeCamera(p, env);
      const m = q.director.manual!.map((s) => ({ ...s }));
      const i = m.findIndex((s) => op.atMs > s.startMs && op.atMs < s.endMs);
      if (i < 0) return q;
      const s = m[i];
      const t = Math.round(op.atMs);
      if (t - s.startMs < MIN_SHOT || s.endMs - t < MIN_SHOT) return q;
      const level = op.level ?? (s.level === "tight" ? "wide" : "tight");
      m.splice(i, 1, { ...s, endMs: t }, { startMs: t, endMs: s.endMs, level, kind: op.kind ?? (level === "tight" ? "snap" : "none") });
      return { ...q, director: { ...q.director, manual: m } };
    }
    case "shot.delete": {
      const q = freezeCamera(p, env);
      const m = q.director.manual!.map((s) => ({ ...s }));
      at(m, op.i, "shot");
      if (m.length < 2) bad("Can't delete the only shot.");
      if (op.i > 0) m[op.i - 1].endMs = m[op.i].endMs;
      else m[1].startMs = m[0].startMs;
      m.splice(op.i, 1);
      return { ...q, director: { ...q.director, manual: m } };
    }

    case "overlay.set": {
      const list = (p.overlays[op.kind] as unknown as Record<string, unknown>[]).map((x) => ({ ...x }));
      const x = at(list, op.i, op.kind);
      for (const [k, v] of Object.entries(op.patch)) {
        if (v === null) delete x[k];
        else x[k] = v;
      }
      x.atMs = Math.max(0, Math.round(x.atMs as number));
      x.durationMs = Math.max(200, Math.round(x.durationMs as number));
      return { ...p, overlays: { ...p.overlays, [op.kind]: list } };
    }
    case "overlay.add": {
      // Any overlay item (a graphic, an in-scene effect, a B-roll cutaway…), validated by the schema on save.
      const item = { ...op.item, atMs: Math.max(0, Math.round(Number(op.item.atMs ?? 0))), durationMs: Math.max(200, Math.round(Number(op.item.durationMs ?? 1500))) };
      const list = [...(p.overlays[op.kind] as unknown[]), item].sort((a, b) => (a as { atMs: number }).atMs - (b as { atMs: number }).atMs);
      return { ...p, overlays: { ...p.overlays, [op.kind]: list } };
    }
    case "overlay.delete": {
      const list = p.overlays[op.kind] as unknown[];
      at(list, op.i, op.kind);
      return { ...p, overlays: { ...p.overlays, [op.kind]: list.filter((_, j) => j !== op.i) } };
    }
    case "element.add": {
      const el = { atMs: Math.max(0, Math.round(op.atMs)), durationMs: op.durationMs ?? 1800, asset: op.asset, size: op.size ?? 380, anim: (op.anim ?? "pop") as "pop", float: true, glow: true };
      return { ...p, overlays: { ...p.overlays, elements: [...p.overlays.elements, el] } };
    }
    case "endcard.set":
      return { ...p, overlays: { ...p.overlays, endCard: { ...p.overlays.endCard, ...op.patch } as Project["overlays"]["endCard"] } };

    case "sfx.set": {
      const q = freezeSounds(p, env);
      const sfx = q.sound.sfx.map((x) => ({ ...x }));
      const x = at(sfx, op.i, "sound");
      sfx[op.i] = { ...x, ...op.patch, atMs: Math.max(0, Math.round(op.patch.atMs ?? x.atMs)), volume: Math.max(0, Math.min(1, op.patch.volume ?? x.volume)) };
      return { ...q, sound: { ...q.sound, sfx } };
    }
    case "sfx.delete": {
      const q = freezeSounds(p, env);
      at(q.sound.sfx, op.i, "sound");
      return { ...q, sound: { ...q.sound, sfx: q.sound.sfx.filter((_, j) => j !== op.i) } };
    }
    case "sfx.add": {
      const q = freezeSounds(p, env);
      return { ...q, sound: { ...q.sound, sfx: [...q.sound.sfx, { atMs: Math.max(0, Math.round(op.atMs)), asset: op.asset, volume: op.volume ?? 0.3 }] } };
    }

    case "music.set": {
      // Giving an asset puts a track (music, or a voice-over recorded elsewhere) on an empty music lane.
      const base = p.music ?? (op.patch.asset ? { volume: 0.16, duck: true, startMs: 0, offsetMs: 0, align: "none" as const, beatSync: true } : undefined);
      if (!base) return p;
      const { endMs, ...rest } = op.patch;
      const music = { ...base, ...rest };
      if (rest.offsetMs !== undefined) {
        music.offsetMs = Math.max(0, Math.round(rest.offsetMs));
        music.align = "none"; // a hand-placed offset replaces the automatic alignment
      }
      if (endMs === null) delete music.endMs; // null = play to the end of the video again
      else if (endMs !== undefined) music.endMs = Math.max(0, Math.round(endMs));
      return { ...p, music };
    }

    case "track.auto":
      if (op.track === "clips") return { ...p, cut: { ...p.cut, manual: false } };
      if (op.track === "camera") return { ...p, director: { ...p.director, manual: undefined } };
      if (op.track === "sounds") return { ...p, sound: { ...p.sound, auto: true, sfx: [] } };
      return p.music ? { ...p, music: { ...p.music, align: "payoff" } } : p;
  }
};

export const applyOps = (p: Project, ops: Op[], env: OpEnv): Project => ops.reduce((q, op) => applyOp(q, op, env), p);

/** Short history label (the user reads it in the editor's undo history). */
export const opLabel = (op: Op): string => {
  const n = (i: number) => i + 1;
  switch (op.type) {
    case "clip.trim": return t("Trimmed/extended clip {n}", { n: n(op.i) });
    case "clip.move": return t("Moved clip {n} → {to}", { n: n(op.i), to: n(op.to) });
    case "clip.place": return t("Moved clip {n}", { n: n(op.i) });
    case "clip.split": return t("Split clip");
    case "clip.delete": return t("Deleted clip {n}", { n: n(op.i) });
    case "clip.cut": return t("Cut {s} s", { s: ((Math.abs(op.toMs - op.fromMs)) / 1000).toFixed(2) });
    case "clip.add": return t("Added clip ({id})", { id: op.footageId });
    case "clip.set": return t("Changed footage of clip {n}", { n: n(op.i) });
    case "clip.mute": return op.mute ? t("Muted clip {n}", { n: n(op.i) }) : t("Unmuted clip {n}", { n: n(op.i) });
    case "captions.set": return op.patch.enabled === false ? t("Captions off") : op.patch.enabled ? t("Captions on") : t("Changed captions");
    case "shot.set": return t("Changed shot {n}", { n: n(op.i) });
    case "shot.edge": return t("Moved edge of shot {n}", { n: n(op.i) });
    case "shot.split": return t("New camera shot");
    case "shot.delete": return t("Deleted shot {n}", { n: n(op.i) });
    case "overlay.add": return t("Added graphic");
    case "overlay.set": return t("Changed graphic");
    case "overlay.delete": return t("Deleted graphic");
    case "element.add": return t("Added element");
    case "endcard.set": return t("Changed ending");
    case "sfx.set": return t("Changed sound");
    case "sfx.delete": return t("Deleted sound");
    case "sfx.add": return t("Added sound");
    case "music.set": return t("Changed music");
    case "track.auto": return t("Back to automatic: {track}", { track: { clips: t("clips"), camera: t("camera"), sounds: t("sounds"), music: t("music") }[op.track] });
  }
};
