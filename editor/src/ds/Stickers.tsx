/**
 * Social-style stickers over the footage.
 *
 *  QuestionSticker  the Instagram "questions" sticker look: a white rounded card with the account's round
 *                   avatar (the brand mark) sitting on its top edge and the question in bold dark type.
 *                   Used instead of the interviewer's voice: the question is read, the guest answers.
 *                   Pops in with a spring and a small tilt, holds, and shrinks out in 7 frames.
 */
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { color, font } from "../../brand/tokens";
import { LogoMark } from "./Logo";
import { unit } from "../../brand/tokens";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const QuestionSticker: React.FC<{
  question: string;
  /** Vertical center as a fraction of the frame (default: chest height, clear of faces and captions). */
  y?: number;
  /** Small line above the question, like Instagram's prompt. */
  label?: string;
}> = ({ question, y = 0.47, label }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames: D } = useVideoConfig();
  const s = unit(width, height);
  const inP = spring({ frame, fps, config: { damping: 13, stiffness: 230, mass: 0.7 } });
  const outP = interpolate(frame, [D - 7, D - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const scale = (0.55 + 0.45 * inP) * (1 - outP * 0.15);
  const rot = (1 - inP) * -6;
  const opacity = interpolate(frame, [0, 3], [0, 1], clamp) * (1 - outP);
  const avatar = 118 * s;
  const cardW = 740 * s;
  return (
    <div
      style={{
        position: "absolute",
        left: (width - cardW) / 2,
        top: y * height,
        width: cardW,
        transform: `translateY(-50%) translateY(${-outP * 30 * s}px) scale(${scale}) rotate(${rot}deg)`,
        transformOrigin: "50% 50%",
        opacity,
      }}
    >
      <div
        style={{
          position: "relative",
          background: color.white,
          borderRadius: 36 * s,
          padding: `${avatar * 0.62}px ${44 * s}px ${44 * s}px`,
          boxShadow: `0 ${18 * s}px ${50 * s}px rgba(15,23,42,0.35)`,
          textAlign: "center",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: -avatar / 2,
            width: avatar,
            height: avatar,
            marginLeft: -avatar / 2,
            borderRadius: "50%",
            background: color.surfaceTint,
            border: `${7 * s}px solid ${color.white}`,
            boxShadow: `0 ${6 * s}px ${18 * s}px rgba(15,23,42,0.25)`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <LogoMark size={avatar * 0.62} />
        </div>
        {label ? (
          <div style={{ fontFamily: font.sans, fontWeight: 600, fontSize: 30 * s, color: color.inkMuted, marginBottom: 10 * s }}>{label}</div>
        ) : null}
        <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 52 * s, lineHeight: 1.16, color: color.ink, letterSpacing: -0.5 * s }}>{question}</div>
      </div>
    </div>
  );
};

/**
 * PlainText: Instagram's "Classic" text style. White, no box, no effects beyond the faint shadow Instagram adds,
 * centered near the top below the app's own UI. Fades in over 4 frames and stays (for POV-style lines).
 */
export const PlainText: React.FC<{ text: string; y?: number; size?: number }> = ({ text, y = 0.19, size = 54 }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames: D } = useVideoConfig();
  const s = unit(width, height);
  const opacity = interpolate(frame, [0, 4], [0, 1], clamp) * interpolate(frame, [D - 5, D - 1], [1, 0], clamp);
  return (
    <div
      style={{
        position: "absolute",
        left: width * 0.12,
        right: width * 0.12,
        top: y * height,
        transform: "translateY(-50%)",
        textAlign: "center",
        fontFamily: font.sans,
        fontWeight: 600,
        fontSize: size * s,
        lineHeight: 1.2,
        color: color.white,
        textShadow: `0 ${1 * s}px ${6 * s}px rgba(0,0,0,0.35)`,
        opacity,
      }}
    >
      {text}
    </div>
  );
};
