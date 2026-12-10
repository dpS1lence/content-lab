/**
 * Explainer: a story drawn while someone tells it (overlays.explainers).
 *
 * One object travels through the whole story. Most of the time it sits ON the footage, in the empty space beside the
 * speaker; only for the detailed beat does the speaker shrink into a circle at the top while the object takes the
 * screen. The footage itself is clipped (BubbleWrap), so jump cuts keep playing inside the circle.
 *
 *  BubbleWrap        wraps the footage layer: full frame → circle at the top (and back) at the window edges.
 *  BubbleRing        the white ring + shadow around the circle (drawn above the footage).
 *  ExplainerStage    the light brand stage behind the big beat, with a scrim for the white captions.
 *  NotebookJourney   notebook beside the speaker → opens → fills the screen (names, date, attendance written by a
 *                    pencil) → back beside the speaker → flips into a phone with the same list in the product app.
 *  LogoPops          app logos that pop around the speaker (Excel, Viber, a notebook), shake on a cue, fly out.
 *
 * Cue times in props are ms from the start of the scene, so ripple edits that move the scene keep them in sync.
 */
import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { t } from "../../brand/i18n";
import { alpha, brand, color, font, gradient, logos, safeZone } from "../../brand/tokens";
import { unit } from "../../brand/tokens";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const ease = Easing.inOut(Easing.cubic);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type Face = { x: number; y: number; r: number };
export type BubbleWindow = { atMs: number; durationMs: number; face?: Face };
/** Where the circle sits (fractions of width/height; r of width). */
// The circle sits just under the top safe inset, so the 4:5 feed crop never cuts it.
const TARGET_R = 0.15;
const TARGET = { x: 0.5, y: (safeZone.top + TARGET_R * 1080 + 4) / 1920, r: TARGET_R };
const DEFAULT_FACE: Face = { x: 0.53, y: 0.24, r: 0.3 };
const IN_FRAMES = 14;
const OUT_FRAMES = 12;

/** 0 = full frame, 1 = in the circle. */
const bubbleProgress = (frame: number, fps: number, windows: BubbleWindow[]) => {
  for (const w of windows) {
    const a = Math.round((w.atMs / 1000) * fps);
    const b = Math.round(((w.atMs + w.durationMs) / 1000) * fps);
    if (frame < a || frame >= b) continue;
    const p = Math.min(interpolate(frame, [a, a + IN_FRAMES], [0, 1], clamp), interpolate(frame, [b - OUT_FRAMES, b], [1, 0], clamp));
    return { p: ease(p), face: w.face ?? DEFAULT_FACE };
  }
  return { p: 0, face: DEFAULT_FACE };
};

const geometry = (p: number, face: Face, W: number, H: number) => {
  const fx = face.x * W;
  const fy = face.y * H;
  const fr = face.r * W;
  const tr = TARGET.r * W;
  const scale = 1 + (tr / fr - 1) * p;
  const cx = fx + (TARGET.x * W - fx) * p;
  const cy = fy + (TARGET.y * H - fy) * p;
  // The circle closes ahead of the move, so the picture reads as a circle early in the transition.
  const pr = Math.min(1, p * 1.8);
  const R = fr + (Math.hypot(W, H) / 2 - fr) * (1 - pr);
  return { fx, fy, fr, scale, cx, cy, R };
};

