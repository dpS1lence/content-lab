/**
 * Devices scene: the product app on a laptop, a tablet and a phone, all in sync, while the
 * speaker stays on screen in a circle (picture-in-picture) so the testimonial keeps its face.
 * Devices pop in one after another; at `syncMs` the same payment toast lands on all three.
 * Lives inside a <Sequence>; the speaker's audio keeps playing from the footage underneath.
 * Everything stays inside the cross-platform safe zone and above the caption band.
 */
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { t } from "../../brand/i18n";
import { color, font, gradient, motion, radius } from "../../brand/tokens";
import { useLayout } from "./layout";
import { Logo } from "./Logo";
import { BrandBackground } from "./Scenes";

/** Real app screenshots (public/brand/screens). A scene picks one set; repeat scenes use another for variety. */
export const SCREEN_SETS = {
  calendar: { laptop: "brand/screens/desktop-calendar.webp", tablet: "brand/screens/mobile-calendar.webp", phone: "brand/screens/mobile-finance.webp" },
  finance: { laptop: "brand/screens/desktop-finance.webp", tablet: "brand/screens/mobile-users.webp", phone: "brand/screens/mobile-calendar.webp" },
} as const;
export type ScreenSet = keyof typeof SCREEN_SETS;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const Toast: React.FC<{ text: string; size: number; p: number; pulse: number }> = ({ text, size, p, pulse }) => (
  <div
    style={{
      position: "absolute",
      left: "50%",
      top: "18%",
      transform: `translate(-50%, -50%) scale(${interpolate(p, [0, 1], [0.5, 1]) * pulse})`,
      opacity: Math.min(1, p * 2),
      background: "#dcfce7",
      color: "#15803d",
      fontFamily: font.sans,
      fontWeight: 700,
      fontSize: size,
      padding: `${size * 0.45}px ${size * 0.9}px`,
      borderRadius: radius.pill,
      whiteSpace: "nowrap",
      boxShadow: "0 8px 24px rgba(16,185,129,0.35)",
    }}
  >
    {text}
  </div>
);

const Label: React.FC<{ text: string; s: number; p: number }> = ({ text, s, p }) => (
  <div
    style={{
      position: "absolute",
      left: "50%",
      bottom: 0,
      transform: `translate(-50%, 50%)`,
      opacity: p,
      background: "rgba(255,255,255,0.92)",
      color: color.ink,
      fontFamily: font.sans,
      fontWeight: 700,
      fontSize: 28 * s,
      padding: `${8 * s}px ${20 * s}px`,
      borderRadius: radius.pill,
      boxShadow: "0 8px 20px rgba(10,6,40,0.3)",
      whiteSpace: "nowrap",
    }}
  >
    {text}
  </div>
);

