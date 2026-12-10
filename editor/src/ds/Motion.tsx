/**
 * Camera-motion vocabulary. All motion is applied to the footage layer, never to text,
 * so captions and overlays stay readable.
 *
 * Kinds (see brand/PLAYBOOK.md for when each is used):
 *  - "push"     slow push-in over the shot (keeps static talking heads alive)
 *  - "pull"     slow zoom-out / reveal
 *  - "punch"    instant tighter framing (a "frame change"; hides jump cuts)
 *  - "snap"     fast eased zoom-in on an emphasis word, then hold
 *  - "shake"    short camera shake for impact moments
 *  - "whip"     motion-blurred horizontal slide used as a transition into a shot
 *  - "soft"     light transition into a shot: a short blur that clears while a slight zoom settles (no slide, so no empty edge)
 */
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";

export type MotionKind = "none" | "push" | "pull" | "punch" | "snap" | "shake" | "whip" | "soft";

export type Framing = {
  kind: MotionKind;
  /** Base scale for the shot (1 = full frame; 1.12 = punched-in). */
  scale: number;
  /** Focus point 0..1; zooms grow around it (usually the face). */
  x: number;
  y: number;
  /** Vertical shift of the whole frame (fraction of its height, negative = up): headroom without moving the zoom center off the face. */
  lift?: number;
};

const ease = Easing.bezier(0.22, 1, 0.36, 1);

export const useMotionTransform = (f: Framing): React.CSSProperties => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps, width } = useVideoConfig();
  return motionStyle(f, frame, durationInFrames, fps, width);
};

/** Camera transform for a shot at its local `frame` (pure, so one video element can span many shots). */
export const motionStyle = (f: Framing, frame: number, durationInFrames: number, fps: number, width: number): React.CSSProperties => {
  const t = durationInFrames > 1 ? frame / (durationInFrames - 1) : 0;
  let scale = f.scale;
  let tx = 0;
  let ty = 0;
  let blur = 0;

  switch (f.kind) {
    case "push":
      scale *= interpolate(t, [0, 1], [1, 1.06]);
      break;
    case "pull":
      scale *= interpolate(t, [0, 1], [1.1, 1], { easing: ease });
      break;
    case "snap": {
      const k = interpolate(frame, [0, Math.round(fps * 0.25)], [0, 1], { extrapolateRight: "clamp", easing: ease });
      scale *= 1 + 0.18 * k;
      break;
    }
    case "shake": {
      const decay = interpolate(frame, [0, fps * 0.4], [1, 0], { extrapolateRight: "clamp" });
      tx = Math.sin(frame * 2.7) * 14 * decay;
      ty = Math.cos(frame * 3.1) * 10 * decay;
      scale *= 1.04;
      break;
    }
    case "whip": {
      const k = interpolate(frame, [0, Math.round(fps * 0.22)], [1, 0], { extrapolateRight: "clamp", easing: ease });
      tx = k * width * 0.6;
      blur = k * 40;
      break;
    }
    case "soft": {
      // Scale stays ahead of the blur radius so the blurred frame edge never shows the (black) background.
      const k = interpolate(frame, [0, Math.round(fps * 0.3)], [1, 0], { extrapolateRight: "clamp", easing: ease });
      scale *= 1 + 0.1 * k;
      blur = k * 14;
      break;
    }
    case "punch":
    case "none":
      break;
  }

  return {
    transform: `translateY(${(f.lift ?? 0) * 100}%) translate(${tx}px, ${ty}px) scale(${scale})`,
    transformOrigin: `${f.x * 100}% ${f.y * 100}%`,
    filter: blur ? `blur(${blur}px)` : undefined,
  };
};

export const MotionLayer: React.FC<{ framing: Framing; children: React.ReactNode }> = ({ framing, children }) => {
  const style = useMotionTransform(framing);
  return <AbsoluteFill style={{ overflow: "hidden" }}><AbsoluteFill style={style}>{children}</AbsoluteFill></AbsoluteFill>;
};

/** One-frame white flash, used on hard cuts that change topic. */
export const Flash: React.FC<{ peak?: number }> = ({ peak = 0.7 }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 4], [peak, 0], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ background: "white", opacity: o, pointerEvents: "none" }} />;
};
