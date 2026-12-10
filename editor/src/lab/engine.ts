/**
 * Everything the engine decides for a project, in one place (pure): payoff moment, music offset and beats,
 * the director's shots and the sound events. The renderer, the timeline editor and the CLI all read this,
 * so what you see on the timeline is exactly what renders.
 */
import type { Analysis } from "./analysis";
import { direct, type Shot } from "./director";
import type { Asset } from "./library";
import { musicOffsetMs, payoffMs, timelineBeats } from "./music";
import type { Project, Word } from "./schema";
import { soundEvents, visualHook } from "./sound";
import { totalDurationMs } from "./timeline";

export type EngineState = {
  track?: Asset;
  payoff?: number;
  musicOffset: number;
  beats: number[];
  shots: Shot[];
  sfx: ReturnType<typeof soundEvents>;
};

export const engineState = (project: Project, transcripts: Record<string, Word[]>, assets: Record<string, Asset>, analysis: Analysis, hookText?: string): EngineState => {
  const track = project.music?.asset ? assets[project.music.asset] : undefined;
  const payoff = payoffMs(project, transcripts, analysis);
  const musicOffset = musicOffsetMs(project, track, payoff);
  const beats = timelineBeats(project, track, musicOffset, totalDurationMs(project));
  const shots = direct(project, transcripts, { analysis, beats });
  const hasHook = Boolean(hookText ?? project.overlays.hook) || Boolean(visualHook(project.overlays));
  const sfx = soundEvents(project, shots, hasHook, transcripts, payoff);
  return { track, payoff, musicOffset, beats, shots, sfx };
};
