import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { motion, safeZone, type, zones } from "../../brand/tokens";
import { unit } from "../../brand/tokens";

/** Scale factor + safe insets for the current frame size (tokens are authored at 1080 wide). */
export const useLayout = () => {
  const { width, height } = useVideoConfig();
  const s = unit(width, height);
  const vertical = height / width > 1.6;
  const inset = vertical
    ? { top: safeZone.top * s, bottom: safeZone.bottom * s, left: safeZone.left * s, right: safeZone.right * s }
    : { top: 70 * s, bottom: 90 * s, left: 60 * s, right: 60 * s };
  // Top of the caption band: two lines of the largest caption style (pill, line-height 1.32) + padding.
  const captionTop = height - inset.bottom - (zones.captionLines * type.caption * 1.32 + zones.captionPad) * s;
  /** Bottom edge (CSS `bottom`) for elements that must sit above the captions with a clear gap. */
  const aboveCaptions = height - captionTop + zones.zoneGap * s;
  return { s, width, height, vertical, inset, captionTop, aboveCaptions };
};

/**
 * Enter/exit progress for an element living inside a <Sequence>.
 * Returns 0→1 on enter, 1 while held, 1→0 over the last `exitFrames`.
 */
export const useInOut = (opts?: { delay?: number; exitFrames?: number; config?: object }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const delay = opts?.delay ?? 0;
  const exitFrames = opts?.exitFrames ?? motion.exitFrames;
  const enter = spring({ frame: frame - delay, fps, config: opts?.config ?? motion.springSnappy });
  const exit = interpolate(frame, [durationInFrames - exitFrames, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return Math.min(enter, exit);
};