export const DevicesScene: React.FC<{
  /** The speaker's video, muted (her audio plays from the footage underneath). Omit for a pure motion scene. */
  pip?: React.ReactNode;
  syncMs: number;
  /** Toast that lands on all three screens at syncMs; empty = none. */
  toast: string;
  screens?: ScreenSet;
  /** Optional intro beside the speaker circle: the brand logo + one line saying what it is. */
  tagline?: string;
  labels?: [string, string, string];
  /** Extra space (1080-wide units) kept free above the laptop, e.g. for a headline. */
  topGap?: number;
}> = ({ pip, syncMs, toast, screens = "calendar", tagline, labels = [t("Computer"), t("Tablet"), t("Phone")], topGap = 0 }) => {
  const SCREENS = SCREEN_SETS[screens];
  const frame = useCurrentFrame();
  const { fps, width, durationInFrames } = useVideoConfig();
  const { s, inset, aboveCaptions, height } = useLayout();
  const pop = (delay: number) => spring({ frame: frame - delay, fps, config: { damping: 13, stiffness: 150, mass: 0.7 } });
  const bgIn = interpolate(frame, [0, 6], [0, 1], clamp);
  const out = interpolate(frame, [durationInFrames - 6, durationInFrames], [1, 0], clamp);
  const lap = pop(2);
  const tab = pop(8);
  const pho = pop(14);
  const syncF = Math.round((syncMs / 1000) * fps);
  const sync = spring({ frame: frame - syncF, fps, config: motion.springSnappy });
  const pulse = 1 + 0.08 * Math.sin(interpolate(frame, [syncF, syncF + 15], [0, Math.PI], clamp));
  const pipIn = spring({ frame, fps, config: { damping: 16, stiffness: 140 } });
  const head = spring({ frame: frame - 3, fps, config: motion.springSnappy });

  // Layout (px at this frame size): laptop under the PiP, tablet bottom-left, phone bottom-right, all above the captions.
  const bottom = height - aboveCaptions; // y where the caption band's clearance starts
  const lapW = 760 * s;
  const lapScreenH = lapW * 0.47;
  const lapTop = inset.top + (300 + topGap) * s;
  const tabW = 272 * s;
  const tabH = tabW * 1.58;
  const phoW = 222 * s;
  const phoH = phoW * 2.05;
  const pipD = 250 * s;

  const device = (p: number, rot: number) => ({
    opacity: Math.min(1, p * 2),
    transform: `translateY(${interpolate(p, [0, 1], [90 * s, 0])}px) scale(${interpolate(p, [0, 1], [0.7, 1])}) rotate(${interpolate(p, [0, 1], [rot * 2, rot])}deg)`,
  });

  return (
    <AbsoluteFill style={{ opacity: Math.min(bgIn, out) }}>
      <BrandBackground />
      {tagline ? (
        <div
          style={{
            position: "absolute",
            left: inset.right,
            top: inset.top + 20 * s,
            width: width - 2 * inset.right - pipD - 30 * s,
            opacity: Math.min(1, head * 1.5),
            transform: `translateY(${interpolate(head, [0, 1], [30 * s, 0])}px)`,
          }}
        >
          <Logo height={56 * s} />
          <div style={{ marginTop: 18 * s, fontFamily: font.sans, fontWeight: 700, fontSize: 38 * s, lineHeight: 1.2, color: color.ink }}>{tagline}</div>
        </div>
      ) : null}

      {/* Laptop */}
      <div style={{ position: "absolute", left: (width - lapW) / 2, top: lapTop, width: lapW, ...device(lap, 0) }}>
        <div style={{ background: "#1f2433", borderRadius: 26 * s, padding: 14 * s, boxShadow: "0 30px 70px rgba(5,3,25,0.55)" }}>
          <div style={{ position: "relative", height: lapScreenH, borderRadius: 12 * s, overflow: "hidden", background: color.white }}>
            <Img src={staticFile(SCREENS.laptop)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "left top" }} />
            {toast ? <Toast text={toast} size={30 * s} p={sync} pulse={pulse} /> : null}
          </div>
        </div>
        <div style={{ height: 22 * s, margin: `0 ${-40 * s}px`, background: "linear-gradient(#d7dae3, #a9aebd)", borderRadius: `0 0 ${24 * s}px ${24 * s}px` }} />
        <Label text={labels[0]} s={s} p={lap} />
      </div>

      {/* Tablet */}
      <div style={{ position: "absolute", left: inset.right - 10 * s, top: bottom - tabH - 30 * s, width: tabW, ...device(tab, -4) }}>
        <div style={{ position: "relative", height: tabH, background: "#e7e9ef", borderRadius: 34 * s, padding: 12 * s, boxShadow: "0 26px 60px rgba(5,3,25,0.55)" }}>
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 24 * s, overflow: "hidden", background: color.white }}>
            <Img src={staticFile(SCREENS.tablet)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
            {toast ? <Toast text={toast} size={20 * s} p={sync} pulse={pulse} /> : null}
          </div>
          <Label text={labels[1]} s={s} p={tab} />
        </div>
      </div>

      {/* Phone */}
      <div style={{ position: "absolute", left: width - inset.right - phoW + 10 * s, top: bottom - phoH - 20 * s, width: phoW, ...device(pho, 4) }}>
        <div style={{ position: "relative", height: phoH, background: "#111827", borderRadius: 40 * s, padding: 9 * s, boxShadow: "0 26px 60px rgba(5,3,25,0.55)" }}>
          <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 32 * s, overflow: "hidden", background: color.white }}>
            <Img src={staticFile(SCREENS.phone)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "top" }} />
            {toast ? <Toast text={toast} size={17 * s} p={sync} pulse={pulse} /> : null}
          </div>
          <Label text={labels[2]} s={s} p={pho} />
        </div>
      </div>

      {/* Speaker, picture-in-picture */}
      {pip ? (
      <div
        style={{
          position: "absolute",
          left: width - inset.right - pipD,
          top: inset.top,
          width: pipD,
          height: pipD,
          borderRadius: "50%",
          overflow: "hidden",
          border: `${7 * s}px solid ${color.white}`,
          boxShadow: "0 18px 40px rgba(5,3,25,0.5)",
          transform: `scale(${pipIn})`,
        }}
      >
        {pip}
      </div>
      ) : null}

      {/* White captions stay readable at the bottom. */}
      <AbsoluteFill style={{ top: "auto", height: height - bottom + 80 * s, background: gradient.scrimStage }} />
    </AbsoluteFill>
  );
};
