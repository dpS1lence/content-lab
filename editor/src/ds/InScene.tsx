/**
 * In-scene effects: graphics composited INTO the footage, between the background and the people, so they
 * rise from behind the speakers and move with the camera. The layer order (inside the segment's camera
 * transform, src/templates/Short.tsx) is: footage → in-scene graphic → people matte (the same frames with
 * only the people kept, from scripts/face/people.swift). Driven by `overlays.inScene` (src/lab/schema.ts).
 *
 *  FlagInScene  a waving cloth flag that springs up from behind the people, holds while waving and sinks
 *               back. Flags are drawn here (no image assets): de, gb, bg.
 *  TextInScene  huge extruded 3D type behind the people ("text behind subject"): brand, red or chrome
 *               finish, rises or slams in, optional small label under it and an optional strike-through.
 *  LightSweep   a band of light travelling across the background behind the people (a gleam on a sign).
 */
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { color, font } from "../../brand/tokens";
import { unit } from "../../brand/tokens";

const FINISH = {
  brand: { face: `linear-gradient(180deg, #ffffff 0%, ${color.lilac} 30%, ${color.primaryLight} 55%, ${color.primary} 75%, ${color.indigo} 100%)`, side: color.deep, glow: color.primaryLight },
  red: { face: `linear-gradient(180deg, #ffffff 0%, #ffb4b4 28%, #ff5a5a 55%, ${color.danger} 75%, #7f1d1d 100%)`, side: "#4c0a0a", glow: "#ff4d4d" },
  chrome: { face: "linear-gradient(180deg, #ffffff 0%, #e8e8f0 35%, #9aa0b8 52%, #f4f4fa 62%, #6b7080 100%)", side: "#2a2d3a", glow: "#ffffff" },
} as const;

export const TextInScene: React.FC<{
  text: string;
  x: number;
  y: number;
  /** Font size in px at 1080 wide. */
  size?: number;
  finish?: keyof typeof FINISH;
  /** rise: up from behind with a 3D tilt · slam: drops in big and lands with a shake. */
  anim?: "rise" | "slam";
  /** Small label under the text. */
  sub?: string;
  /** 0..1 of the scene where a strike-through sweeps across. */
  strikeAt?: number;
}> = ({ text, x, y, size = 420, finish = "brand", anim = "rise", sub, strikeAt }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames: D } = useVideoConfig();
  const s = unit(width, height);
  const fs = size * s;
  const F = FINISH[finish];
  const inP = spring({ frame, fps, config: anim === "slam" ? { damping: 12, stiffness: 320, mass: 0.6 } : { damping: 15, stiffness: 210, mass: 0.7 } });
  // Clean exit: 6 frames of shrink + fade, finished exactly on the last frame (no blur smear).
  const outP = interpolate(frame, [D - 6, D - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const shake = anim === "slam" ? Math.sin(frame * 2.3) * 10 * s * Math.max(0, 1 - frame / 10) * (frame > 3 ? 1 : 0) : 0;
  const ty = anim === "rise" ? (1 - inP) * fs * 0.45 : 0;
  const sc = (anim === "slam" ? 1.7 - 0.7 * inP : 0.82 + 0.18 * inP) * (1 + 0.04 * (frame / D)) * (1 - outP * 0.12);
  const rx = anim === "rise" ? (1 - inP) * 40 : 0;
  const blur = interpolate(frame, [0, 4], [8, 0], clamp);
  // Invisible on frame 0, solid by frame 3: no half-transparent smear while it enters.
  const opacity = interpolate(frame, [0, 3], [0, 1], clamp) * (1 - outP);
  const drift = -(frame / D) * 24 * s;
  const st = strikeAt !== undefined ? interpolate(frame, [Math.round(D * strikeAt), Math.round(D * strikeAt) + 7], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }) : 0;
  const glyph: React.CSSProperties = { fontFamily: font.display, fontWeight: 900, fontSize: fs, lineHeight: 0.9, letterSpacing: -fs * 0.02, textTransform: "uppercase", whiteSpace: "nowrap" };
  return (
    <div
      style={{
        position: "absolute",
        left: x * width,
        top: y * height + drift,
        transform: `translate(-50%, -50%) translate(${shake}px, ${ty}px) perspective(${1400 * s}px) rotateX(${rx}deg) scale(${sc})`,
        opacity,
        filter: `blur(${blur}px) drop-shadow(0 0 ${40 * s}px ${F.glow}88) drop-shadow(0 ${20 * s}px ${30 * s}px rgba(0,0,0,0.45))`,
        textAlign: "center",
      }}
    >
      <div style={{ position: "relative", display: "inline-block" }}>
        {/* Extrusion: darker copies stepping down behind the face */}
        {Array.from({ length: 7 }, (_, k) => (
          <div key={k} style={{ ...glyph, position: "absolute", left: 0, top: (7 - k) * fs * 0.009, color: F.side, opacity: 0.9 }}>
            {text}
          </div>
        ))}
        <div style={{ ...glyph, position: "relative", background: F.face, WebkitBackgroundClip: "text", backgroundClip: "text", color: "transparent" }}>{text}</div>
        {st > 0 ? (
          <div style={{ position: "absolute", left: "-4%", top: "46%", height: fs * 0.09, width: `${st * 108}%`, background: color.danger, borderRadius: fs * 0.05, boxShadow: `0 0 ${30 * s}px ${color.danger}`, transform: "rotate(-6deg)" }} />
        ) : null}
      </div>
      {sub ? (
        <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: Math.max(34 * s, fs * 0.12), letterSpacing: fs * 0.03, color: color.white, textTransform: "uppercase", marginTop: fs * 0.04, textShadow: "0 4px 20px rgba(0,0,0,0.5)", opacity: interpolate(frame, [6, 14], [0, 1], clamp) }}>
          {sub}
        </div>
      ) : null}
    </div>
  );
};

