/** Face-aware framing (pure): shared by the renderer and the retention check. */
import { element as elementTokens } from "../../brand/tokens";
import { cleanScale, coverFocus, coverMap } from "./analysis";
import type { Shot } from "./director";
import { autoPlace, elementBoxPx, overlayBoxes, type Box } from "./place";
import type { Footage, Project } from "./schema";
import { unit } from "../../brand/tokens";

/**
 * Face-aware framing for a shot: keep the tracked face in the cover crop (object-position), zoom around it,
 * and size "tight" so the face fills ~30 % of the frame height (4K sources may go tighter without blur).
 */
export const shotFraming = (shot: Shot, footage: Footage | undefined, project: Project, W: number, H: number) => {
  const base = { framing: shot.framing, objectPosition: undefined as string | undefined };
  // A clip marked `still` keeps the picture exactly as filmed: no zoom, no punch-ins, no camera moves, no eye-line lift.
  if (footage?.still) return { framing: { ...shot.framing, kind: "none" as const, scale: 1, lift: 0 }, objectPosition: undefined };
  if (!shot.face || !footage?.width || !footage.height || !project.director.track) return base;
  const fc = coverFocus(shot.face, footage.width, footage.height, W, H, footage.faceX);
  const P = project.director.punchScale;
  const tight = Math.min(Math.max(P, cleanScale(footage.width, footage.height, W, H)), Math.max(P, elementTokens.tightFace / Math.max(0.05, fc.faceH)));
  const scale = shot.level === "tight" ? tight : shot.level === "medium" ? 1 + (tight - 1) * 0.5 : 1;
  const objectPosition = `${fc.px * 100}% ${fc.py * 100}%`;
  // Headroom: put the eye line at director.eyeLine (frame fraction) instead of wherever it sits in the source.
  // The frame is lifted by (T − y) and zoomed around the face; the bottom edge stays covered when
  // s ≥ (1 − T) / (1 − y), so zoom at least that much.
  const T = footage.eyeLine ?? project.director.eyeLine;
  if (T !== undefined && fc.y > T) {
    const s = Math.max(scale, (1 - T) / Math.max(0.05, 1 - fc.y));
    // Shift the frame up and keep zooming around the face, so every camera move (push, snap) keeps the eyes on the line.
    return { framing: { ...shot.framing, scale: s, x: fc.x, y: fc.y, lift: T - fc.y }, objectPosition };
  }
  return { framing: { ...shot.framing, scale, x: fc.x, y: fc.y }, objectPosition };
};

/** The face box in frame fractions during `shot` (after its framing zoom), for placing elements clear of it. */
export const faceFrameBox = (shot: Shot | undefined, footage: Footage | undefined, project: Project, W: number, H: number): Box | undefined => {
  if (!shot?.face || !footage?.width || !footage.height) return undefined;
  const fc = coverFocus(shot.face, footage.width, footage.height, W, H, footage.faceX);
  const base = shotFraming(shot, footage, project, W, H).framing;
  // Camera moves grow the face during the shot: snap +18 %, push +6 % (src/ds/Motion.tsx).
  const grow = base.kind === "snap" ? 1.18 : base.kind === "push" ? 1.06 : base.kind === "pull" ? 1.1 : 1;
  const framing = { ...base, scale: base.scale * grow };
  const map = (sx: number, sy: number) => {
    const p = coverMap(sx, sy, footage.width!, footage.height!, W, H, fc.px, fc.py);
    return { x: framing.x + (p.x - framing.x) * framing.scale, y: framing.y + (p.y - framing.y) * framing.scale + (framing.lift ?? 0) };
  };
  const a = map(shot.face.x, shot.face.y);
  const b = map(shot.face.x + shot.face.w, shot.face.y + shot.face.h);
  return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
};

/** Union of the face boxes over every shot that overlaps [fromMs, toMs): what an overlay must clear for its whole time on screen. */
export const faceBoxDuring = (shots: Shot[], project: Project, W: number, H: number, fromMs: number, toMs: number): Box | undefined => {
  let box: Box | undefined;
  for (const sh of shots.filter((x) => x.startMs < toMs && x.endMs > fromMs)) {
    const b = faceFrameBox(sh, project.footage.find((f) => f.id === sh.footageId), project, W, H);
    if (!b) continue;
    if (!box) box = b;
    else {
      const x = Math.min(box.x, b.x);
      const y = Math.min(box.y, b.y);
      box = { x, y, w: Math.max(box.x + box.w, b.x + b.w) - x, h: Math.max(box.y + box.h, b.y + b.h) - y };
    }
  }
  return box;
};

/**
 * Where every element sits (frame fractions + scale): its own x/y when set, otherwise auto-placed clear of
 * the face and of other overlays. The renderer and the editor's on-video handles both use this.
 */
export const placeElements = (project: Project, shots: Shot[], W: number, H: number, hookOn: boolean): { x: number; y: number; scale: number }[] => {
  const o = project.overlays;
  return o.elements.map((e, i) => {
    if (e.x !== undefined && e.y !== undefined) return { x: e.x, y: e.y, scale: 1 };
    const others = [
      ...overlayBoxes(o, e.atMs, e.atMs + e.durationMs, W, H, hookOn),
      // earlier elements still on screen
      ...o.elements
        .slice(0, i)
        .filter((x) => x.atMs + x.durationMs > e.atMs && x.x !== undefined && x.y !== undefined)
        .map((x) => { const w = (x.size * unit(W, H)) / W, h = (x.size * unit(W, H)) / H; return { x: x.x! - w / 2, y: x.y! - h / 2, w, h }; }),
    ];
    return autoPlace(elementBoxPx(e.size, e.card), W, H, faceBoxDuring(shots, project, W, H, e.atMs, e.atMs + e.durationMs), others);
  });
};
