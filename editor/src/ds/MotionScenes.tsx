/**
 * Motion-graphics scenes for voice-over videos (no camera). Each lives inside a <Sequence> for its
 * duration; every reveal is a ms offset from the scene start, resolved from the spoken words
 * (src/lab/offer.ts wordCues). Light brand stage, everything inside the cross-platform safe zone.
 *
 *  - ChaosScene:     who it's for: audience-type chips, then customers' messages raining in, unpaid fees
 *                    stacking up, months flipping by, a shake on the question.
 *  - ChecklistScene: what we do: the app on three devices (DevicesScene) with a headline and
 *                    four big ticks slamming in on their words.
 */
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
// `t` is the scenes' cue-times prop here, so the translator is imported as `tr`.
import { t as tr } from "../../brand/i18n";
import { alpha, color, font, gradient, motion, radius } from "../../brand/tokens";
import { DevicesScene, type ScreenSet } from "./Devices";
import { MONTH_FLIP_MS, MOTION_STAGGER_MS } from "../lab/sound";
import { useLayout } from "./layout";
import { BrandBackground } from "./Scenes";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = { easing: Easing.inOut(Easing.cubic), ...clamp } as const;

/** Enter (0→1 spring) at `ms` from the scene start; 0 before, and -1 means "never". */
const useAt = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (ms: number | undefined, cfg: { damping: number; stiffness: number; mass?: number } = motion.springSnappy, delayFrames = 0) =>
    ms === undefined ? 0 : spring({ frame: frame - Math.round((ms / 1000) * fps) - delayFrames, fps, config: cfg });
};

const slam = { damping: 11, stiffness: 190, mass: 0.7 };
const drop = { damping: 13, stiffness: 120, mass: 0.9 };

/** Scene-wide fade/blur out over the last 6 frames, so the next scene can whip in. */
const useSceneOut = () => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return interpolate(frame, [durationInFrames - 6, durationInFrames], [1, 0], clamp);
};