export const BubbleWrap: React.FC<{ windows: BubbleWindow[]; children: React.ReactNode }> = ({ windows, children }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const { p, face } = bubbleProgress(frame, fps, windows);
  if (p <= 0) return <AbsoluteFill>{children}</AbsoluteFill>;
  const g = geometry(p, face, W, H);
  return (
    <AbsoluteFill
      style={{
        transformOrigin: "0 0",
        transform: `translate(${g.cx - g.fx * g.scale}px, ${g.cy - g.fy * g.scale}px) scale(${g.scale})`,
        clipPath: `circle(${g.R}px at ${g.fx}px ${g.fy}px)`,
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export const BubbleRing: React.FC<{ windows: BubbleWindow[] }> = ({ windows }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const { p, face } = bubbleProgress(frame, fps, windows);
  if (p <= 0.4) return null;
  const g = geometry(p, face, W, H);
  const r = g.fr * g.scale;
  const s = unit(W, H);
  return (
    <div
      style={{
        position: "absolute",
        left: g.cx - r,
        top: g.cy - r,
        width: 2 * r,
        height: 2 * r,
        borderRadius: "50%",
        border: `${9 * s}px solid ${color.white}`,
        boxShadow: `0 ${18 * s}px ${50 * s}px ${alpha(color.deep, 0.32)}, 0 0 0 ${3 * s}px ${alpha(color.primary, 0.4)}`,
        boxSizing: "border-box",
        opacity: interpolate(p, [0.4, 0.8], [0, 1], clamp),
      }}
    />
  );
};

/** The light stage behind the big beat (it only shows where the footage is clipped away). */
export const ExplainerStage: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, width: W } = useVideoConfig();
  const s = unit(W, useVideoConfig().height);
  const t = frame / fps;
  const blob = (c: string, x: number, y: number, size: number, ph: number) => (
    <div
      style={{
        position: "absolute",
        left: `${x + Math.sin(t * 0.5 + ph) * 5}%`,
        top: `${y + Math.cos(t * 0.4 + ph) * 4}%`,
        width: size * s,
        height: size * s,
        marginLeft: (-size * s) / 2,
        marginTop: (-size * s) / 2,
        borderRadius: "50%",
        background: c,
        filter: `blur(${110 * s}px)`,
        opacity: 0.5,
      }}
    />
  );
  const dots = "linear-gradient(to bottom, transparent 22%, black 40%, black 62%, transparent 76%)";
  return (
    <AbsoluteFill style={{ background: `linear-gradient(175deg, #ffffff 0%, ${color.surfaceTint} 50%, #e3d7ff 100%)`, overflow: "hidden" }}>
      {blob("#b693ff", 12, 34, 620, 0)}
      {blob("#8fc1ff", 92, 52, 560, 2)}
      {blob("#ffc2e4", 60, 20, 420, 4)}
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${alpha(color.primaryDark, 0.16)} ${2 * s}px, transparent ${2.6 * s}px)`, backgroundSize: `${46 * s}px ${46 * s}px`, maskImage: dots, WebkitMaskImage: dots }} />
      <AbsoluteFill style={{ background: `linear-gradient(to top, ${alpha(color.deep, 0.82)} 0%, ${alpha(color.deep, 0.6)} 38%, ${alpha(color.deep, 0)} 100%)`, top: "58%" }} />
    </AbsoluteFill>
  );
};

// ---------- the notebook journey ----------

export type JourneyCues = {
  /** ms from scene start */
  show: number;
  open: number;
  toCenter: number;
  names: number[];
  date: number;
  present: number;
  absent: number;
  toSlot: number;
  morph: number;
  phone: number;
};

const NAMES = [t("Anna"), t("Maya"), t("Lena")];
const INK = "#2443b8";
const PEN_RED = "#d8403d";

// Design space: 1080 wide. The object is authored at "center" size and scaled down in the slot beside the speaker.
// Beside the speaker at chest height (below the face, so a lean forward never runs into it), inside what
// tall phones and the feed crop still show.
const SLOT = { x: 850, y: 930, scale: 0.36 };
const CENTER = { x: 540, y: 965, scale: 1.1 };
const PAGE = { w: 680, h: 545, head: 132, row: 122, nameX: 132, markX: 548 };
const PHONE = { w: 610, h: 1250 };

type SpringCfg = { damping: number; stiffness: number; mass: number };

const useCue = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const fr = (ms: number) => (ms / 1000) * fps;
  const at = (ms: number | undefined, config: SpringCfg = { damping: 13, stiffness: 190, mass: 0.7 }) => (ms === undefined ? 0 : spring({ frame: frame - Math.round(fr(ms)), fps, config }));
  const lin = (ms: number | undefined, durMs: number) => (ms === undefined ? 0 : interpolate(frame, [fr(ms), fr(ms + durMs)], [0, 1], clamp));
  return { frame, fps, at, lin };
};

/** Handwriting that writes itself left to right (soft leading edge, like ink catching up with the pencil). */
const Written: React.FC<{ text: string; p: number; size: number; colorInk?: string; style?: React.CSSProperties }> = ({ text, p, size, colorInk = INK, style }) => {
  const edge = p * 112 - 6;
  const mask = `linear-gradient(to right, black ${edge}%, transparent ${edge + 6}%)`;
  return (
    <div style={{ fontFamily: font.hand, fontSize: size, color: colorInk, lineHeight: 1.1, whiteSpace: "nowrap", padding: "0.1em 0.15em", margin: "-0.1em -0.15em", maskImage: mask, WebkitMaskImage: mask, ...style }}>
      {text}
    </div>
  );
};

/** A pen stroke that draws itself. */
const Stroke: React.FC<{ d: string; len: number; p: number; colorInk: string; width?: number; w: number; h: number; style?: React.CSSProperties }> = ({ d, len, p, colorInk, width = 7, w, h, style }) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", overflow: "visible", ...style }}>
    <path d={d} fill="none" stroke={colorInk} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={len * (1 - p)} />
  </svg>
);

const PaperGrain: React.FC = () => (
  <svg style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0.09, mixBlendMode: "multiply" }}>
    <filter id="ex-grain">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" />
      <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.3  0 0 0 0 0.2  0 0 0 0.9 0" />
    </filter>
    <rect width="100%" height="100%" filter="url(#ex-grain)" />
  </svg>
);

type WriteEvent = { from: number; dur: number; x0: number; y0: number; x1: number; y1: number };

/** Pencil tip position: on the current stroke, or gliding to the next one. */
const pencilAt = (ms: number, events: WriteEvent[]) => {
  let prev: WriteEvent | undefined;
  for (const e of events) {
    if (ms < e.from) {
      if (!prev) return { x: e.x0, y: e.y0, writing: false };
      const glide = Math.min(320, e.from - (prev.from + prev.dur));
      const t = ease(interpolate(ms, [e.from - glide, e.from], [0, 1], clamp));
      return { x: lerp(prev.x1, e.x0, t), y: lerp(prev.y1, e.y0, t) - Math.sin(t * Math.PI) * 26, writing: false };
    }
    if (ms <= e.from + e.dur) {
      const t = (ms - e.from) / e.dur;
      return { x: lerp(e.x0, e.x1, t), y: lerp(e.y0, e.y1, t), writing: true };
    }
    prev = e;
  }
  return prev ? { x: prev.x1, y: prev.y1, writing: false } : { x: 0, y: 0, writing: false };
};

const Page: React.FC<{ cues: JourneyCues; big: number }> = ({ cues, big }) => {
  const { lin, at, frame, fps } = useCue();
  const ms = (frame / fps) * 1000;
  const headAt = cues.open + 150;
  const rowTop = (i: number) => PAGE.head + i * PAGE.row;
  const nameW = (n: string) => n.length * 36;
  const events: WriteEvent[] = [
    ...NAMES.map((n, i) => ({ from: cues.names[i], dur: 560, x0: PAGE.nameX, y0: rowTop(i) + 88, x1: PAGE.nameX + nameW(n), y1: rowTop(i) + 88 })),
    { from: cues.date, dur: 420, x0: PAGE.markX - 20, y0: 92, x1: PAGE.markX + 90, y1: 92 },
    { from: cues.present, dur: 260, x0: PAGE.markX, y0: rowTop(0) + 70, x1: PAGE.markX + 52, y1: rowTop(0) + 50 },
    { from: cues.present + 330, dur: 260, x0: PAGE.markX, y0: rowTop(1) + 70, x1: PAGE.markX + 52, y1: rowTop(1) + 50 },
    { from: cues.absent, dur: 320, x0: PAGE.markX, y0: rowTop(2) + 44, x1: PAGE.markX + 46, y1: rowTop(2) + 90 },
  ];
  const tip = pencilAt(ms, events);
  const pencilIn = at(cues.names[0] - 320, { damping: 15, stiffness: 160, mass: 0.8 });
  const pencilOut = lin(cues.absent + 520, 300);
  const pencilSize = 190;
  const wiggle = tip.writing ? Math.sin(frame * 2.1) * 5 : 0;

  return (
    <div style={{ position: "absolute", left: -PAGE.w / 2, top: -PAGE.h / 2, width: PAGE.w, height: PAGE.h }}>
      {/* the pages underneath */}
      <div style={{ position: "absolute", inset: 0, background: "#efe9d8", borderRadius: 14, transform: "rotate(2.4deg) translate(10px, 12px)", boxShadow: "0 30px 70px rgba(40,20,110,0.28)" }} />
      <div style={{ position: "absolute", inset: 0, background: "#f7f2e3", borderRadius: 14, transform: "rotate(-1.3deg) translate(-4px, 6px)", boxShadow: "0 8px 20px rgba(40,20,110,0.12)" }} />
      {/* the page */}
      <div style={{ position: "absolute", inset: 0, borderRadius: 14, background: "linear-gradient(160deg, #fffef8 0%, #fdf9ea 100%)", boxShadow: "0 10px 26px rgba(40,20,110,0.16)", overflow: "hidden" }}>
        <PaperGrain />
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} style={{ position: "absolute", left: 0, right: 0, top: PAGE.head + i * PAGE.row - 2, height: 2.5, background: "rgba(70,110,215,0.3)" }} />
        ))}
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 100, width: 2.5, background: "rgba(216,64,61,0.5)" }} />
        <div style={{ position: "absolute", top: 0, bottom: 0, left: 107, width: 1.5, background: "rgba(216,64,61,0.3)" }} />
        {/* punched holes */}
        {[0.16, 0.5, 0.84].map((y) => (
          <div key={y} style={{ position: "absolute", left: 34, top: `${y * 100}%`, width: 30, height: 30, marginTop: -15, borderRadius: "50%", background: "#d9d2ea", boxShadow: "inset 0 4px 6px rgba(40,20,110,0.35)" }} />
        ))}
        {/* header: highlighter, title, date with a pen circle */}
        <div style={{ position: "absolute", left: PAGE.nameX - 12, top: 44, width: 330, height: 62, borderRadius: 8, background: "rgba(255,221,74,0.55)", transformOrigin: "0 50%", transform: `scaleX(${ease(lin(cues.toCenter + 260, 380))}) rotate(-1.2deg)` }} />
        <Written text={t("Attendance")} p={lin(headAt, 420)} size={66} style={{ position: "absolute", left: PAGE.nameX, top: 30 }} />
        <Written text="2.12" p={lin(cues.date, 420)} size={62} style={{ position: "absolute", left: PAGE.markX - 16, top: 34 }} />
        <Stroke d="M6 34 C 40 2, 132 2, 138 34 C 142 66, 20 70, 8 40 C 4 26, 40 10, 90 8" len={420} p={lin(cues.date + 380, 420)} colorInk={PEN_RED} width={4.5} w={146} h={72} style={{ left: PAGE.markX - 34, top: 32 }} />
        {/* rows */}
        {NAMES.map((name, i) => {
          const absent = i === NAMES.length - 1;
          const write = lin(cues.names[i], 560);
          const mark = absent ? lin(cues.absent, 320) : lin(cues.present + i * 330, 260);
          const pop = absent ? at(cues.absent + 240) : at(cues.present + i * 330 + 180);
          return (
            <div key={name} style={{ position: "absolute", left: 0, right: 0, top: rowTop(i), height: PAGE.row }}>
              <Written text={name} p={write} size={76} style={{ position: "absolute", left: PAGE.nameX, top: 26 }} />
              <div style={{ position: "absolute", left: PAGE.markX - 6, top: 30, width: 70, height: 70, transform: `scale(${1 + 0.18 * Math.sin(Math.min(1, pop) * Math.PI)})` }}>
                {absent ? (
                  <>
                    <Stroke d="M8 10 L56 60" len={72} p={Math.min(1, mark * 2)} colorInk={PEN_RED} w={64} h={70} />
                    <Stroke d="M56 10 L8 60" len={72} p={Math.max(0, mark * 2 - 1)} colorInk={PEN_RED} w={64} h={70} />
                  </>
                ) : (
                  <Stroke d="M6 38 L24 58 L60 8" len={92} p={mark} colorInk={INK} w={66} h={70} />
                )}
              </div>
            </div>
          );
        })}
      </div>
      {/* the pencil */}
      <Img
        src={staticFile("kit/emoji/pencil.png")}
        style={{
          position: "absolute",
          width: pencilSize,
          height: pencilSize,
          left: tip.x - pencilSize * 0.06,
          top: tip.y - pencilSize * 0.94 + wiggle,
          transform: `rotate(${wiggle * 0.5}deg) scale(${pencilIn * (1 - pencilOut)})`,
          transformOrigin: "6% 94%",
          opacity: big * (1 - pencilOut),
          filter: "drop-shadow(0 14px 14px rgba(40,20,110,0.3))",
        }}
      />
    </div>
  );
};

const AVATAR = ["linear-gradient(135deg,#ffb6d3,#ff8fb8)", "linear-gradient(135deg,#a8d4ff,#6fb1ff)", "linear-gradient(135deg,#cdb9ff,#a487ff)"];

const PhoneRow: React.FC<{ name: string; i: number; absent: boolean; p: number }> = ({ name, i, absent, p }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "0 30px", height: 138, borderRadius: 34, background: color.white, boxShadow: `0 8px 24px ${alpha(color.deep, 0.1)}`, opacity: Math.min(1, p * 1.5), transform: `translateY(${(1 - p) * 40}px) scale(${lerp(0.92, 1, p)})` }}>
    <div style={{ width: 84, height: 84, borderRadius: "50%", background: AVATAR[i], display: "flex", alignItems: "center", justifyContent: "center", fontFamily: font.sans, fontWeight: 800, fontSize: 40, color: color.white }}>{name[0]}</div>
    <div style={{ flex: 1 }}>
      <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 46, color: color.ink, letterSpacing: -0.5 }}>{name}</div>
      <div style={{ fontFamily: font.sans, fontWeight: 500, fontSize: 28, color: color.inkMuted, marginTop: 2 }}>{absent ? t("Absent") : t("Present")}</div>
    </div>
    <div style={{ width: 72, height: 72, borderRadius: "50%", background: absent ? color.danger : color.success, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 8px 18px ${absent ? "rgba(239,68,68,0.4)" : "rgba(16,185,129,0.4)"}` }}>
      <svg width="40" height="40" viewBox="0 0 40 40">
        <path d={absent ? "M11 11 L29 29 M29 11 L11 29" : "M9 21 L17 29 L32 12"} fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  </div>
);

