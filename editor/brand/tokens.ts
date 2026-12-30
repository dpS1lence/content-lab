/**
 * Video design tokens. Source of truth for every video.
 * Colors and the brand line come from the workspace (<workspace>/brand/theme.json, merged over
 * theme.defaults.json into the generated theme.json on every start). Everything else lives here.
 * Never hard-code a color, size or timing in a component: add a token here.
 */
import theme from "./theme.json";

export const color = theme.color;

/** A theme color with transparency: alpha(color.primary, 0.4) → "rgba(140,82,254,0.4)". */
export const alpha = (hex: string, a: number) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

export const gradient = {
  brand: `linear-gradient(135deg, ${color.primaryLight} 0%, ${color.primary} 45%, ${color.indigo} 100%)`,
  scrimBottom: "linear-gradient(to top, rgba(15,23,42,0.75) 0%, rgba(15,23,42,0) 100%)",
  scrimTop: "linear-gradient(to bottom, rgba(15,23,42,0.55) 0%, rgba(15,23,42,0) 100%)",
  /** Behind white captions on the light brand stage: a soft brand-ink fade, not a grey band. */
  scrimStage: `linear-gradient(to top, ${alpha(color.deep, 0.62)} 0%, ${alpha(color.deep, 0.35)} 45%, ${alpha(color.deep, 0)} 100%)`,
  /** Deep brand night: the stage behind offer cards (white cards and white captions both read on it). */
  night: `radial-gradient(900px 700px at 20% 10%, ${color.primaryLight}88 0%, transparent 65%), radial-gradient(800px 800px at 100% 60%, ${color.azure}55 0%, transparent 65%), linear-gradient(165deg, ${color.deep} 0%, ${color.indigo} 55%, ${color.deepest} 100%)`,
} as const;

/** Confetti colors for celebratory moments (price reveal). */
export const confetti = [color.primaryLight, color.lilac, color.success, color.star, color.azure, color.white] as const;

/** Font family names; loaded in brand/fonts.ts. All support Cyrillic. */
export const font = {
  sans: "Inter",
  display: "Rubik",
  hand: "Marck Script",
} as const;

/** Sizes in px for a 1080-wide frame. Use `scaleFor(width)` for other widths. */
export const type = {
  caption: 72,
  captionLarge: 104,
  hook: 88,
  title: 120,
  body: 44,
  label: 34,
  hand: 64,
} as const;

export const space = { xs: 8, sm: 16, md: 24, lg: 40, xl: 64, xxl: 96 } as const;
export const radius = { sm: 12, md: 20, lg: 32, pill: 999 } as const;

export const shadow = {
  text: "0 4px 18px rgba(0,0,0,0.45)",
  card: "0 18px 50px rgba(15,23,42,0.35)",
} as const;

/** Motion: spring configs and durations (frames at 30fps). */
export const motion = {
  fps: 30,
  springSnappy: { damping: 14, stiffness: 180, mass: 0.6 },
  springSoft: { damping: 200 },
  enterFrames: 8,
  exitFrames: 6,
  wordPopFrames: 5,
} as const;

/**
 * Blooper moment (src/ds/Blooper.tsx): the frame freezes, punches in a little, loses some color and a red
 * tape label slams across it. Times in frames at 30 fps.
 */
export const blooper = {
  tape: color.danger,
  ink: color.white,
  /** Tape tilt (deg) and how far it overshoots when it slams in (scale at frame 0). */
  tiltDeg: -7,
  slamFrom: 1.7,
  spring: { damping: 12, stiffness: 260, mass: 0.6 },
  /** Freeze: punch-in scale reached over punchFrames, and the saturation it fades to. */
  punch: 1.1,
  punchFrames: 5,
  saturation: 0.55,
  vignette: "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45) 100%)",
  /** Vertical center of the tape as a fraction of the frame: across the chest, under the face (eyeLine ≈ 0.27) and above the captions. */
  y: 0.5,
  exitFrames: 6,
} as const;

/**
 * Premium elements (Higgsfield-generated objects popping in over footage; src/ds/Element.tsx).
 * Sizes in px at 1080 wide, times in frames at 30 fps.
 */