export const LightSweep: React.FC<{ y?: number; band?: number }> = ({ y = 0.3, band = 0.22 }) => {
  const frame = useCurrentFrame();
  const { width, height, durationInFrames: D } = useVideoConfig();
  const p = interpolate(frame, [0, D - 1], [-0.35, 1.35], { easing: Easing.inOut(Easing.cubic) });
  return (
    <div
      style={{
        position: "absolute",
        left: p * width - width * 0.18,
        top: (y - band / 2) * height,
        width: width * 0.36,
        height: band * height,
        transform: "skewX(-22deg)",
        background: "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.0) 20%, rgba(255,255,255,0.75) 50%, rgba(255,255,255,0.0) 80%, transparent 100%)",
        mixBlendMode: "screen",
        filter: "blur(10px)",
      }}
    />
  );
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const FLAGS: Record<string, { ratio: number; svg: string }> = {
  de: {
    ratio: 3 / 5,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 3" preserveAspectRatio="none"><rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#DD0000"/><rect y="2" width="5" height="1" fill="#FFCE00"/></svg>`,
  },
  bg: {
    ratio: 3 / 5,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 5 3" preserveAspectRatio="none"><rect width="5" height="1" fill="#fff"/><rect y="1" width="5" height="1" fill="#00966E"/><rect y="2" width="5" height="1" fill="#D62612"/></svg>`,
  },
  gb: {
    ratio: 1 / 2,
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 30" preserveAspectRatio="none"><clipPath id="s"><path d="M0,0 v30 h60 v-30 z"/></clipPath><clipPath id="t"><path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z"/></clipPath><g clip-path="url(#s)"><path d="M0,0 v30 h60 v-30 z" fill="#012169"/><path d="M0,0 L60,30 M60,0 L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0 L60,30 M60,0 L0,30" clip-path="url(#t)" stroke="#C8102E" stroke-width="4"/><path d="M30,0 v30 M0,15 h60" stroke="#fff" stroke-width="10"/><path d="M30,0 v30 M0,15 h60" stroke="#C8102E" stroke-width="6"/></g></svg>`,
  },
};

const uri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;

/** A cloth flag: vertical strips displaced by a travelling sine, shaded by its slope. */
const WavingFlag: React.FC<{ flag: string; width: number; frame: number }> = ({ flag, width, frame }) => {
  const f = FLAGS[flag] ?? FLAGS.de;
  const h = width * f.ratio;
  const N = 32;
  const strip = width / N;
  const src = uri(f.svg);
  return (
    <div style={{ position: "relative", width, height: h }}>
      {Array.from({ length: N }, (_, i) => {
        const u = i / (N - 1);
        const phase = u * Math.PI * 2.2 - frame * 0.32;
        const amp = width * 0.035 * (0.25 + u);
        const dy = Math.sin(phase) * amp;
        const shade = 1 + Math.cos(phase) * 0.22 * (0.4 + u);
        return (
          <div key={i} style={{ position: "absolute", left: i * strip, top: dy, width: strip + 1, height: h, overflow: "hidden", filter: `brightness(${shade.toFixed(3)})` }}>
            <img src={src} style={{ position: "absolute", left: -i * strip, top: 0, width, height: h }} />
          </div>
        );
      })}
    </div>
  );
};

export const FlagInScene: React.FC<{
  flag: string;
  /** Final center, as a fraction of the frame. */
  x: number;
  y: number;
  /** Flag width in px at 1080 wide. */
  size?: number;
  /** Where it rises from (fraction of frame height); default well below, behind the bodies. */
  fromY?: number;
  /** Slight tilt in degrees while held. */
  tilt?: number;
}> = ({ flag, x, y, size = 300, fromY, tilt = -6 }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames: D } = useVideoConfig();
  const s = unit(width, height);
  const w = size * s;
  const up = spring({ frame, fps, config: { damping: 11, stiffness: 150, mass: 0.8 } });
  const down = interpolate(frame, [D - 7, D - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  const start = fromY ?? y + 0.3;
  const cy = (start + (y - start) * up + (start - y) * down) * height;
  const bob = Math.sin(frame / 9) * 6 * s;
  const rot = tilt * up + (1 - up) * -18 + Math.sin(frame / 14) * 2;
  const sc = 0.7 + 0.3 * Math.min(1, up);
  const opacity = interpolate(frame, [0, 3], [0, 1], clamp) * (1 - down);
  return (
    <div
      style={{
        position: "absolute",
        left: x * width - w / 2,
        top: cy - (w * (FLAGS[flag]?.ratio ?? 0.6)) / 2 + bob,
        transform: `rotate(${rot}deg) scale(${sc})`,
        opacity,
        filter: `drop-shadow(0 ${18 * s}px ${26 * s}px rgba(0,0,0,0.45)) drop-shadow(0 0 ${30 * s}px ${color.primaryLight}66)`,
      }}
    >
      <WavingFlag flag={flag} width={w} frame={frame} />
    </div>
  );
};
