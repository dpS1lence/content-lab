/** Full-frame building blocks: background, end card, phone frame, zoom, safe-zone guide. */
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { t } from "../../brand/i18n";
import { alpha, brand, color, font, gradient, motion, radius, shadow } from "../../brand/tokens";
import { Logo, LogoMark } from "./Logo";
import { useInOut, useLayout } from "./layout";

export const BrandBackground: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
  <AbsoluteFill
    style={{
      background: `radial-gradient(900px 700px at 15% 8%, ${color.primaryLight}cc 0%, transparent 70%), radial-gradient(800px 700px at 95% 20%, ${color.azure}66 0%, transparent 70%), radial-gradient(900px 800px at 90% 100%, #f472b655 0%, transparent 70%), ${color.surfaceTint}`,
    }}
  >
    {children}
  </AbsoluteFill>
);

export const EndCard: React.FC<{ headline?: string; highlight?: string; cta?: string; url?: string }> = ({
  headline = brand.tagline,
  highlight = t("one click"),
  cta = brand.cta,
  url = brand.url,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { s } = useLayout();
  const a = spring({ frame, fps, config: motion.springSoft });
  const b = spring({ frame: frame - 8, fps, config: motion.springSnappy });
  const [pre, post] = highlight && headline.includes(highlight) ? headline.split(highlight) : [headline, ""];
  return (
    <BrandBackground>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 56 * s, opacity: a, transform: `translateY(${interpolate(a, [0, 1], [30 * s, 0])}px)` }}>
          <div style={{ background: color.white, borderRadius: radius.lg * s, padding: `${36 * s}px ${48 * s}px`, boxShadow: shadow.card }}>
            <Logo height={100 * s} />
          </div>
          <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 84 * s, lineHeight: 1.1, color: color.ink, textAlign: "center", maxWidth: 860 * s }}>
            {pre}
            {highlight && headline.includes(highlight) ? <span style={{ color: color.primary }}>{highlight}</span> : null}
            {post}
          </div>
          <div
            style={{
              transform: `scale(${b})`,
              background: gradient.brand,
              color: color.white,
              fontFamily: font.sans,
              fontWeight: 800,
              fontSize: 48 * s,
              padding: `${30 * s}px ${64 * s}px`,
              borderRadius: radius.pill,
              boxShadow: `0 18px 40px ${alpha(color.primary, 0.45)}`,
            }}
          >
            {cta} →
          </div>
          <div style={{ fontFamily: font.sans, fontWeight: 700, fontSize: 40 * s, color: color.inkMuted }}>{url}</div>
        </div>
      </AbsoluteFill>
    </BrandBackground>
  );
};

/** iPhone-style frame; children fill the screen (use objectFit cover). */
export const PhoneFrame: React.FC<{ children: React.ReactNode; widthPx?: number }> = ({ children, widthPx = 600 }) => {
  const { s } = useLayout();
  const p = useInOut({ config: motion.springSoft });
  const w = widthPx * s;
  const h = w * 2.08;
  const bezel = 22 * s;
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: 110 * s,
        background: color.ink,
        padding: bezel,
        boxShadow: "0 40px 90px rgba(15,23,42,0.45), inset 0 0 0 3px #334155",
        transform: `translateY(${interpolate(p, [0, 1], [80 * s, 0])}px)`,
        opacity: p,
      }}
    >
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 90 * s, overflow: "hidden", background: color.black }}>
        {children}
        <div style={{ position: "absolute", top: 22 * s, left: "50%", width: 200 * s, height: 58 * s, marginLeft: -100 * s, borderRadius: radius.pill, background: color.black }} />
      </div>
    </div>
  );
};

/** Smooth punch-in zoom on its children for the Sequence duration. */
export const Zoom: React.FC<{ scale: number; x: number; y: number; children: React.ReactNode }> = ({ scale, x, y, children }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const inP = spring({ frame, fps, config: motion.springSoft, durationInFrames: 12 });
  const outP = spring({ frame: frame - (durationInFrames - 12), fps, config: motion.springSoft, durationInFrames: 12 });
  const k = 1 + (scale - 1) * (inP - outP);
  return (
    <AbsoluteFill style={{ transform: `scale(${k})`, transformOrigin: `${x * 100}% ${y * 100}%` }}>{children}</AbsoluteFill>
  );
};

export const SafeZoneGuide: React.FC = () => {
  const { inset } = useLayout();
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div style={{ position: "absolute", ...inset, outline: "4px dashed rgba(255,0,0,0.8)" }} />
    </AbsoluteFill>
  );
};

/**
 * "app" ending: the product app scrolling in a phone, logo, one CTA, a reassurance line.
 * `screen` swaps the app for another picture (e.g. a profile screenshot, shown from the top, no scroll);
 * `logo: false` drops the logo; `big` makes the headline the main read.
 */