export const ChaosScene: React.FC<{
  title: string;
  chips: string[];
  messages: { from: string; text: string; time: string }[];
  fees: { name: string; amount: string }[];
  months: string[];
  /** ms from scene start (undefined = never) */
  t: { chips?: number; messages?: number; fees?: number; months?: number };
}> = ({ title, chips, messages, fees, months, t }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { s, inset, aboveCaptions } = useLayout();
  const at = useAt();
  const out = useSceneOut();
  const ms = (frame / fps) * 1000;

  const titleIn = at(0, slam);
  const bottom = height - aboveCaptions;
  // Slow creep-in on the whole stage, then a hard shake right after the months flip (the "?").
  const creep = 1 + 0.06 * interpolate(frame, [0, fps * 7], [0, 1], clamp);
  const shakeAt = t.months === undefined ? undefined : t.months + 450;
  const shakeK = shakeAt === undefined ? 0 : interpolate(ms, [shakeAt, shakeAt + 420], [1, 0], clamp) * (ms >= shakeAt ? 1 : 0);
  const sx = Math.sin(frame * 2.9) * 22 * s * shakeK;
  const sy = Math.cos(frame * 3.4) * 16 * s * shakeK;
  const badge = messages.length && t.messages !== undefined && ms >= t.messages ? Math.floor(interpolate(ms, [t.messages, t.messages + 2600], [1, messages.length * 4], clamp)) : 0;

  return (
    <AbsoluteFill style={{ opacity: out }}>
      <BrandBackground />
      <AbsoluteFill style={{ transform: `translate(${sx}px, ${sy}px) scale(${creep})`, transformOrigin: "50% 45%" }}>
        {/* Title */}
        <div
          style={{
            position: "absolute",
            top: inset.top,
            left: inset.right,
            right: inset.right,
            fontFamily: font.sans,
            fontWeight: 900,
            fontSize: 92 * s,
            lineHeight: 1.02,
            color: color.ink,
            letterSpacing: -2 * s,
            opacity: titleIn,
            transform: `scale(${interpolate(titleIn, [0, 1], [1.5, 1])})`,
            transformOrigin: "left top",
          }}
        >
          {title}
        </div>

        {/* Audience-type chips flipping in */}
        <div style={{ position: "absolute", top: inset.top + 125 * s, left: inset.right, right: inset.right, display: "flex", flexWrap: "wrap", gap: 12 * s }}>
          {chips.map((c, i) => {
            const p = at(t.chips, slam, i * 3);
            return (
              <div
                key={c}
                style={{
                  background: color.white,
                  color: color.primary,
                  fontFamily: font.sans,
                  fontWeight: 700,
                  fontSize: 30 * s,
                  padding: `${10 * s}px ${22 * s}px`,
                  borderRadius: radius.pill,
                  border: `${2 * s}px solid ${color.lilac}`,
                  boxShadow: `0 8px 20px ${alpha(color.primary, 0.18)}`,
                  opacity: p,
                  transform: `perspective(600px) rotateX(${interpolate(p, [0, 1], [90, 0])}deg)`,
                }}
              >
                {c}
              </div>
            );
          })}
        </div>

        {/* Parents' messages raining in */}
        {messages.map((m, i) => {
          const p = at(t.messages, drop, Math.round((i * MOTION_STAGGER_MS * fps) / 1000));
          const left = inset.right + (i % 2 ? 150 : 0) * s;
          const top = inset.top + 300 * s + i * 118 * s;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left,
                top,
                width: 620 * s,
                background: color.white,
                borderRadius: radius.lg * s,
                borderTopLeftRadius: 6 * s,
                padding: `${16 * s}px ${22 * s}px`,
                boxShadow: "0 16px 40px rgba(15,23,42,0.22)",
                opacity: Math.min(1, p * 2),
                transform: `translateY(${interpolate(p, [0, 1], [-500 * s, 0])}px) rotate(${(i % 2 ? 2.5 : -2) * (1 - p) + (i % 2 ? 1.5 : -1)}deg)`,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", fontFamily: font.sans, fontSize: 24 * s, fontWeight: 700, color: color.primary }}>
                <span>{m.from}</span>
                <span style={{ color: color.inkMuted, fontWeight: 600 }}>{m.time}</span>
              </div>
              <div style={{ fontFamily: font.sans, fontSize: 30 * s, fontWeight: 600, color: color.ink, marginTop: 4 * s }}>{m.text}</div>
            </div>
          );
        })}
        {badge > 0 ? (
          <div
            style={{
              position: "absolute",
              left: inset.right + 560 * s,
              top: inset.top + 262 * s,
              minWidth: 70 * s,
              height: 70 * s,
              padding: `0 ${16 * s}px`,
              borderRadius: radius.pill,
              background: color.danger,
              color: color.white,
              fontFamily: font.sans,
              fontWeight: 900,
              fontSize: 40 * s,
              display: "grid",
              placeItems: "center",
              boxShadow: "0 10px 24px rgba(239,68,68,0.45)",
              transform: `scale(${1 + 0.12 * Math.abs(Math.sin(frame / 3))})`,
            }}
          >
            {badge}
          </div>
        ) : null}

        {/* Unpaid fees stacking up */}
        {fees.map((f, i) => {
          const p = at(t.fees, slam, Math.round((i * MOTION_STAGGER_MS * fps) / 1000));
          const top = bottom - (fees.length - i) * 96 * s - 30 * s;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: inset.right,
                right: inset.right,
                top,
                height: 84 * s,
                background: color.white,
                borderRadius: radius.md * s,
                border: `${2 * s}px solid ${color.border}`,
                display: "flex",
                alignItems: "center",
                gap: 16 * s,
                padding: `0 ${22 * s}px`,
                boxShadow: "0 10px 26px rgba(15,23,42,0.16)",
                opacity: p,
                transform: `translateX(${interpolate(p, [0, 1], [-width, 0])}px)`,
              }}
            >
              <div style={{ width: 48 * s, height: 48 * s, borderRadius: radius.pill, background: color.surfaceTint, color: color.primary, fontFamily: font.sans, fontWeight: 800, fontSize: 22 * s, display: "grid", placeItems: "center" }}>
                {f.name
                  .split(" ")
                  .map((x) => x[0])
                  .join("")}
              </div>
              <div style={{ flex: 1, fontFamily: font.sans, fontWeight: 700, fontSize: 30 * s, color: color.ink }}>{f.name}</div>
              <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 30 * s, color: color.ink }}>{f.amount}</div>
              <div style={{ background: "#fee2e2", color: "#b91c1c", fontFamily: font.sans, fontWeight: 800, fontSize: 24 * s, padding: `${6 * s}px ${16 * s}px`, borderRadius: radius.pill }}>{tr("Owes")}</div>
            </div>
          );
        })}

        {/* Months flipping by */}
        {months.length && t.months !== undefined ? (
          <MonthFlip months={months} startMs={t.months} />
        ) : null}
      </AbsoluteFill>
      <AbsoluteFill style={{ top: "auto", height: height - bottom + 80 * s, background: gradient.scrimStage }} />
    </AbsoluteFill>
  );
};

