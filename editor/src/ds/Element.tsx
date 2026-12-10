/**
 * Premium element: a generated 3D/glass object (or logo, product shot, animated overlay) that pops in
 * over the footage with a confident spring, floats with a slight 3D tilt while held, and leaves with a
 * scale-down blur. Optional glass card with a label. Lives inside a <Sequence> for its duration.
 * With `follow`, the image becomes a TikTok-style profile picture whose follow badge gets tapped (+ → ✓).
 * All styling comes from brand/tokens.ts (`element`).
 */
import { Img, OffthreadVideo, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { color, element as T, font } from "../../brand/tokens";
import type { Asset } from "../lab/library";
import { useLayout } from "./layout";
import { LottieAsset } from "./Overlays";

/** emerge: rises from behind a line at its own bottom edge (place that edge on a head or shoulder: it peeks out from behind the person). */
export type ElementAnim = "pop" | "rise" | "slide" | "drop" | "spin" | "emerge";

export const Element: React.FC<{
  asset?: Asset;
  /** Center as frame fractions. */
  x: number;
  y: number;
  size: number;
  anim?: ElementAnim;
  float?: boolean;
  glow?: boolean;
  card?: { label: string; sub?: string };
  follow?: { tapMs: number };
}> = ({ asset, x, y, size, anim = "pop", float = true, glow = true, card, follow }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { s, width, height } = useLayout();
  if (!asset) return null;

  const enter = spring({ frame, fps, config: anim === "rise" || anim === "slide" ? T.springRise : T.springPop });
  const emerge = anim === "emerge";
  const exit = interpolate(frame, [durationInFrames - T.exitFrames, durationInFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const sz = size * s;

  // Entrance
  let tx = 0;
  let ty = 0;
  let rot = 0;
  let scale = enter;
  if (anim === "rise") {
    ty = interpolate(enter, [0, 1], [220 * s, 0]);
    scale = interpolate(enter, [0, 1], [0.7, 1]);
  } else if (anim === "slide") {
    tx = interpolate(enter, [0, 1], [(x > 0.5 ? 1 : -1) * 0.6 * width, 0]);
    scale = 1;
  } else if (anim === "drop") {
    ty = interpolate(enter, [0, 1], [-0.5 * height, 0]);
    scale = interpolate(enter, [0, 1], [1.15, 1]);
  } else if (emerge) {
    // Starts fully below the line (hidden behind the person) and comes up with a little overshoot and tilt.
    ty = interpolate(enter, [0, 1], [sz * 1.05, 0]);
    rot = interpolate(enter, [0, 1], [14, 0]);
    scale = 1;
  } else if (anim === "spin") {
    rot = interpolate(enter, [0, 1], [-200, 0]);
  } else {
    rot = interpolate(enter, [0, 1], [-14, 0]);
  }

  // Held: float + gentle 3D tilt (starts once it has landed).
  const held = float ? Math.min(1, Math.max(0, (frame - 10) / 12)) : 0;
  const phase = (frame / T.floatPeriod) * Math.PI * 2;
  ty += Math.sin(phase) * T.floatPx * s * held;
  const tiltX = Math.sin(phase * 0.8) * T.tiltDeg * 0.6 * held;
  const tiltY = Math.cos(phase * 0.6) * T.tiltDeg * held;

  // Exit
  scale *= interpolate(exit, [0, 1], [0.6, 1]);
  const blur = (1 - exit) * T.exitBlurPx;

  const media = follow ? (
    <FollowAvatar file={asset.file} size={sz} tapFrame={Math.round((follow.tapMs / 1000) * fps)} />
  ) : asset.type === "lottie" ? (
      <LottieAsset file={asset.file} />
    ) : asset.type === "overlay" || asset.type === "video" ? (
      <OffthreadVideo src={staticFile(`footage/${asset.file}`)} transparent={asset.type === "overlay"} muted style={{ width: "100%", height: "100%", objectFit: "contain" }} />
    ) : (
      <Img src={staticFile(`footage/${asset.file}`)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
    );

  const object = (
    <div style={{ position: "relative", width: sz, height: sz, flex: "none" }}>
      {glow ? (
        <div style={{ position: "absolute", inset: -sz * (T.glowScale - 1) / 2, background: T.glow, opacity: enter * exit, filter: `blur(${18 * s}px)` }} />
      ) : null}
      <div style={{ position: "absolute", inset: 0, filter: T.shadow }}>{media}</div>
    </div>
  );

  const body = card ? (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: T.card.gap * s,
        padding: T.card.pad * s,
        paddingRight: T.card.pad * 1.6 * s,
        borderRadius: (sz * 0.25 + T.card.pad * s),
        background: T.card.bg,
        border: T.card.border,
        backdropFilter: `blur(${T.card.blur}px)`,
        boxShadow: T.card.shadow,
      }}
    >
      {object}
      <div style={{ maxWidth: 520 * s }}>
        <div style={{ fontFamily: font.display, fontWeight: 800, fontSize: T.card.labelSize * s, lineHeight: 1.05, color: color.white, textShadow: T.card.textShadow }}>{card.label}</div>
        {card.sub ? <div style={{ fontFamily: font.sans, fontWeight: 600, fontSize: T.card.subSize * s, color: color.lilac, marginTop: 6 * s }}>{card.sub}</div> : null}
      </div>
    </div>
  ) : (
    object
  );

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        perspective: T.perspective * s,
        pointerEvents: "none",
        // emerge: nothing shows below the element's resting bottom edge (the person's outline)
        clipPath: emerge ? `inset(0 0 ${Math.max(0, height - (y * height + sz / 2))}px 0)` : undefined,
      }}
    >
      <div
        style={{
          position: "absolute",
          left: x * width,
          top: y * height,
          width: "max-content", // never shrink-wrap against the frame edge (labels stay on one line)
          transform: `translate(-50%, -50%) translate(${tx}px, ${ty}px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) rotate(${rot}deg) scale(${Math.max(0, scale)})`,
          opacity: Math.min(1, enter * 1.6) * exit,
          filter: blur ? `blur(${blur}px)` : undefined,
          transformStyle: "preserve-3d",
        }}
      >
        {body}
      </div>
    </div>
  );
};

