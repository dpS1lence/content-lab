/**
 * Offer scene: the offer on the light brand stage while a voice-over plays.
 * The whole offer is on screen from the first frame (dimmed); each line lights up with a tick and a
 * struck-out value when the voice says it, the total gets struck through and the price stamps in
 * with confetti, then the CTA button pops, pulses and shines.
 * Lives inside the voice-over segment's <Sequence>; reveal times are ms from its start (src/lab/offer.ts).
 * Stays between the top safe inset and the caption band.
 */
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, color, confetti, font, gradient, motion, radius } from "../../brand/tokens";
import type { Overlays } from "../lab/schema";
import type { OfferCues } from "../lab/offer";
import { useLayout } from "./layout";
import { Logo } from "./Logo";
import { BrandBackground } from "./Scenes";

type Offer = NonNullable<Overlays["offer"]>;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const Tick: React.FC<{ size: number; on: number }> = ({ size, on }) => (
  <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
    <div style={{ position: "absolute", inset: 0, borderRadius: radius.pill, border: `${size * 0.08}px solid ${color.border}` }} />
    <div
      style={{
        position: "absolute",
        inset: 0,
        borderRadius: radius.pill,
        background: color.success,
        transform: `scale(${on})`,
        display: "grid",
        placeItems: "center",
        boxShadow: `0 ${size * 0.12}px ${size * 0.4}px ${color.success}66`,
      }}
    >
      <svg width={size * 0.62} height={size * 0.62} viewBox="0 0 24 24" fill="none">
        <path d="M5 12.5l4.5 4.5L19 7.5" stroke={color.white} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  </div>
);

const Gift: React.FC<{ size: number }> = ({ size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color.primary} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5" />
  </svg>
);

/** A value with a strike line drawn across it as `p` goes 0 → 1. */
const Struck: React.FC<{ children: React.ReactNode; p: number; size: number; tone: string }> = ({ children, p, size, tone }) => (
  <span style={{ position: "relative", display: "inline-block", fontFamily: font.sans, fontWeight: 800, fontSize: size, color: tone, whiteSpace: "nowrap" }}>
    {children}
    <span style={{ position: "absolute", left: -4, top: "52%", height: Math.max(3, size * 0.09), width: `calc(${p * 100}% + ${8 * p}px)`, background: color.danger, borderRadius: 4 }} />
  </span>
);

/** Deterministic confetti burst from (x, y), `t` frames after it fires. */
const Confetti: React.FC<{ t: number; x: number; y: number; s: number }> = ({ t, x, y, s }) => {
  if (t < 0 || t > 45) return null;
  return (
    <>
      {Array.from({ length: 46 }, (_, i) => {
        const a = random(`a${i}`) * Math.PI * 2;
        const v = (14 + random(`v${i}`) * 22) * s;
        const px = x + Math.cos(a) * v * t;
        const py = y + Math.sin(a) * v * t * 0.8 + 0.9 * s * t * t; // gravity
        const size = (12 + random(`s${i}`) * 14) * s;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: px,
              top: py,
              width: size,
              height: size * 0.5,
              background: confetti[i % confetti.length],
              borderRadius: 3,
              opacity: interpolate(t, [30, 45], [1, 0], clamp),
              transform: `rotate(${(random(`r${i}`) * 720 - 360) * (t / 30)}deg)`,
            }}
          />
        );
      })}
    </>
  );
};

