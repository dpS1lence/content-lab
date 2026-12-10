/** Transcript-driven editing: auto-cut silences and filler words into a clip list. */
import type { Clip, Footage, Word } from "./schema";

/**
 * Filler words, matched on the normalized word. One combined list for every language: the footage's
 * spoken language doesn't have to match the workspace language, and the two sets don't collide.
 * English keeps to pure hesitation sounds: "like", "so", "you know" are real words too often to cut
 * automatically (strike them by hand in the transcript).
 */
export const FILLERS = new Set([
  // Bulgarian
  "ъъ", "ъъъ", "ъм", "ам", "ааа", "ммм", "мм", "ъ", "ми", "абе", "ами", "значи", "нали", "демек",
  // English
  "um", "umm", "uh", "uhh", "uhm", "erm", "er", "hmm", "mm", "ah",
]);

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

export type AutoCutOptions = {
  /** Gaps longer than this are removed (ms). */
  maxGapMs?: number;
  /** Breathing room kept around speech (ms). */
  padMs?: number;
  removeFillers?: boolean;
  /** Indices of words to drop (e.g. struck through in the dashboard). */
  dropWords?: number[];
};

export const autoCut = (footage: Footage, words: Word[], opts: AutoCutOptions = {}): Clip[] => {
  const { maxGapMs = 350, padMs = 110, removeFillers = true, dropWords = [] } = opts;
  const drop = new Set(dropWords);
  const kept = words.filter((w, i) => !drop.has(i) && !(removeFillers && FILLERS.has(norm(w.text))));
  if (!kept.length) return [{ footageId: footage.id, inMs: 0, outMs: footage.durationMs }];

  const clips: Clip[] = [];
  let start = Math.max(0, kept[0].startMs - padMs);
  let end = kept[0].endMs + padMs;
  for (let i = 1; i < kept.length; i++) {
    const w = kept[i];
    const prevIdx = words.indexOf(kept[i - 1]);
    const thisIdx = words.indexOf(w);
    const skipped = thisIdx - prevIdx > 1; // something was dropped in between
    if (skipped || w.startMs - kept[i - 1].endMs > maxGapMs) {
      clips.push({ footageId: footage.id, inMs: start, outMs: Math.min(end, w.startMs - 10) });
      start = Math.max(w.startMs - padMs, kept[i - 1].endMs);
    }
    end = w.endMs + padMs;
  }
  clips.push({ footageId: footage.id, inMs: start, outMs: Math.min(end, footage.durationMs) });
  return clips.filter((c) => c.outMs - c.inMs > 120);
};

/** Derive the clip list from the project's edit decisions (footage order = timeline order). */
export const computeClips = (
  project: { footage: Footage[]; cut: { auto: boolean; maxGapMs: number; removeFillers: boolean; drop: Record<string, number[]> } },
  transcripts: Record<string, Word[]>,
): Clip[] =>
  project.footage
    .filter((f) => f.kind !== "audio")
    .flatMap((f) => {
      const words = transcripts[f.id];
      const drop = project.cut.drop[f.id] ?? [];
      if (!words?.length || f.kind === "screen" || (!project.cut.auto && !drop.length)) {
        return [{ footageId: f.id, inMs: 0, outMs: f.durationMs }];
      }
      return autoCut(f, words, {
        maxGapMs: project.cut.auto ? project.cut.maxGapMs : 60_000,
        padMs: project.cut.auto ? 110 : 0,
        removeFillers: project.cut.auto && project.cut.removeFillers,
        dropWords: drop,
      });
    });
