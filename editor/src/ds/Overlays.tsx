/** Glass overlay components. Each one is meant to live inside a <Sequence> for its duration. */
import { Lottie, type LottieAnimationData } from "@remotion/lottie";
import { useEffect, useState } from "react";
import { Img, cancelRender, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import type { Asset } from "../lab/library";
import { alpha, color, element, font, gradient, motion, radius, shadow, type } from "../../brand/tokens";
import { LogoMark } from "./Logo";
import { useInOut, useLayout } from "./layout";

const glass: React.CSSProperties = {
  background: "rgba(15,23,42,0.45)",
  border: "1.5px solid rgba(255,255,255,0.35)",
  backdropFilter: "blur(24px)",
};

/** Light variant: frosted white with dark text (for bright or busy footage). */
const glassLight: React.CSSProperties = {
  background: "rgba(255,255,255,0.82)",
  border: "1.5px solid rgba(255,255,255,0.9)",
  backdropFilter: "blur(24px)",
  boxShadow: "0 14px 34px rgba(15,23,42,0.22)",
};

/** `instant`: fully visible on frame 1 (the hook doubles as the cover/thumbnail frame). */
export const Hook: React.FC<{ text: string; eyebrow?: string; instant?: boolean }> = ({ text, eyebrow, instant }) => {
  const anim = useInOut();
  const out = useInOut({ config: { damping: 200 }, delay: -1000 });
  const p = instant ? out : anim;
  const { s, inset } = useLayout();
  return (
    <div
      style={{
        position: "absolute",
        top: inset.top,
        left: inset.left,
        right: inset.right,
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [-40 * s, 0])}px)`,
      }}
    >
      <div style={{ display: "inline-block", background: color.white, borderRadius: radius.lg * s, padding: `${28 * s}px ${40 * s}px`, boxShadow: shadow.card }}>
        {eyebrow ? (
          <div style={{ fontFamily: font.sans, fontWeight: 700, fontSize: type.label * s, color: color.primary, letterSpacing: 2 * s, marginBottom: 6 * s, textTransform: "uppercase" }}>
            {eyebrow}
          </div>
        ) : null}
        <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 72 * s, lineHeight: 1.08, color: color.ink }}>{text}</div>
      </div>
    </div>
  );
};

/**
 * Name card. `side` puts it next to the person it names; `size: "lg"` is the guest intro (bigger, pops in
 * with a bounce); `logo: false` drops the brand mark (a guest isn't on the team).
 */
export const LowerThird: React.FC<{ name: string; role?: string; side?: "left" | "right"; size?: "md" | "lg"; logo?: boolean; theme?: "dark" | "light" }> = ({
  name,
  role,
  side = "left",
  size = "md",
  logo = true,
  theme = "dark",
}) => {
  const light = theme === "light";
  const lg = size === "lg";
  const p = useInOut(lg ? { config: element.springPop } : undefined);
  const { s, inset, aboveCaptions } = useLayout();
  const dir = side === "right" ? 1 : -1;
  const k = lg ? 1.45 : 1;
  return (
    <div
      style={{
        position: "absolute",
        bottom: aboveCaptions, // always a clear gap above the caption band (layout zones in brand/tokens.ts)
        ...(side === "right" ? { right: inset.right } : { left: inset.left }),
        display: "flex",
        alignItems: "center",
        gap: 22 * s,
        padding: logo ? `${16 * s}px ${36 * s}px ${16 * s}px ${16 * s}px` : `${18 * k * s}px ${40 * k * s}px`,
        borderRadius: radius.pill,
        ...(light ? glassLight : glass),
        opacity: Math.min(1, p * 1.5),
        transformOrigin: side === "right" ? "right center" : "left center",
        transform: lg
          ? `scale(${interpolate(p, [0, 1], [0.6, 1])}) translateX(${interpolate(p, [0, 1], [dir * 40 * s, 0])}px)`
          : `translateX(${interpolate(p, [0, 1], [dir * 60 * s, 0])}px)`,
      }}
    >
      {logo ? (
        <div style={{ width: 84 * k * s, height: 84 * k * s, borderRadius: radius.pill, background: color.white, display: "grid", placeItems: "center" }}>
          <LogoMark size={56 * k * s} />
        </div>
      ) : null}
      <div style={{ textAlign: side === "right" && !logo ? "right" : "left" }}>
        <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 42 * k * s, lineHeight: 1.1, color: light ? color.ink : color.white }}>{name}</div>
        {role ? <div style={{ fontFamily: font.sans, fontWeight: 600, fontSize: 30 * k * s, color: light ? color.primary : color.lilac }}>{role}</div> : null}
      </div>
    </div>
  );
};

/** Glass label with a pulsing dot at (x, y) (fractions of the frame). */
export const Callout: React.FC<{ text: string; x: number; y: number; side?: "left" | "right" }> = ({ text, x, y, side = "right" }) => {
  const p = useInOut();
  const frame = useCurrentFrame();
  const { s, width, height } = useLayout();
  const pulse = 1 + 0.25 * Math.sin(frame / 5);
  const px = x * width;
  const py = y * height;
  const gap = 34 * s;
  return (
    <>
      <div
        style={{
          position: "absolute",
          left: px - 18 * s,
          top: py - 18 * s,
          width: 36 * s,
          height: 36 * s,
          borderRadius: radius.pill,
          background: color.primary,
          boxShadow: `0 0 0 ${10 * s * pulse}px ${alpha(color.primary, 0.35)}`,
          transform: `scale(${p})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          top: py - 40 * s,
          ...(side === "right" ? { left: px + gap } : { right: width - px + gap }),
          padding: `${14 * s}px ${28 * s}px`,
          borderRadius: radius.pill,
          ...glass,
          color: color.white,
          fontFamily: font.sans,
          fontWeight: 800,
          fontSize: 40 * s,
          whiteSpace: "nowrap",
          opacity: p,
          transform: `translateX(${interpolate(p, [0, 1], [side === "right" ? -20 * s : 20 * s, 0])}px)`,
        }}
      >
        {text}
      </div>
    </>
  );
};