export const OfferScene: React.FC<{ offer: Offer; cues: OfferCues }> = ({ offer, cues }) => {
  const frame = useCurrentFrame();
  const { fps, width } = useVideoConfig();
  const { s: base, inset, aboveCaptions, height } = useLayout();
  const s = base * 1.0; // sized so logo + full card fit inside the cross-platform safe zone
  const fr = (ms: number) => Math.round((ms / 1000) * fps);
  const at = (ms: number, delay = 0) => spring({ frame: frame - fr(ms) - delay, fps, config: motion.springSnappy });

  const cardIn = spring({ frame, fps, config: { damping: 15, stiffness: 120 } });
  const float = Math.sin(frame / 22) * 6 * s;
  const priceF = fr(cues.priceMs);
  const strikeTotal = interpolate(frame, [priceF - 2, priceF + 8], [0, 1], clamp);
  const free = at(cues.priceMs, 4);
  // The total value jumps out on its word ("worth 252 euros"), then shrinks away when the price stamps in.
  const totalPop = cues.totalMs === undefined ? 0 : spring({ frame: frame - fr(cues.totalMs), fps, config: { damping: 9, stiffness: 200, mass: 0.8 } });
  const totalScale = interpolate(totalPop, [0, 1], [1, 1.45]) * interpolate(free, [0, 1], [1, 0.72]);
  const cta = at(cues.ctaMs);
  const ctaF = fr(cues.ctaMs);
  const pulse = 1 + 0.04 * Math.max(0, Math.sin((frame - ctaF - 12) / 5));
  const shine = (((frame - ctaF) % 40) + 40) % 40 / 40; // sweep every ~1.3 s
  const [pre, post] = offer.highlight && offer.title.includes(offer.highlight) ? offer.title.split(offer.highlight) : [offer.title, ""];
  const text = { fontFamily: font.sans, color: color.ink } as const;

  return (
    <BrandBackground>
      <AbsoluteFill
        style={{
          top: inset.top,
          bottom: aboveCaptions - 40 * s,
          left: Math.max(inset.left, inset.right), // symmetric, clear of the right-hand like/share rail
          right: Math.max(inset.left, inset.right),
          width: "auto",
          height: "auto",
          justifyContent: "flex-start", // grows downward only: nothing jumps when the price/CTA appear
          alignItems: "center",
          gap: 22 * s,
        }}
      >
        <div style={{ opacity: cardIn, transform: `translateY(${interpolate(cardIn, [0, 1], [-30 * s, 0])}px)` }}>
          <Logo height={46 * s} />
        </div>

        <div
          style={{
            width: "100%",
            background: color.white,
            borderRadius: radius.lg * 1.5 * s,
            boxShadow: `0 ${40 * s}px ${100 * s}px rgba(10,6,40,0.55), 0 0 0 ${3 * s}px ${color.lilac}`,
            padding: `${32 * s}px ${36 * s}px ${34 * s}px`,
            opacity: cardIn,
            transform: `translateY(${interpolate(cardIn, [0, 1], [160 * s, 0]) + float}px) scale(${interpolate(cardIn, [0, 1], [0.92, 1])})`,
          }}
        >
          {offer.badge ? (
            <div style={{ ...text, display: "inline-flex", alignItems: "center", gap: 10 * s, background: color.surfaceTint, color: color.primary, fontWeight: 700, fontSize: 30 * s, padding: `${10 * s}px ${22 * s}px`, borderRadius: radius.pill }}>
              <Gift size={32 * s} />
              {offer.badge}
            </div>
          ) : null}
          <div style={{ ...text, fontWeight: 900, fontSize: 60 * s, lineHeight: 1.1, marginTop: 14 * s, letterSpacing: -1 * s, whiteSpace: "nowrap" }}>
            {pre}
            {offer.highlight && offer.title.includes(offer.highlight) ? <span style={{ color: color.primary }}>{offer.highlight}</span> : null}
            {post}
          </div>

          <div style={{ marginTop: 14 * s }}>
            {offer.items.map((item, i) => {
              const on = at(cues.items[i] ?? 0);
              const f0 = fr(cues.items[i] ?? 0);
              const flash = interpolate(frame, [f0, f0 + 4, f0 + 22], [0, 1, 0], clamp);
              const strike = interpolate(frame, [f0 + 4, f0 + 12], [0, 1], clamp);
              return (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 18 * s,
                    padding: `${9 * s}px ${14 * s}px`,
                    margin: `0 ${-14 * s}px`,
                    borderRadius: radius.md * s,
                    background: alpha(color.primary, 0.16 * flash),
                    transform: `scale(${1 + 0.03 * flash})`,
                  }}
                >
                  <Tick size={44 * s} on={on} />
                  <div style={{ ...text, flex: 1, fontWeight: 650, fontSize: 35 * s, lineHeight: 1.15, opacity: interpolate(on, [0, 1], [0.38, 1]) }}>{item.label}</div>
                  {item.value ? (
                    <Struck p={strike} size={34 * s} tone={on > 0.5 ? color.inkMuted : `${color.inkMuted}80`}>
                      {item.value}
                    </Struck>
                  ) : (
                    <span style={{ ...text, fontWeight: 800, fontSize: 30 * s, color: color.success, opacity: interpolate(on, [0, 1], [0.38, 1]) }}>{offer.price}</span>
                  )}
                </div>
              );
            })}
          </div>

          <div style={{ marginTop: 18 * s, background: color.surfaceTint, borderRadius: radius.lg * s, padding: `${22 * s}px ${28 * s}px ${28 * s}px`, textAlign: "center" }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "center", gap: 20 * s }}>
              <span style={{ ...text, fontWeight: 700, fontSize: 30 * s, color: color.inkMuted, letterSpacing: 3 * s, textTransform: "uppercase" }}>{offer.totalLabel}</span>
              {offer.totalValue ? (
                <span style={{ display: "inline-block", transform: `scale(${totalScale})`, transformOrigin: "left center" }}>
                  <Struck p={strikeTotal} size={interpolate(free, [0, 1], [60, 44]) * s} tone={strikeTotal > 0.5 ? color.inkMuted : totalPop > 0.3 ? color.primary : color.ink}>
                    {offer.totalValue}
                  </Struck>
                </span>
              ) : null}
            </div>
            <div
              style={{
                ...text,
                fontWeight: 900,
                fontSize: 100 * s,
                lineHeight: 1.05,
                color: color.success,
                height: 106 * s * Math.min(1, free),
                opacity: Math.min(1, free),
                transform: `scale(${interpolate(free, [0, 1], [1.8, 1])}) rotate(${interpolate(free, [0, 1], [-8, -2])}deg)`,
                textShadow: `0 ${6 * s}px ${30 * s}px ${color.success}55`,
              }}
            >
              {offer.price}
            </div>
            <div
              style={{
                position: "relative",
                overflow: "hidden",
                marginTop: 16 * s * Math.min(1, cta),
                height: 88 * s * Math.min(1, cta),
                display: "inline-flex",
                alignItems: "center",
                background: gradient.brand,
                color: color.white,
                fontFamily: font.sans,
                fontWeight: 800,
                fontSize: 42 * s,
                padding: `0 ${48 * s}px`,
                borderRadius: radius.pill,
                boxShadow: `0 ${18 * s}px ${44 * s}px ${alpha(color.primary, 0.5)}`,
                opacity: Math.min(1, cta),
                transform: `scale(${cta * pulse})`,
              }}
            >
              {offer.cta} →
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  width: "35%",
                  left: `${interpolate(shine, [0, 0.5], [-40, 120], clamp)}%`,
                  background: "linear-gradient(100deg, transparent, rgba(255,255,255,0.45), transparent)",
                }}
              />
            </div>
          </div>
        </div>
      </AbsoluteFill>
      <Confetti t={frame - priceF - 4} x={width / 2} y={height * 0.5} s={base} />
      {/* The voice-over captions are white: keep their band dark. */}
      <AbsoluteFill style={{ top: "auto", height: aboveCaptions + 40 * base, background: gradient.scrimStage }} />
    </BrandBackground>
  );
};
