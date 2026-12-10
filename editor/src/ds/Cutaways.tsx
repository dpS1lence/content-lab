/**
 * Graphic cutaways: full-frame motion graphics that cut away from the camera while the speaker keeps
 * talking (like B-roll, but designed). Driven by `overlays.graphics` (src/lab/schema.ts). Every scene runs on
 * its own clock (frames from its start, scaled to its length), stays above the caption band and fades
 * in/out on its own, so it can sit anywhere on the timeline.
 *
 *  RouteMapScene  "…we started working outside our own country": Europe tilted in 3D, the home
 *                 country lit and extruded, glowing flight arcs drawn from it to the west while the camera
 *                 travels with them. Real borders (src/ds/data/europe.json, projected once from Natural Earth
 *                 50m via d3-geo; conic conformal, 1400×1400).
 *  WordSplitScene "The name joins two languages": two words fly in from opposite sides, each tagged with its
 *                 language, then lock together with a shine sweep.
 *  MeaningScene   "In German, Gift means … not … a present": the word, the meaning it isn't (struck out) and
 *                 the meaning it is.
 */
import { AbsoluteFill, Easing, interpolate, random, useCurrentFrame, useVideoConfig } from "remotion";
// Scenes here use `t` for their own 0..1 clock, so the translator is imported as `tr`.
import { t as tr } from "../../brand/i18n";
import { alpha, color, font, gradient, radius } from "../../brand/tokens";
import europe from "./data/europe.json";
import { useLayout } from "./layout";
import { unit } from "../../brand/tokens";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const outCubic = Easing.out(Easing.cubic);
const inOut = Easing.inOut(Easing.cubic);

type Map = { width: number; height: number; countries: { id?: string; name: string; d: string }[]; points: Record<string, [number, number]> };
const MAP = europe as unknown as Map;

/** Fade + de-blur in, fade + blur out: the shared entrance/exit of every cutaway. */
const useEdges = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  // A 4-frame zoom-through in and a 5-frame fade out: no lingering half-transparent frames over the footage.
  const inP = interpolate(frame, [0, 4], [0, 1], { ...clamp, easing: outCubic });
  const outP = interpolate(frame, [durationInFrames - 5, durationInFrames - 1], [0, 1], clamp);
  return { opacity: inP * (1 - outP), transform: `scale(${1.18 - 0.18 * inP + outP * 0.06})` };
};

/** Slow drifting sparkles over the stage. */
const Sparkles: React.FC<{ n?: number; seed?: string }> = ({ n = 46, seed = "sp" }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {Array.from({ length: n }, (_, i) => {
        const x = random(`${seed}x${i}`) * width;
        const y0 = random(`${seed}y${i}`) * height;
        const s = 2 + random(`${seed}s${i}`) * 4;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(frame / (8 + random(`${seed}t${i}`) * 14) + i));
        const y = y0 - frame * (0.4 + random(`${seed}v${i}`) * 1.2);
        return <div key={i} style={{ position: "absolute", left: x, top: ((y % height) + height) % height, width: s, height: s, borderRadius: s, background: color.lilac, opacity: tw * 0.55, boxShadow: `0 0 ${s * 3}px ${color.primaryLight}` }} />;
      })}
    </AbsoluteFill>
  );
};

const Vignette: React.FC = () => (
  <AbsoluteFill style={{ background: "radial-gradient(120% 80% at 50% 40%, transparent 45%, rgba(10,6,30,0.75) 100%)", pointerEvents: "none" }} />
);

const quad = (a: [number, number], c: [number, number], b: [number, number], t: number): [number, number] => {
  const u = 1 - t;
  return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]];
};