/** Library asset (3D emoji / Lottie), image in public/, or emoji that pops in. */
export const Sticker: React.FC<{ src: string; x: number; y: number; size: number; asset?: Asset }> = ({ src, x, y, size, asset }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { s, width, height } = useLayout();
  const exit = useInOut({ config: motion.springSnappy });
  const pop = spring({ frame, fps, config: { damping: 9, stiffness: 160, mass: 0.7 } });
  const isImage = /\.(png|webp|jpe?g|gif|svg)$/i.test(src);
  const sz = size * s;
  return (
    <div
      style={{
        position: "absolute",
        left: x * width - sz / 2,
        top: y * height - sz / 2,
        width: sz,
        height: sz,
        display: "grid",
        placeItems: "center",
        fontSize: sz * 0.85,
        opacity: exit,
        transform: `scale(${pop}) rotate(${interpolate(pop, [0, 1], [-18, -4])}deg)`,
        filter: "drop-shadow(0 12px 24px rgba(0,0,0,0.35))",
      }}
    >
      {asset?.type === "lottie" ? (
        <LottieAsset file={asset.file} />
      ) : asset ? (
        <Img src={staticFile(`footage/${asset.file}`)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : isImage ? (
        <Img src={staticFile(src)} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : (
        src
      )}
    </div>
  );
};

/** Lottie animation from the library, loaded before the frame renders. */
export const LottieAsset: React.FC<{ file: string }> = ({ file }) => {
  const [data, setData] = useState<LottieAnimationData | null>(null);
  const [handle] = useState(() => delayRender(`lottie ${file}`));
  useEffect(() => {
    fetch(staticFile(`footage/${file}`))
      .then((r) => r.json())
      .then((j) => {
        setData(j);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
  }, [file, handle]);
  return data ? <Lottie animationData={data} loop style={{ width: "100%", height: "100%" }} /> : null;
};

/** Full-screen section title over a dim glass layer. */
export const TitleCard: React.FC<{ title: string; eyebrow?: string }> = ({ title, eyebrow }) => {
  const p = useInOut({ config: motion.springSoft });
  const { s, inset } = useLayout();
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        background: "rgba(15,23,42,0.55)",
        backdropFilter: `blur(${18 * p}px)`,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: `0 ${inset.left + 20 * s}px`,
        opacity: p,
      }}
    >
      {eyebrow ? (
        <div style={{ fontFamily: font.sans, fontWeight: 700, fontSize: type.label * s, color: color.lilac, letterSpacing: 3 * s, textTransform: "uppercase" }}>
          {eyebrow}
        </div>
      ) : null}
      <div
        style={{
          fontFamily: font.sans,
          fontWeight: 800,
          fontSize: 104 * s,
          lineHeight: 1.04,
          color: color.white,
          marginTop: 16 * s,
          transform: `translateY(${interpolate(p, [0, 1], [30 * s, 0])}px)`,
        }}
      >
        {title}
      </div>
      <div style={{ marginTop: 36 * s, width: 160 * s * p, height: 12 * s, borderRadius: radius.pill, background: gradient.brand }} />
    </div>
  );
};

/** Quote card for testimonials. */
export const QuoteCard: React.FC<{ quote: string; author: string; school?: string; logo?: string }> = ({ quote, author, school, logo }) => {
  const p = useInOut({ config: motion.springSoft });
  const { s, inset } = useLayout();
  return (
    <div
      style={{
        position: "absolute",
        top: inset.top,
        left: inset.left,
        right: inset.right,
        background: color.white,
        borderRadius: radius.lg * s,
        padding: `${36 * s}px ${44 * s}px`,
        boxShadow: shadow.card,
        opacity: p,
        transform: `translateY(${interpolate(p, [0, 1], [-30 * s, 0])}px)`,
      }}
    >
      <div style={{ fontFamily: font.sans, fontWeight: 900, fontSize: 120 * s, lineHeight: 0.6, color: color.primary, height: 50 * s }}>“</div>
      <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 56 * s, lineHeight: 1.15, color: color.ink }}>{quote}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 20 * s, marginTop: 26 * s }}>
        {logo ? <Img src={staticFile(logo)} style={{ height: 70 * s, borderRadius: radius.sm * s }} /> : null}
        <div>
          <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 36 * s, color: color.ink }}>{author}</div>
          {school ? <div style={{ fontFamily: font.sans, fontWeight: 500, fontSize: 30 * s, color: color.inkMuted }}>{school}</div> : null}
        </div>
      </div>
    </div>
  );
};