const MonthFlip: React.FC<{ months: string[]; startMs: number }> = ({ months, startMs }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const { s } = useLayout();
  const ms = (frame / fps) * 1000;
  const step = MONTH_FLIP_MS;
  if (ms < startMs) return null;
  const idx = Math.min(months.length - 1, Math.floor((ms - startMs) / step));
  const local = (ms - startMs - idx * step) / step;
  const flip = idx < months.length - 1 ? interpolate(local, [0.55, 1], [0, 90], ease) : 0;
  const enter = spring({ frame: frame - Math.round((startMs / 1000) * fps), fps, config: slam });
  const w = 560 * s;
  return (
    <div
      style={{
        position: "absolute",
        left: (width - w) / 2,
        top: height * 0.43,
        width: w,
        borderRadius: radius.lg * s,
        background: color.white,
        boxShadow: "0 30px 70px rgba(15,23,42,0.35)",
        overflow: "hidden",
        opacity: enter,
        transform: `scale(${interpolate(enter, [0, 1], [0.6, 1])}) rotate(-3deg)`,
      }}
    >
      <div style={{ background: color.danger, color: color.white, fontFamily: font.sans, fontWeight: 800, fontSize: 26 * s, letterSpacing: 3 * s, textAlign: "center", padding: `${10 * s}px 0` }}>
        {tr(idx === 0 ? "{n} MORE MONTH…" : "{n} MORE MONTHS…", { n: idx + 1 })}
      </div>
      <div
        style={{
          height: 170 * s,
          display: "grid",
          placeItems: "center",
          fontFamily: font.sans,
          fontWeight: 900,
          fontSize: 76 * s,
          color: color.ink,
          transform: `perspective(900px) rotateX(${flip}deg)`,
          transformOrigin: "center bottom",
        }}
      >
        {months[idx]}
      </div>
    </div>
  );
};

export const ChecklistScene: React.FC<{
  title?: string;
  items: string[];
  screens: ScreenSet;
  /** ms from scene start (undefined = never) */
  t: { title?: number; items: (number | undefined)[] };
}> = ({ title, items, screens, t }) => {
  const { width } = useVideoConfig();
  const { s, inset } = useLayout();
  const at = useAt();
  const out = useSceneOut();
  const titleIn = at(t.title, slam);
  const colW = (width - 2 * inset.right - 16 * s) / 2;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <DevicesScene syncMs={0} toast="" screens={screens} topGap={title ? 230 : 160} />
      {title ? (
        <div
          style={{
            position: "absolute",
            top: inset.top,
            left: inset.right,
            right: inset.right,
            fontFamily: font.sans,
            fontWeight: 900,
            fontSize: 72 * s,
            lineHeight: 1.05,
            color: color.ink,
            letterSpacing: -1.5 * s,
            opacity: titleIn,
            transform: `translateY(${interpolate(titleIn, [0, 1], [40 * s, 0])}px)`,
          }}
        >
          {title}
        </div>
      ) : null}
      <div style={{ position: "absolute", top: inset.top + (title ? 190 : 20) * s, left: inset.right, right: inset.right, display: "flex", flexWrap: "wrap", gap: 16 * s }}>
        {items.map((label, i) => {
          const p = at(t.items[i], slam);
          return (
            <div
              key={label}
              style={{
                width: colW,
                height: 92 * s,
                display: "flex",
                alignItems: "center",
                gap: 14 * s,
                padding: `0 ${18 * s}px`,
                background: color.white,
                borderRadius: radius.pill,
                boxShadow: `0 14px 34px ${alpha(color.primary, 0.22)}`,
                border: `${2 * s}px solid ${color.lilac}`,
                opacity: Math.min(1, p * 1.5),
                transform: `scale(${interpolate(p, [0, 1], [1.7, 1])}) rotate(${interpolate(p, [0, 1], [-6, 0])}deg)`,
              }}
            >
              <div style={{ width: 54 * s, height: 54 * s, borderRadius: radius.pill, background: color.success, display: "grid", placeItems: "center", boxShadow: `0 6px 18px ${color.success}66`, flexShrink: 0 }}>
                <svg width={34 * s} height={34 * s} viewBox="0 0 24 24" fill="none">
                  <path d="M5 12.5l4.5 4.5L19 7.5" stroke={color.white} strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 34 * s, color: color.ink, whiteSpace: "nowrap" }}>{label}</div>
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