const Phone: React.FC<{ cues: JourneyCues }> = ({ cues }) => {
  const { at, frame, fps } = useCue();
  const f0 = (cues.morph / 1000) * fps;
  const glare = interpolate(frame, [f0 + 14, f0 + 40], [-60, 160], clamp);
  return (
    <div style={{ position: "absolute", left: -PHONE.w / 2, top: -PHONE.h / 2, width: PHONE.w, height: PHONE.h, borderRadius: 104, background: "linear-gradient(145deg, #4a4e68 0%, #15172a 30%, #0b0c18 70%, #3a3e58 100%)", boxShadow: "0 50px 110px rgba(30,15,90,0.5), 0 14px 30px rgba(30,15,90,0.3), inset 0 0 0 3px rgba(255,255,255,0.16)" }}>
      {/* side buttons */}
      <div style={{ position: "absolute", left: -6, top: 250, width: 8, height: 90, borderRadius: 4, background: "#2a2d44" }} />
      <div style={{ position: "absolute", right: -6, top: 330, width: 8, height: 150, borderRadius: 4, background: "#2a2d44" }} />
      {/* screen */}
      <div style={{ position: "absolute", inset: 16, borderRadius: 90, background: `linear-gradient(180deg, #f6f1ff 0%, ${color.surfaceTint} 100%)`, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 0, height: 330, background: gradient.brand }} />
        <div style={{ position: "absolute", left: 50, top: 30, fontFamily: font.sans, fontWeight: 700, fontSize: 28, color: color.white }}>9:41</div>
        <div style={{ position: "absolute", left: "50%", top: 22, width: 170, height: 50, marginLeft: -85, borderRadius: 30, background: "#05060c" }} />
        <div style={{ position: "absolute", left: 40, right: 40, top: 112, display: "flex", alignItems: "center", gap: 16 }}>
          <Img src={staticFile("brand/logo-mark.png")} style={{ height: 58, filter: "brightness(0) invert(1)" }} />
          <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 40, color: color.white }}>{brand.name.toLowerCase()}</div>
        </div>
        <div style={{ position: "absolute", left: 40, right: 40, top: 200, display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ fontFamily: font.sans, fontWeight: 900, fontSize: 58, color: color.white, letterSpacing: -1 }}>{t("Attendance")}</div>
          <div style={{ fontFamily: font.sans, fontWeight: 700, fontSize: 28, color: color.primary, background: color.white, borderRadius: 999, padding: "8px 20px", marginBottom: 8 }}>{t("Dec 2")}</div>
        </div>
        <div style={{ position: "absolute", left: 28, right: 28, top: 372, display: "flex", flexDirection: "column", gap: 20 }}>
          {NAMES.map((n, i) => (
            <PhoneRow key={n} name={n} i={i} absent={i === NAMES.length - 1} p={at(cues.morph + 380 + i * 130, { damping: 14, stiffness: 150, mass: 0.7 })} />
          ))}
        </div>
        <div style={{ position: "absolute", left: "50%", bottom: 22, width: 200, height: 9, marginLeft: -100, borderRadius: 6, background: "rgba(15,23,42,0.35)" }} />
        {/* glare sweep */}
        <div style={{ position: "absolute", top: -100, bottom: -100, left: `${glare}%`, width: 150, background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.4), rgba(255,255,255,0))", transform: "rotate(18deg)" }} />
      </div>
    </div>
  );
};