/**
 * TikTok follow, the way the app shows it: a round profile picture with a white ring and the red badge with a
 * "+" on its bottom edge. A touch dot lands on the badge, presses it, the badge turns white with a red check,
 * then shrinks away. Timings and colors: `element.follow` in brand/tokens.ts.
 */
const FollowAvatar: React.FC<{ file: string; size: number; tapFrame: number }> = ({ file, size, tapFrame }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const F = T.follow;
  const ring = size * F.ring;
  const b = size * F.badgeSize;
  const t = frame - tapFrame; // frames since the tap

  // Touch dot: lands just before the tap, presses with the badge, then fades with the ripple.
  const dotIn = interpolate(frame, [tapFrame - F.touchLead, tapFrame], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const dotOut = interpolate(t, [F.press, F.press + 6], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const press = t < 0 ? 1 : interpolate(t, [0, F.press, F.press + 4], [1, 0.82, 1], { extrapolateRight: "clamp" });
  // + → ✓ (badge turns white, the plus turns away, the check draws in red).
  const m = interpolate(t, [F.press - 1, F.press - 1 + F.morph], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const draw = interpolate(t, [F.press, F.press + F.morph + 2], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const leave = spring({ frame: t - F.leaveAfter, fps, config: { damping: 14, stiffness: 160 }, durationInFrames: F.leave * 2 });
  const ripple = interpolate(t, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

  const mix = (a: string, c: string, k: number) => {
    const h = (s: string, i: number) => parseInt(s.slice(1 + i * 2, 3 + i * 2), 16);
    return `rgb(${[0, 1, 2].map((i) => Math.round(h(a, i) + (h(c, i) - h(a, i)) * k)).join(",")})`;
  };
  const bar = { position: "absolute" as const, left: "50%", top: "50%", background: color.white, borderRadius: b };

  return (
    <div style={{ position: "relative", width: size, height: size + b / 2 }}>
      <div style={{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: "50%", background: color.white, padding: ring, boxSizing: "border-box" }}>
        <Img src={staticFile(`footage/${file}`)} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover", background: color.white }} />
      </div>
      <div
        style={{
          position: "absolute",
          left: (size - b) / 2,
          top: size - b / 2,
          width: b,
          height: b,
          transform: `scale(${press * (1 - leave)})`,
        }}
      >
        {/* ripple from the tap */}
        {t >= 0 ? (
          <div style={{ position: "absolute", inset: 0, borderRadius: "50%", border: `${b * 0.08}px solid ${color.white}`, transform: `scale(${1 + ripple * 1.4})`, opacity: (1 - ripple) * 0.9 }} />
        ) : null}
        <div style={{ position: "absolute", inset: 0, borderRadius: "50%", background: mix(F.badge, color.white, m), border: `${ring * 0.8}px solid ${color.white}`, boxSizing: "border-box" }}>
          <div style={{ position: "absolute", inset: 0, transform: `rotate(${m * 90}deg) scale(${1 - m})`, opacity: 1 - m }}>
            <div style={{ ...bar, width: b * 0.46, height: b * 0.1, transform: "translate(-50%, -50%)" }} />
            <div style={{ ...bar, width: b * 0.1, height: b * 0.46, transform: "translate(-50%, -50%)" }} />
          </div>
          <svg viewBox="0 0 24 24" style={{ position: "absolute", left: "14%", top: "14%", width: "72%", height: "72%" }}>
            <path d="M4 12.5l5.2 5.2L20.5 6.5" fill="none" stroke={F.badge} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={1 - draw} />
          </svg>
        </div>
        {/* touch dot */}
        <div style={{ position: "absolute", inset: -b * 0.15, borderRadius: "50%", background: "rgba(255,255,255,0.28)", border: `${b * 0.04}px solid rgba(255,255,255,0.85)`, opacity: dotIn * dotOut, transform: `scale(${interpolate(dotIn, [0, 1], [1.6, 1]) * (t >= 0 ? press : 1)})` }} />
      </div>
    </div>
  );
};