export const RouteMapScene: React.FC<{
  /** Country lit as home (ISO numeric id, Bulgaria = "100"). */
  home?: string;
  /** Point the arcs start from (key in europe.json points). */
  from?: string;
  /** Arc targets, drawn one after another. */
  to?: string[];
  /** Label on the home country (the default ids above are only an example: pass home/from/to per video). */
  label?: string;
}> = ({ home = "100", from = "sofia", to = ["vienna", "milan", "paris", "amsterdam"], label = tr("Home") }) => {
  const frame = useCurrentFrame();
  const { durationInFrames: D, width, height } = useVideoConfig();
  const { captionTop } = useLayout();
  const edges = useEdges();
  const t = frame / Math.max(1, D - 1); // 0..1 over the scene
  const A = MAP.points[from];
  const targets = to.map((k) => MAP.points[k]).filter(Boolean);
  const west: [number, number] = [targets.reduce((s, p) => s + p[0], 0) / targets.length, targets.reduce((s, p) => s + p[1], 0) / targets.length];

  // Camera: starts close on home, then pulls back and drifts west so the whole route ends up in frame.
  const travel = interpolate(t, [0.12, 0.85], [0, 1], { ...clamp, easing: inOut });
  const fx = A[0] + (west[0] - A[0]) * travel * 0.45;
  const fy = A[1] + (west[1] - A[1]) * travel * 0.45;
  const scale = interpolate(t, [0, 1], [2.6, 1.6], { easing: inOut });
  const tilt = interpolate(t, [0, 1], [46, 34], { easing: inOut });
  const spin = interpolate(t, [0, 1], [-12, -3], { easing: inOut });
  const cx = width / 2;
  const cy = Math.min(height * 0.46, captionTop - 220);

  const arcStart = Math.round(D * 0.16);
  const stagger = Math.max(4, Math.round(D * 0.07));
  const drawLen = Math.max(14, Math.round(D * 0.3));
  const pulse = (k: number) => 0.5 + 0.5 * Math.sin(frame / 5 + k);
  const labelIn = interpolate(frame, [4, 14], [0, 1], { ...clamp, easing: outCubic });
  const homeC = MAP.countries.find((c) => c.id === home);
  const strokeW = 1.6 / scale;

  return (
    <AbsoluteFill style={{ background: `radial-gradient(1100px 900px at 50% 42%, #3a1f8f 0%, #170c3f 55%, #0b0622 100%)`, ...edges }}>
      <AbsoluteFill style={{ perspective: 1700, overflow: "hidden" }}>
        <div
          style={{
            position: "absolute",
            left: cx - fx,
            top: cy - fy,
            width: MAP.width,
            height: MAP.height,
            transformOrigin: `${fx}px ${fy}px`,
            transform: `rotateX(${tilt}deg) rotateZ(${spin}deg) scale(${scale})`,
          }}
        >
          <svg width={MAP.width} height={MAP.height} viewBox={`0 0 ${MAP.width} ${MAP.height}`} style={{ overflow: "visible" }}>
            <defs>
              <pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.6" fill={color.lilac} opacity="0.18" />
              </pattern>
              <radialGradient id="homeFill" cx="50%" cy="40%" r="70%">
                <stop offset="0%" stopColor={color.primaryLight} />
                <stop offset="100%" stopColor={color.primaryDark} />
              </radialGradient>
              <linearGradient id="arcCore" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor={color.white} />
                <stop offset="100%" stopColor={color.lilac} />
              </linearGradient>
              <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="7" />
              </filter>
              <filter id="soft" x="-50%" y="-50%" width="200%" height="200%">
                <feGaussianBlur stdDeviation="18" />
              </filter>
            </defs>
            <rect x={-400} y={-400} width={MAP.width + 800} height={MAP.height + 800} fill="url(#dots)" />
            <g filter="url(#glow)" opacity={0.7}>
              {MAP.countries.map((c, i) => (c.id === home ? null : <path key={i} d={c.d} fill="none" stroke={color.primaryLight} strokeWidth={strokeW * 3} />))}
            </g>
            {MAP.countries.map((c, i) =>
              c.id === home ? null : <path key={i} d={c.d} fill={alpha(color.primaryLight, 0.13)} stroke={color.lilac} strokeOpacity={0.85} strokeWidth={strokeW * 1.3} strokeLinejoin="round" />,
            )}
            {homeC ? (
              <g>
                <path d={homeC.d} fill={color.primary} opacity={0.55 + 0.25 * pulse(0)} filter="url(#soft)" />
                {Array.from({ length: 9 }, (_, k) => (
                  <path key={k} d={homeC.d} transform={`translate(0 ${(9 - k) * 2.2})`} fill={color.indigo} opacity={0.5} />
                ))}
                <path d={homeC.d} fill="url(#homeFill)" stroke={color.white} strokeWidth={2.2 / scale} strokeOpacity={0.9} />
              </g>
            ) : null}
            {targets.map((B, k) => {
              const dx = B[0] - A[0];
              const dy = B[1] - A[1];
              const dist = Math.hypot(dx, dy);
              const C: [number, number] = [(A[0] + B[0]) / 2 + (dy / dist) * dist * 0.18, (A[1] + B[1]) / 2 - (Math.abs(dx) / dist) * dist * 0.42];
              const s0 = arcStart + k * stagger;
              const p = interpolate(frame, [s0, s0 + drawLen], [0, 1], { ...clamp, easing: outCubic });
              if (p <= 0) return null;
              const pts = Array.from({ length: 48 }, (_, i) => quad(A, C, B, (i / 47) * p));
              const d = `M${pts.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join(" L")}`;
              const head = pts[pts.length - 1];
              const landed = interpolate(frame, [s0 + drawLen - 2, s0 + drawLen + 14], [0, 1], clamp);
              return (
                <g key={k}>
                  <path d={d} fill="none" stroke={color.primaryLight} strokeWidth={14 / scale} strokeLinecap="round" opacity={0.55} filter="url(#glow)" />
                  <path d={d} fill="none" stroke="url(#arcCore)" strokeWidth={4.5 / scale} strokeLinecap="round" />
                  {p < 1 ? (
                    <g>
                      <circle cx={head[0]} cy={head[1]} r={16 / scale} fill={color.white} filter="url(#glow)" />
                      <circle cx={head[0]} cy={head[1]} r={6 / scale} fill={color.white} />
                    </g>
                  ) : null}
                  {landed > 0 ? (
                    <g>
                      <circle cx={B[0]} cy={B[1]} r={(10 + landed * 46) / scale} fill="none" stroke={color.lilac} strokeWidth={3 / scale} opacity={1 - landed} />
                      <circle cx={B[0]} cy={B[1]} r={14 / scale} fill={color.primaryLight} filter="url(#glow)" opacity={0.9} />
                      <circle cx={B[0]} cy={B[1]} r={6 / scale} fill={color.white} />
                    </g>
                  ) : null}
                </g>
              );
            })}
            {/* Home pin with ripples */}
            {[0, 1, 2].map((k) => {
              const r = ((frame + k * 10) % 30) / 30;
              return <circle key={k} cx={A[0]} cy={A[1]} r={(10 + r * 60) / scale} fill="none" stroke={color.white} strokeWidth={2.5 / scale} opacity={(1 - r) * 0.8} />;
            })}
            <circle cx={A[0]} cy={A[1]} r={20 / scale} fill={color.white} filter="url(#glow)" />
            <circle cx={A[0]} cy={A[1]} r={8 / scale} fill={color.white} />
            <text
              x={A[0] + 4}
              y={A[1] + 58 / scale}
              textAnchor="middle"
              fontFamily={font.display}
              fontWeight={800}
              fontSize={40 / scale}
              letterSpacing={3 / scale}
              fill={color.white}
              opacity={labelIn}
              style={{ textTransform: "uppercase" }}
            >
              {label}
            </text>
          </svg>
        </div>
      </AbsoluteFill>
      <Sparkles seed="map" />
      <Vignette />
    </AbsoluteFill>
  );
};