/** Little radial ticks that burst out when something lands. */
const Burst: React.FC<{ p: number; r: number; colorTick?: string; n?: number }> = ({ p, r, colorTick = color.primary, n = 10 }) => {
  if (p <= 0 || p >= 1) return null;
  const e = Easing.out(Easing.cubic)(p);
  const d = lerp(r * 0.75, r * 1.25, e);
  return (
    <div style={{ position: "absolute", left: 0, top: 0 }}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} style={{ position: "absolute", left: -3, top: -d, width: 6, height: lerp(26, 4, e), borderRadius: 3, background: colorTick, opacity: 1 - e, transformOrigin: `3px ${d}px`, transform: `rotate(${(i / n) * 360}deg)` }} />
      ))}
    </div>
  );
};

export const NotebookJourney: React.FC<{ cues: JourneyCues }> = ({ cues }) => {
  const { at, lin, frame, fps } = useCue();
  const { width: W, durationInFrames: D } = useVideoConfig();
  const s = unit(W, useVideoConfig().height);
  const t = frame / fps;

  const pop = at(cues.show, { damping: 9, stiffness: 200, mass: 0.7 });
  const openS = at(cues.open, { damping: 12, stiffness: 150, mass: 0.8 });
  const openL = lin(cues.open, 260);
  // Out to the centre in one move; on the way back the object hugs the right edge first (x and size lead, y follows),
  // so it never crosses the speaker's face while the circle opens.
  const go = ease(lin(cues.toCenter, 560));
  const back = lin(cues.toSlot, 520);
  const lead = Easing.out(Easing.cubic)(Math.min(1, back * 2.4));
  const travel = go * (1 - ease(back));
  const travelX = go * (1 - lead);
  const flip = ease(lin(cues.morph, 620));
  const bump = at(cues.phone, { damping: 8, stiffness: 180, mass: 0.6 });
  const leave = interpolate(frame, [D - 10, D - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });

  const x = lerp(SLOT.x, CENTER.x, travelX);
  const y = lerp(SLOT.y, CENTER.y, travel) - Math.sin(travel * Math.PI) * 40;
  const phoneSlot = flip * (1 - travel);
  const scale = lerp(SLOT.scale, CENTER.scale, travelX) * (1 + 0.1 * Math.sin(Math.min(1, bump) * Math.PI));
  const float = Math.sin(t * 1.6) * 9 * (1 - travel * 0.6);
  const tiltY = lerp(-9, -5, travel) + Math.sin(t * 0.9) * 2.5;
  const tiltX = lerp(6, 4, travel) + Math.cos(t * 0.7) * 1.5;

  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: (x + leave * 500) * s,
          top: (y + float + phoneSlot * 40) * s,
          width: 0,
          height: 0,
          transform: `scale(${scale * s * (1 - leave * 0.3)})`,
          perspective: 1600,
        }}
      >
        <div style={{ position: "absolute", left: 0, top: 0, transformStyle: "preserve-3d", transform: `rotateX(${tiltX}deg) rotateY(${tiltY}deg) rotateZ(${lerp(4, -1.5, travel) * (1 - flip)}deg)` }}>
          {/* closed 3D notebook */}
          {openL < 1 ? (
            <div style={{ position: "absolute", left: 0, top: 0, opacity: 1 - openL, transform: `scale(${pop * (1 + openL * 0.25)}) rotate(${lerp(-22, -6, Math.min(1, pop)) + openL * 12}deg)` }}>
              <Img src={staticFile("kit/emoji/notebook.png")} style={{ position: "absolute", width: 620, height: 620, left: -310, top: -310, filter: "drop-shadow(0 40px 50px rgba(40,20,110,0.4))" }} />
            </div>
          ) : null}
          <Burst p={lin(cues.show + 60, 420)} r={330} />
          {/* page ⇄ phone (card flip) */}
          {openL > 0 ? (
            <div style={{ position: "absolute", left: 0, top: 0, transformStyle: "preserve-3d", transform: `scale(${lerp(0.5, 1, Math.min(1.1, openS))}) rotateY(${flip * 180}deg)` }}>
              <div style={{ position: "absolute", left: 0, top: 0, backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", opacity: Math.min(1, openL * 2) }}>
                <Page cues={cues} big={travel} />
              </div>
              <div style={{ position: "absolute", left: 0, top: 0, backfaceVisibility: "hidden", WebkitBackfaceVisibility: "hidden", transform: "rotateY(180deg)" }}>{flip > 0 ? <Phone cues={cues} /> : null}</div>
            </div>
          ) : null}
          <Burst p={lin(cues.morph + 420, 420)} r={520} colorTick={color.success} n={12} />
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ---------- small details around the speaker: logos, 3D stickers, taps, a cursor ----------

/**
 * One detail. Times are ms from the start of the graphic; x/y are frame fractions.
 *  logo     app logo on a white tile (excel | viber | notebook)
 *  file     a picture under public/ (e.g. "kit/emoji/laptop.png"), no tile
 *  kind     "tap" = touch ripples at the point; "cursor" = a pointer that slides in and clicks at `at`
 */
export type LogoItem = { logo?: "excel" | "viber" | "notebook"; file?: string; kind?: "tap" | "cursor"; at: number; out?: number; x: number; y: number; size?: number; tilt?: number; src?: string; taps?: number; /** ms between taps (default 330), to match the real finger. */ gap?: number };

/** "The old way" app icons (a spreadsheet, a chat app, a notebook); files set per workspace in brand/theme.json `logos`. */
const LOGO_FILE: Record<NonNullable<LogoItem["logo"]>, string> = logos;

/** Touch ripples: a dot and rings that spread from the point, `taps` times, `gap` ms apart. */
const TapRipple: React.FC<{ at: number; taps: number; size: number; gap?: number }> = ({ at, taps, size, gap = 330 }) => {
  const { lin } = useCue();
  return (
    <>
      {Array.from({ length: taps }, (_, k) => {
        const t0 = at + k * gap;
        return (
          <div key={k} style={{ position: "absolute", left: 0, top: 0 }}>
            {[0, 110].map((d, j) => {
              const p = lin(t0 + d, 520);
              if (p <= 0 || p >= 1) return null;
              const e = Easing.out(Easing.cubic)(p);
              const r = lerp(size * 0.12, size * (j ? 0.62 : 0.5), e);
              return <div key={j} style={{ position: "absolute", left: -r, top: -r, width: 2 * r, height: 2 * r, borderRadius: "50%", border: `${lerp(10, 3, e)}px solid ${color.white}`, boxShadow: `0 0 0 ${lerp(5, 1.5, e)}px ${color.primary}, 0 0 26px ${alpha(color.primary, 0.6)}`, boxSizing: "border-box", opacity: 1 - e }} />;
            })}
            {(() => {
              const p = lin(t0, 260);
              if (p <= 0 || p >= 1) return null;
              const r = size * 0.11 * (1 - p * 0.4);
              return <div style={{ position: "absolute", left: -r, top: -r, width: 2 * r, height: 2 * r, borderRadius: "50%", background: color.white, boxShadow: `0 0 0 5px ${color.primary}`, opacity: 1 - p }} />;
            })()}
            <Burst p={lin(t0 + 30, 380)} r={size * 0.5} colorTick={color.white} n={8} />
          </div>
        );
      })}
    </>
  );
};

/** A pointer that slides in, clicks at `at` (with ripples) and stays. */
const Cursor: React.FC<{ at: number; size: number; taps?: number }> = ({ at, size, taps = 2 }) => {
  const { at: sp, lin } = useCue();
  const arrive = sp(at - 420, { damping: 16, stiffness: 140, mass: 0.8 });
  const press = Math.sin(lin(at, 220) * Math.PI);
  return (
    <>
      <TapRipple at={at} taps={taps} size={size * 1.5} />
      <svg width={size} height={size} viewBox="0 0 100 100" style={{ position: "absolute", left: lerp(size * 2.2, 0, arrive), top: lerp(size * 1.6, 0, arrive), opacity: Math.min(1, arrive * 3), transform: `scale(${1 - press * 0.16})`, transformOrigin: "14% 8%", filter: "drop-shadow(0 12px 14px rgba(15,23,42,0.45))", overflow: "visible" }}>
        <path d="M14 8 L14 78 L33 61 L46 91 L59 85 L46 56 L72 56 Z" fill="#ffffff" stroke="#0f172a" strokeWidth="6" strokeLinejoin="round" />
      </svg>
    </>
  );
};

export const LogoPops: React.FC<{ items: LogoItem[]; shake?: number; outAt?: number }> = ({ items, shake, outAt }) => {
  const { at, lin, frame, fps } = useCue();
  const { width: W, height: H, durationInFrames: D } = useVideoConfig();
  const s = unit(W, H);
  const shakeT = shake === undefined ? -1 : frame - Math.round((shake / 1000) * fps);
  const wobble = shakeT >= 0 && shakeT < 16 ? Math.sin(shakeT * 1.9) * (1 - shakeT / 16) * 13 : 0;
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      {items.map((it, i) => {
        const dir = it.x < 0.5 ? -1 : 1;
        const outMs = it.out ?? outAt;
        if (it.kind) {
          const size = it.size ?? (it.kind === "cursor" ? 120 : 190);
          const gone = outMs === undefined ? interpolate(frame, [D - 7, D - 1], [0, 1], clamp) : lin(outMs, 200);
          return (
            <div key={i} style={{ position: "absolute", left: it.x * W, top: it.y * H, width: 0, height: 0, opacity: 1 - gone }}>
              <div style={{ position: "absolute", transform: `scale(${s})` }}>{it.kind === "tap" ? <TapRipple at={it.at} taps={it.taps ?? 2} size={size} gap={it.gap} /> : <Cursor at={it.at} size={size} taps={it.taps} />}</div>
            </div>
          );
        }
        const p = at(it.at, { damping: 9, stiffness: 230, mass: 0.6 });
        const tile = Boolean(it.logo);
        const size = (it.size ?? (tile ? 250 : 190)) * s;
        const float = Math.sin(((frame / fps) * Math.PI * 2) / 3 + i * 1.7) * 8 * s;
        // Logos fly off sideways together; stickers shrink away where they are.
        const f0 = outMs === undefined ? D - 8 : (outMs / 1000) * fps + (tile ? i * 2 : 0);
        const leave = interpolate(frame, [f0, f0 + (tile ? 10 : 7)], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
        const spin = lerp(dir * -40, 0, Math.min(1, p));
        const inner = it.logo === "viber" ? 0.86 : tile ? 0.7 : 1;
        const src = it.src ?? staticFile(it.logo ? LOGO_FILE[it.logo] : (it.file ?? ""));
        return (
          <div key={i} style={{ position: "absolute", left: it.x * W + (tile ? dir * leave * W * 0.75 : 0), top: it.y * H + float + (tile ? leave * 140 * s : 0), width: 0, height: 0 }}>
            <div style={{ position: "absolute", transform: `scale(${s})` }}>
              <Burst p={lin(it.at + 40, 380)} r={(it.size ?? (tile ? 250 : 190)) * 0.72} colorTick={color.white} n={9} />
            </div>
            <div
              style={{
                position: "absolute",
                left: -size / 2,
                top: -size / 2,
                width: size,
                height: size,
                borderRadius: size * 0.24,
                background: tile ? "linear-gradient(160deg, #ffffff 0%, #f1ecff 100%)" : undefined,
                boxShadow: tile ? `0 ${22 * s}px ${50 * s}px rgba(15,23,42,0.34), 0 ${4 * s}px ${10 * s}px rgba(15,23,42,0.18), inset 0 0 0 ${2 * s}px rgba(255,255,255,0.9)` : undefined,
                filter: tile ? undefined : `drop-shadow(0 ${16 * s}px ${20 * s}px rgba(15,23,42,0.38))`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transform: `scale(${p * (tile ? 1 : 1 - leave)}) rotate(${(it.tilt ?? 0) + spin + wobble + (tile ? dir * leave * 30 : 0)}deg)`,
                opacity: Math.min(1, p * 2.5) * (1 - leave * (tile ? 0.5 : 1)),
              }}
            >
              <Img src={src} style={{ width: size * inner, height: size * inner, objectFit: "contain" }} />
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
};