export const EndCardApp: React.FC<{ cta: string; sub?: string; url?: string; headline?: string; highlight?: string; screen?: string; logo?: boolean; big?: boolean }> = ({ cta, sub, url = brand.url, headline, highlight, screen, logo = true, big = false }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const { s, vertical, inset } = useLayout();
  const a = spring({ frame, fps, config: motion.springSoft });
  // Optional offer line above the phone (e.g. "−50% for all of 2027"); the highlighted part is drawn in the brand color.
  const headIn = spring({ frame: frame - 6, fps, config: motion.springSnappy });
  const [pre, post] = headline && highlight && headline.includes(highlight) ? headline.split(highlight) : [headline ?? "", ""];
  const phoneH = (headline ? (big ? 820 : 620) : 780) * s;
  // Long buttons shrink so tall phones (which trim the sides) never cut the pill.
  const ctaSize = cta.length > 22 ? 46 : 52;
  const phoneIn = spring({ frame: frame - 3, fps, config: { damping: 16, stiffness: 120 } });
  const ctaIn = spring({ frame: frame - 12, fps, config: motion.springSnappy });
  const scroll = screen ? 0 : interpolate(frame, [10, durationInFrames], [0, -26], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const pulse = 1 + 0.035 * Math.max(0, Math.sin((frame - 20) / 6));
  return (
    <BrandBackground>
      <AbsoluteFill style={{ alignItems: "center", paddingTop: vertical ? inset.top : 210 * s }}>
        {logo ? (
          <div style={{ opacity: a, transform: `translateY(${interpolate(a, [0, 1], [-20 * s, 0])}px)` }}>
            <Logo height={78 * s} />
          </div>
        ) : null}
        {headline ? (
          <div
            style={{
              marginTop: (logo ? 34 : 10) * s,
              fontFamily: font.display,
              fontWeight: 900,
              fontSize: (big ? 132 : 92) * s,
              lineHeight: big ? 1 : 1.05,
              letterSpacing: big ? "-0.01em" : undefined,
              color: color.ink,
              textAlign: "center",
              maxWidth: 900 * s,
              opacity: headIn,
              transform: `scale(${interpolate(headIn, [0, 1], [0.8, 1])})`,
            }}
          >
            {pre}
            {highlight && headline.includes(highlight) ? <span style={{ color: color.primary }}>{highlight}</span> : null}
            {post}
          </div>
        ) : null}
        <div
          style={{
            marginTop: 44 * s,
            width: (phoneH / 860) * 470,
            height: phoneH,
            borderRadius: 78 * s,
            background: color.ink,
            padding: 16 * s,
            boxShadow: "0 40px 90px rgba(15,23,42,0.35)",
            transform: `translateY(${interpolate(phoneIn, [0, 1], [140 * s, 0])}px) rotate(${interpolate(phoneIn, [0, 1], [6, -2])}deg)`,
            opacity: phoneIn,
          }}
        >
          <div style={{ width: "100%", height: "100%", borderRadius: 64 * s, overflow: "hidden", background: color.white }}>
            <Img src={screen ?? staticFile("brand/app-mobile.png")} style={{ width: "100%", transform: `translateY(${scroll}%)` }} />
          </div>
        </div>
        <div
          style={{
            marginTop: -70 * s,
            transform: `scale(${ctaIn * pulse})`,
            background: gradient.brand,
            color: color.white,
            fontFamily: font.sans,
            fontWeight: 800,
            fontSize: ctaSize * s,
            padding: `${30 * s}px ${(ctaSize === 52 ? 60 : 48) * s}px`,
            borderRadius: radius.pill,
            boxShadow: `0 18px 44px ${alpha(color.primary, 0.5)}`,
            whiteSpace: "nowrap",
          }}
        >
          {cta}
        </div>
        <div style={{ marginTop: 26 * s, fontFamily: font.sans, fontWeight: 700, fontSize: 36 * s, color: color.inkMuted, opacity: ctaIn, textAlign: "center" }}>
          {sub ? <div>{sub}</div> : null}
          <div style={{ color: color.primary, marginTop: 6 * s }}>{url}</div>
        </div>
      </AbsoluteFill>
    </BrandBackground>
  );
};

/** "overlay" ending: CTA card slides in at the top while the speaker finishes. */
export const CtaOverlay: React.FC<{ cta: string; sub?: string; url?: string }> = ({ cta, sub, url = brand.url }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { s, inset } = useLayout();
  const p = spring({ frame, fps, config: motion.springSnappy });
  return (
    <div
      style={{
        position: "absolute",
        top: inset.top,
        left: inset.left,
        right: inset.right,
        display: "flex",
        justifyContent: "center",
        transform: `translateY(${interpolate(p, [0, 1], [-60 * s, 0])}px)`,
        opacity: p,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 22 * s, background: color.white, borderRadius: radius.lg * s, padding: `${20 * s}px ${30 * s}px ${20 * s}px ${20 * s}px`, boxShadow: shadow.card }}>
        <div style={{ width: 96 * s, height: 96 * s, borderRadius: radius.md * s, background: color.surfaceTint, display: "grid", placeItems: "center" }}>
          <LogoMark size={70 * s} />
        </div>
        <div>
          <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 44 * s, color: color.ink, lineHeight: 1.1 }}>{cta}</div>
          <div style={{ fontFamily: font.sans, fontWeight: 600, fontSize: 30 * s, color: color.inkMuted, marginTop: 4 * s }}>
            {sub ? `${sub} · ` : ""}
            <span style={{ color: color.primary, fontWeight: 800 }}>{url}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