const Tag: React.FC<{ text: string; tone?: "light" | "brand" | "muted" }> = ({ text, tone = "light" }) => (
  <div
    style={{
      fontFamily: font.sans,
      fontWeight: 700,
      fontSize: 34,
      letterSpacing: 2,
      textTransform: "uppercase",
      padding: "10px 22px",
      borderRadius: radius.pill,
      color: tone === "brand" ? color.white : color.ink,
      background: tone === "brand" ? color.primary : tone === "muted" ? "rgba(255,255,255,0.55)" : "rgba(255,255,255,0.9)",
      boxShadow: tone === "brand" ? `0 0 40px ${color.primaryLight}` : "0 10px 30px rgba(0,0,0,0.25)",
    }}
  >
    {text}
  </div>
);

const BigWord: React.FC<{ text: string; size?: number; glow?: boolean; style?: React.CSSProperties }> = ({ text, size = 170, glow = true, style }) => (
  <div
    style={{
      fontFamily: font.display,
      fontWeight: 900,
      fontSize: size,
      lineHeight: 1,
      letterSpacing: -2,
      color: color.white,
      textShadow: glow ? `0 0 60px ${color.primaryLight}, 0 8px 30px rgba(0,0,0,0.35)` : "0 8px 30px rgba(0,0,0,0.35)",
      whiteSpace: "nowrap",
      ...style,
    }}
  >
    {text}
  </div>
);