export const element = {
  /** Spring with a confident overshoot: lands, settles, never wobbles. */
  springPop: { damping: 11, stiffness: 170, mass: 0.8 },
  springRise: { damping: 16, stiffness: 120, mass: 0.9 },
  /** Float while held: vertical bob (px) and its period (frames). */
  floatPx: 10,
  floatPeriod: 66,
  /** Max 3D tilt (deg) while floating, and the camera distance for perspective. */
  tiltDeg: 7,
  perspective: 1400,
  /** Glow behind the element. */
  glow: `radial-gradient(closest-side, ${color.primaryLight}aa 0%, ${color.primary}44 45%, transparent 100%)`,
  glowScale: 1.35,
  shadow: "drop-shadow(0 28px 40px rgba(15,23,42,0.45)) drop-shadow(0 6px 10px rgba(15,23,42,0.25))",
  /** Exit: scale down + blur over the last frames. */
  exitFrames: 7,
  exitBlurPx: 12,
  /** Glass card around an element with a label. */
  card: {
    pad: 28,
    gap: 26,
    labelSize: 46,
    subSize: 30,
    border: "1.5px solid rgba(255,255,255,0.35)",
    /** Dark glass, like the other overlays: reads on bright skies and white walls alike. */
    bg: "rgba(15,23,42,0.5)",
    blur: 26,
    shadow: "0 30px 60px rgba(15,23,42,0.35)",
    textShadow: "0 3px 14px rgba(15,23,42,0.45)",
  },
  /** TikTok-style follow avatar (element with `follow`): round profile picture, follow badge tapped + → ✓. */
  follow: {
    /** TikTok's own follow-button red. */
    badge: "#FE2C55",
    /** White ring around the avatar and badge, as a fraction of the avatar size. */
    ring: 0.045,
    /** Badge diameter as a fraction of the avatar size; it overlaps the avatar's bottom edge by half. */
    badgeSize: 0.38,
    /** Frames: touch dot lands before the tap, press, morph + → ✓, then the badge leaves. */
    touchLead: 5,
    press: 3,
    morph: 5,
    leaveAfter: 16,
    leave: 6,
  },
  /** Face size (fraction of frame height) a "tight" framing aims for when the face is tracked. */
  tightFace: 0.3,
  /** Auto placement: keep this far (frame fraction) from the face box. */
  faceClear: 0.04,
} as const;

/**
 * Number graphics (src/ds/Numbers.tsx): a count-up, bars or a line that draws itself, on a glass card beside the
 * speaker. Sizes in px at 1080 wide, times in frames at 30 fps.
 */
export const numbers = {
  /** Card width per kind (`props.size` overrides it). */
  width: { counter: 470, bars: 580, line: 580 },
  pad: 34,
  value: 128,
  tipValue: 72,
  /** Read on a phone at arm's length: never below ~40 px. */
  title: 44,
  label: 42,
  barHeight: 30,
  barGap: 26,
  plotHeight: 210,
  stroke: 9,
  /** The numbers start once the card has landed, and are read for at least `hold` before it leaves. */
  startAt: 7,
  hold: 24,
  /** Count / draw length: a share of the time on screen, never longer than `maxRun`. */
  run: 0.5,
  maxRun: 45,
  stagger: 5,
  /** The value's bump when it lands. */
  landScale: 1.09,
  landFrames: 9,
  exitFrames: 7,
  /** Darker than the element card: thin lines and small labels have to read over a white wall. */
  bg: "rgba(15,23,42,0.64)",
  track: "rgba(255,255,255,0.16)",
} as const;

/** Frame formats the lab exports. */
export const formats = {
  vertical: { width: 1080, height: 1920 }, // Reels / TikTok / Shorts
  site: { width: 1070, height: 1424 }, // website video slots (3:4)
  square: { width: 1080, height: 1080 },
  horizontal: { width: 1920, height: 1080 }, // YouTube, websites (16:9)
} as const;

/**
 * Areas lost on a 1080x1920 frame, across platforms and phones. Keep text and key visuals inside the
 * frame minus these insets.
 *  - top 310: Instagram/Facebook show Reels in the feed as a 4:5 center crop (285 px off top and bottom)
 *  - bottom 420: TikTok/Reels caption + buttons (stricter than the 4:5 crop)
 *  - left 100 / right 140: phones with other aspect ratios trim the sides; the right also has the like/share rail
 */
export const safeZone = { top: 310, bottom: 420, left: 100, right: 140 } as const;

/** Instagram/Facebook feed preview of a vertical video: the 4:5 center crop (for checks and guides). */
export const feedCrop = { aspect: 4 / 5 } as const;

/**
 * Vertical zones (1080-wide units). Captions own the band above the bottom safe inset, sized for
 * `captionLines` lines; anything else placed low (name cards, labels) must stay `zoneGap` above it.
 */
export const zones = { captionLines: 2, captionPad: 24, zoneGap: 64 } as const;

export const brand = theme.brand;
/** "The old way" app icons for the explainer (paths under public/). */
export const logos = theme.logos;

/** Design unit: sizes are authored for a 1080-px short side, so captions and graphics keep their size in any frame. */
export const unit = (width: number, height: number) => Math.min(width, height) / 1080;

/** House caption style (picked by the user; a project can override it). */
export const captionStyle = theme.captionStyle as "pill" | "pop" | "box";
