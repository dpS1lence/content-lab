import { Fragment } from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { captionStyle as brandCaptionStyle, color, font, motion, radius, type } from "../../brand/tokens";
import type { CaptionPage } from "../lab/timeline";
import { useLayout } from "./layout";

export const CAPTION_STYLES = ["pill", "pop", "box"] as const;
export type CaptionStyle = (typeof CAPTION_STYLES)[number];

/**
 * Word-by-word captions. Renders whichever page is active at the current frame (output timeline).
 *  - pill: white words, the spoken word on a solid brand-purple pill
 *  - pop:  white words, the spoken word turns brand purple with a white outline and grows
 *  - box:  the page sits on a white card in dark text; the spoken word is brand purple
 */
export const Captions: React.FC<{ pages: CaptionPage[]; style?: CaptionStyle }> = ({ pages, style = brandCaptionStyle }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { s, inset } = useLayout();
  const nowMs = (frame / fps) * 1000;
  const page = pages.find((p) => nowMs >= p.startMs && nowMs < p.endMs);
  if (!page) return null;

  const pageFrame = frame - Math.round((page.startMs / 1000) * fps);
  const enter = spring({ frame: pageFrame, fps, config: motion.springSnappy, durationInFrames: motion.enterFrames });
  const outline = `${7 * s}px`;
  const darkEdge = "0 3px 0 rgba(15,23,42,0.55), 0 0 24px rgba(15,23,42,0.45)";

  // Exactly one active word: the latest one that has started (held briefly through short gaps).
  const current = page.words.reduce((idx, w, i) => (w.startMs <= nowMs ? i : idx), -1);
  const words = page.words.map((w, i) => {
    const active = i === current && nowMs < w.endMs + 300;
    const pop = active ? spring({ frame: frame - Math.round((w.startMs / 1000) * fps), fps, config: motion.springSnappy, durationInFrames: motion.wordPopFrames }) : 0;
    const text = w.text.trim();
    let el: React.ReactNode;
    if (style === "pill") {
      el = (
        <span
          style={{
            display: "inline-block",
            padding: `0 ${14 * s}px ${4 * s}px`,
            margin: `0 ${-6 * s}px`,
            borderRadius: radius.md * s,
            background: active ? color.primary : "transparent",
            boxShadow: active ? `0 ${6 * s}px 0 ${color.primaryDark}` : "none",
            transform: active ? `scale(${interpolate(pop, [0, 1], [0.9, 1.04])})` : undefined,
            textShadow: active ? "none" : darkEdge,
          }}
        >
          {text}
        </span>
      );
    } else if (style === "pop") {
      el = (
        <span
          style={{
            display: "inline-block",
            color: active ? color.primary : color.white,
            WebkitTextStroke: active ? `${outline} ${color.white}` : `${outline} ${color.ink}`,
            paintOrder: "stroke fill",
            transform: active ? `scale(${interpolate(pop, [0, 1], [1, 1.14])})` : undefined,
            margin: active ? `0 ${8 * s}px` : undefined,
            textShadow: "0 4px 18px rgba(0,0,0,0.35)",
          }}
        >
          {text}
        </span>
      );
    } else {
      el = <span style={{ color: active ? color.primary : color.ink }}>{text}</span>;
    }
    // The space must sit outside the no-wrap span, or the line can never break.
    return (
      <Fragment key={i}>
        {i > 0 ? " " : null}
        <span style={{ whiteSpace: "nowrap" }}>{el}</span>
      </Fragment>
    );
  });

  return (
    <div
      style={{
        position: "absolute",
        bottom: inset.bottom,
        // Centered on the frame: the wider of the two side insets on both sides (TikTok's button rail is on the right).
        left: Math.max(inset.left, inset.right),
        right: Math.max(inset.left, inset.right),
        display: "flex",
        justifyContent: "center",
        opacity: enter,
        transform: `translateY(${interpolate(enter, [0, 1], [18 * s, 0])}px) scale(${interpolate(enter, [0, 1], [0.94, 1])})`,
      }}
    >
      <div
        style={{
          maxWidth: "100%",
          minWidth: 0,
          textAlign: "center",
          fontFamily: font.sans,
          fontWeight: style === "box" ? 800 : 900,
          fontSize: (style === "box" ? type.caption * 0.92 : type.caption) * s,
          lineHeight: style === "pill" ? 1.32 : 1.2,
          color: color.white,
          ...(style === "box"
            ? { background: color.white, borderRadius: radius.lg * s, padding: `${14 * s}px ${30 * s}px ${18 * s}px`, boxShadow: "0 18px 40px rgba(15,23,42,0.28)" }
            : {}),
        }}
      >
        {words}
      </div>
    </div>
  );
};