export const WordSplitScene: React.FC<{ left?: string; right?: string; leftTag?: string; rightTag?: string }> = ({
  left = "CAFÉ",
  right = "LATTE",
  leftTag = tr("French"),
  rightTag = tr("Italian"),
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames: D, width } = useVideoConfig();
  const { captionTop } = useLayout();
  const edges = useEdges();
  const flyL = interpolate(frame, [2, 16], [0, 1], { ...clamp, easing: outCubic });
  const flyR = interpolate(frame, [7, 21], [0, 1], { ...clamp, easing: outCubic });
  const lock = interpolate(frame, [Math.round(D * 0.55), Math.round(D * 0.55) + 10], [0, 1], { ...clamp, easing: inOut });
  const tags = interpolate(frame, [14, 24], [0, 1], { ...clamp, easing: outCubic }) * (1 - lock * 0.4);
  const shine = interpolate(frame, [Math.round(D * 0.6), Math.round(D * 0.6) + 16], [-0.3, 1.3], clamp);
  const gap = 34 + 50 * (1 - lock);
  const cy = Math.min(820, captionTop - 300);
  const rot = (1 - flyL) * 70;
  return (
    <AbsoluteFill style={{ background: gradient.night, ...edges }}>
      <Sparkles seed="split" />
      <AbsoluteFill style={{ perspective: 1400 }}>
        <div style={{ position: "absolute", top: cy - 110, left: 0, width, display: "flex", justifyContent: "center", alignItems: "flex-start", gap }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26, transform: `translateX(${(1 - flyL) * -700}px) rotateY(${rot}deg)`, opacity: flyL }}>
            <BigWord text={left} size={150} />
            <div style={{ opacity: tags, transform: `translateY(${(1 - tags) * 20}px)` }}>
              <Tag text={leftTag} />
            </div>
          </div>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 26, transform: `translateX(${(1 - flyR) * 700}px) rotateY(${-(1 - flyR) * 70}deg)`, opacity: flyR }}>
            <BigWord text={right} size={150} style={{ color: color.lilac }} />
            <div style={{ opacity: tags, transform: `translateY(${(1 - tags) * 20}px)` }}>
              <Tag text={rightTag} tone="brand" />
            </div>
          </div>
        </div>
        {/* Shine sweep across the locked word */}
        <div
          style={{
            position: "absolute",
            top: cy - 140,
            left: `${shine * 100}%`,
            width: 160,
            height: 220,
            transform: "translateX(-50%) skewX(-18deg)",
            background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.55), transparent)",
            filter: "blur(6px)",
            mixBlendMode: "screen",
            opacity: lock,
          }}
        />
      </AbsoluteFill>
      <Vignette />
    </AbsoluteFill>
  );
};

export const MeaningScene: React.FC<{
  word?: string;
  /** The meaning it is. */
  yes?: { tag: string; text: string };
  /** The meaning it isn't (struck out). */
  no?: { tag: string; text: string };
  /** Language chip under the word from the start (where it comes from). */
  wordTag?: string;
  /** 0..1 of the scene where the wrong meaning appears, and where the strike lands. */
  noAt?: number;
  strikeAt?: number;
}> = ({ word = "GIFT", wordTag = tr("German"), yes = { tag: tr("German"), text: tr("Gift = poison") }, no = { tag: tr("English"), text: tr("gift = present") }, noAt = 0.1, strikeAt = 0.5 }) => {
  const frame = useCurrentFrame();
  const { durationInFrames: D, width } = useVideoConfig();
  const { captionTop } = useLayout();
  const edges = useEdges();
  const wordIn = interpolate(frame, [0, 12], [0, 1], { ...clamp, easing: outCubic });
  const tagIn = interpolate(frame, [6, 16], [0, 1], { ...clamp, easing: outCubic });
  const n0 = Math.round(D * noAt);
  const noIn = interpolate(frame, [n0, n0 + 10], [0, 1], { ...clamp, easing: outCubic });
  const s0 = Math.round(D * strikeAt);
  const strike = interpolate(frame, [s0, s0 + 8], [0, 1], { ...clamp, easing: outCubic });
  const yesIn = interpolate(frame, [s0 + 6, s0 + 18], [0, 1], { ...clamp, easing: outCubic });
  const top = Math.min(560, captionTop - 640);
  const row = (r: { tag: string; text: string }, tone: "muted" | "brand", p: number, struck = 0) => (
    <div style={{ display: "flex", alignItems: "center", gap: 28, opacity: p * (tone === "muted" ? 1 - struck * 0.45 : 1), transform: `translateY(${(1 - p) * 30}px) scale(${0.96 + 0.04 * p})` }}>
      <Tag text={r.tag} tone={tone === "brand" ? "brand" : "muted"} />
      <div style={{ position: "relative", fontFamily: font.display, fontWeight: 800, fontSize: 78, color: tone === "brand" ? color.white : color.lilac, textShadow: tone === "brand" ? `0 0 40px ${color.primaryLight}` : "none", whiteSpace: "nowrap" }}>
        {r.text}
        {struck > 0 ? (
          <div style={{ position: "absolute", left: -10, top: "52%", height: 10, width: `calc(${struck * 100}% + 20px)`, background: color.danger, borderRadius: 6, boxShadow: `0 0 18px ${color.danger}`, transform: "rotate(-4deg)" }} />
        ) : null}
      </div>
    </div>
  );
  return (
    <AbsoluteFill style={{ background: gradient.night, ...edges }}>
      <Sparkles seed="meaning" />
      <div style={{ position: "absolute", top, left: 0, width, display: "flex", flexDirection: "column", alignItems: "center", gap: 54 }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 22 }}>
          <BigWord text={word} size={220} style={{ opacity: wordIn, transform: `scale(${0.8 + 0.2 * wordIn})` }} />
          {wordTag ? (
            <div style={{ opacity: tagIn, transform: `translateY(${(1 - tagIn) * 16}px)` }}>
              <Tag text={wordTag} tone="brand" />
            </div>
          ) : null}
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 34 }}>
          {row(no, "muted", noIn, strike)}
          {row(yes, "brand", yesIn)}
        </div>
      </div>
      <Vignette />
    </AbsoluteFill>
  );
};

/**
 * LocationTag: a map pin drops in with a bounce, then a glass pill unrolls beside it with the place and the city.
 * Transparent: it sits over the footage or B-roll (no stage background), centered above the captions.
 */
export const LocationTag: React.FC<{ place?: string; city?: string }> = ({ place = tr("Community Center"), city = tr("Your city") }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames: D } = useVideoConfig();
  const { aboveCaptions } = useLayout();
  const s = unit(width, height) * 1.35;
  const drop = interpolate(frame, [0, 9], [-160, 0], { ...clamp, easing: Easing.out(Easing.bounce) });
  const pinIn = interpolate(frame, [0, 4], [0, 1], clamp);
  const unroll = interpolate(frame, [8, 20], [0, 1], { ...clamp, easing: outCubic });
  const textIn = interpolate(frame, [14, 24], [0, 1], { ...clamp, easing: outCubic });
  const out = interpolate(frame, [D - 8, D - 1], [0, 1], clamp);
  const ring = ((frame - 9) % 24) / 24;
  void fps;
  return (
    <AbsoluteFill style={{ pointerEvents: "none", opacity: 1 - out, transform: `translateY(${out * 30 * s}px)` }}>
      <div style={{ position: "absolute", left: 0, right: 0, bottom: aboveCaptions + 150 * s, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div style={{ position: "relative", width: 96 * s, height: 96 * s, transform: `translateY(${drop * s}px)`, opacity: pinIn, zIndex: 2 }}>
          {frame > 9 ? <div style={{ position: "absolute", left: 48 * s - 40 * s * (1 + ring), bottom: -10 * s - 14 * s * ring, width: 80 * s * (1 + ring), height: 26 * s * (1 + ring), borderRadius: "50%", border: `${3 * s}px solid ${color.lilac}`, opacity: 1 - ring }} /> : null}
          <svg viewBox="0 0 24 24" width={96 * s} height={96 * s} style={{ filter: `drop-shadow(0 0 ${18 * s}px ${color.primaryLight}) drop-shadow(0 ${8 * s}px ${12 * s}px rgba(0,0,0,0.4))` }}>
            <path d="M12 2C7.6 2 4 5.5 4 9.9 4 15.6 12 22 12 22s8-6.4 8-12.1C20 5.5 16.4 2 12 2z" fill={color.primary} stroke={color.white} strokeWidth={1.2} />
            <circle cx="12" cy="9.8" r="3.2" fill={color.white} />
          </svg>
        </div>
        <div
          style={{
            marginLeft: -30 * s,
            paddingLeft: 46 * s,
            paddingRight: 34 * s,
            height: 104 * s,
            display: "flex",
            flexDirection: "column",
            justifyContent: "center",
            borderRadius: radius.pill,
            background: "rgba(20,12,60,0.55)",
            backdropFilter: "blur(14px)",
            border: `${2 * s}px solid rgba(201,178,255,0.45)`,
            boxShadow: `0 ${14 * s}px ${40 * s}px rgba(0,0,0,0.35)`,
            clipPath: `inset(0 ${(1 - unroll) * 100}% 0 0 round ${52 * s}px)`,
          }}
        >
          <div style={{ fontFamily: font.display, fontWeight: 800, fontSize: 44 * s, color: color.white, whiteSpace: "nowrap", opacity: textIn, transform: `translateX(${(1 - textIn) * 20 * s}px)` }}>{place}</div>
          <div style={{ fontFamily: font.sans, fontWeight: 700, fontSize: 28 * s, letterSpacing: 4 * s, color: color.lilac, textTransform: "uppercase", whiteSpace: "nowrap", opacity: textIn }}>{city}</div>
        </div>
      </div>
    </AbsoluteFill>
  );
};
