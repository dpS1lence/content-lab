/**
 * Kinetic motion scenes: each one turns a line of the voice-over into a visual metaphor.
 * Every reveal is a ms offset from the scene start (`t`), resolved from spoken words by the lab
 * (src/lab/offer.ts sceneCues). All of them stay inside the cross-platform safe zone and above the
 * caption band, and enter/exit with their own transition.
 *
 *  FloodScene    "…drowning in messages and unpaid fees": the title sinks while notifications pile up
 *                from the bottom and bury the screen; unpaid invoices slam on top.
 *  LoadingScene  "…takes months?": a migration bar stuck at 3% while the ETA gets worse; on the turn it
 *                zips to 100% and the brand color floods out of it.
 *  TypeScene     big kinetic words slamming in, with an outlined marquee behind the accent word.
 *  CardsScene    a 3D deck of real app screens flying in and stacking back, one per spoken item.
 *  ReceiptScene  a till receipt printing line by line, a discount line, the total counting to zero, a stamp.
 *  CallScene     a form filling itself in, then an incoming call from the brand that gets answered.
 */
import { AbsoluteFill, Easing, Img, interpolate, random, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
// `t` is the scenes' cue-times prop here, so the translator is imported as `tr`.
import { t as tr } from "../../brand/i18n";
import { alpha, color, confetti, font, gradient, radius } from "../../brand/tokens";
import { useLayout } from "./layout";
import { Logo, LogoMark } from "./Logo";

/** Cue times in ms from the scene start; undefined = never. */
export type Cues = Record<string, number | undefined>;

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const SNAP = { damping: 12, stiffness: 200, mass: 0.6 };
const SLAM = { damping: 9, stiffness: 260, mass: 0.7 };
const SOFT = { damping: 20, stiffness: 120 };
const RED = color.danger;
const GREEN = color.success;

const useClock = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  const fr = (m: number) => Math.round((m / 1000) * fps);
  /** Spring 0→1 starting at `at` ms (0 before; 0 forever if undefined). */
  const sp = (at: number | undefined, cfg: object = SNAP, delayFrames = 0) =>
    at === undefined ? 0 : spring({ frame: frame - fr(at) - delayFrames, fps, config: cfg });
  /** Linear 0→1 over `dur` ms from `at`. */
  const lin = (at: number | undefined, dur: number, easing?: (x: number) => number) =>
    at === undefined ? 0 : interpolate(ms, [at, at + dur], [0, 1], { ...clamp, easing });
  /** Decaying camera shake that starts at `at`. */
  const shake = (at: number | undefined, amp: number, dur = 380) => {
    if (at === undefined || ms < at) return { x: 0, y: 0 };
    const k = interpolate(ms, [at, at + dur], [1, 0], clamp);
    return { x: Math.sin(frame * 2.9) * amp * k, y: Math.cos(frame * 3.7) * amp * 0.7 * k };
  };
  return { frame, fps, ms, fr, sp, lin, shake, durationInFrames };
};

/** Scene wrapper: an entrance and an exit of the scene's own kind (6 frames each). */
const Shell: React.FC<{ children: React.ReactNode; enter?: "zoom" | "drop" | "none"; exit?: "blur" | "up" | "none"; bg?: string }> = ({
  children,
  enter = "zoom",
  exit = "blur",
  bg,
}) => {
  const { frame, durationInFrames } = useClock();
  const { height } = useLayout();
  const i = interpolate(frame, [0, 6], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) });
  const o = interpolate(frame, [durationInFrames - 6, durationInFrames], [0, 1], { ...clamp, easing: Easing.in(Easing.cubic) });
  let transform = "";
  let filter = "";
  if (enter === "zoom") {
    transform += ` scale(${interpolate(i, [0, 1], [1.18, 1])})`;
    filter += ` blur(${(1 - i) * 14}px)`;
  }
  if (enter === "drop") transform += ` translateY(${(1 - i) * -height * 0.15}px)`;
  if (exit === "blur") {
    transform += ` scale(${1 + o * 0.12})`;
    filter += ` blur(${o * 16}px)`;
  }
  if (exit === "up") transform += ` translateY(${-o * height * 0.25}px)`;
  return (
    <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
      <AbsoluteFill style={{ transform: transform || undefined, filter: filter || undefined, opacity: exit === "none" ? 1 : 1 - o * 0.6 }}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
};

/** White captions stay readable: a soft brand-ink fade over the caption band. */
const CaptionScrim: React.FC<{ strong?: boolean }> = ({ strong }) => {
  const { s, aboveCaptions } = useLayout();
  return <AbsoluteFill style={{ top: "auto", height: aboveCaptions + 40 * s, background: strong ? gradient.scrimBottom : gradient.scrimStage }} />;
};

const INK_STAGE = `radial-gradient(900px 900px at 50% 30%, #2a1f5c 0%, ${color.ink} 65%)`;

// ───────────────────────────────── Flood ─────────────────────────────────

export const FloodScene: React.FC<{
  title: string;
  messages: { from: string; text: string }[];
  invoices: { name: string; amount: string }[];
  /** Spawn interval of the notification pile (ms). */
  everyMs: number;
  /** How many notifications pile up (messages are cycled). */
  count: number;
  t: Cues; // sink, messages, invoices
}> = ({ title, messages, invoices, everyMs, count, t }) => {
  const { ms, sp, frame, shake } = useClock();
  const { s, width, height, aboveCaptions, inset } = useLayout();
  const floor = height - aboveCaptions;
  const sink = t.sink === undefined ? 0 : interpolate(ms, [t.sink, t.sink + 2400], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const spawned = t.messages === undefined ? 0 : Math.max(0, Math.min(count, (ms - t.messages) / everyMs + 1));
  const rowH = 104 * s;
  const cardW = 800 * s;
  const sh = shake(t.invoices, 26 * s, 450);
  const badge = Math.min(99, Math.floor(spawned * 7));

  return (
    <Shell enter="none" exit="up" bg={INK_STAGE}>
      <AbsoluteFill style={{ transform: `translate(${sh.x}px, ${sh.y}px)` }}>
        {/* Title: fully visible on frame 1 (cover), then sinks under the pile */}
        <div
          style={{
            position: "absolute",
            left: inset.right,
            right: inset.right,
            top: height * 0.3,
            textAlign: "center",
            fontFamily: font.display,
            fontWeight: 900,
            fontSize: 190 * s,
            lineHeight: 1,
            color: color.white,
            letterSpacing: -3 * s,
            transform: `translateY(${sink * 420 * s}px) rotate(${sink * 6}deg)`,
            filter: `blur(${sink * 8}px)`,
            opacity: 1 - sink * 0.5,
          }}
        >
          {title.split(" ").map((word, w) => (
            // One line per word; letters bob independently but never break inside a word.
            <div key={w} style={{ whiteSpace: "nowrap" }}>
              {[...word].map((ch, i) => (
                <span key={i} style={{ display: "inline-block", transform: `translateY(${Math.sin(frame / 5 + i + w * 3) * 6 * s * (1 - sink)}px)`, color: ch === "?" ? color.lilac : undefined }}>
                  {ch}
                </span>
              ))}
            </div>
          ))}
        </div>

        {/* The pile: each new notification enters from below and pushes the stack up */}
        {Array.from({ length: Math.ceil(spawned) }, (_, i) => {
          const m = messages[i % messages.length];
          const k = Math.min(1, spawned - i); // this one's own entrance 0→1
          const above = spawned - i - 1; // how many arrived after it
          const y = floor - rowH - above * rowH * 0.9 + (1 - k) * 260 * s;
          const x = (width - cardW) / 2 + (random(`x${i}`) - 0.5) * 70 * s;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y,
                width: cardW,
                display: "flex",
                gap: 18 * s,
                alignItems: "center",
                padding: `${18 * s}px ${22 * s}px`,
                borderRadius: 30 * s,
                background: "rgba(255,255,255,0.94)",
                boxShadow: "0 18px 40px rgba(0,0,0,0.45)",
                transform: `rotate(${(random(`r${i}`) - 0.5) * 7}deg) scale(${0.9 + 0.1 * k})`,
                opacity: Math.min(1, k * 2),
              }}
            >
              <div style={{ width: 64 * s, height: 64 * s, borderRadius: 16 * s, background: gradient.brand, display: "grid", placeItems: "center", flexShrink: 0 }}>
                <svg width={36 * s} height={36 * s} viewBox="0 0 24 24" fill={color.white}>
                  <path d="M12 3C6.5 3 2 6.8 2 11.5c0 2.6 1.4 4.9 3.6 6.5L5 21.5l4-2.1c.9.2 1.9.3 3 .3 5.5 0 10-3.8 10-8.5S17.5 3 12 3z" />
                </svg>
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontFamily: font.sans, fontWeight: 800, fontSize: 26 * s, color: color.ink }}>
                  <span>{m.from}</span>
                  <span style={{ fontWeight: 500, color: color.inkMuted }}>{tr("now")}</span>
                </div>
                <div style={{ fontFamily: font.sans, fontWeight: 500, fontSize: 30 * s, color: color.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{m.text}</div>
              </div>
            </div>
          );
        })}

        {/* Unread counter */}
        {spawned > 0 ? (
          <div
            style={{
              position: "absolute",
              right: inset.right,
              top: inset.top,
              minWidth: 120 * s,
              height: 120 * s,
              padding: `0 ${22 * s}px`,
              borderRadius: radius.pill,
              background: RED,
              color: color.white,
              fontFamily: font.display,
              fontWeight: 900,
              fontSize: 60 * s,
              display: "grid",
              placeItems: "center",
              boxShadow: "0 12px 40px rgba(239,68,68,0.6)",
              transform: `scale(${1 + 0.1 * Math.abs(Math.sin(frame / 2.5))})`,
            }}
          >
            {badge >= 99 ? "99+" : badge}
          </div>
        ) : null}

        {/* Unpaid invoices slam on top */}
        {invoices.map((inv, i) => {
          const p = sp(t.invoices, SLAM, i * 4);
          if (p <= 0) return null;
          const w = 640 * s;
          const cx = width / 2 + (i - 1) * 60 * s;
          const cy = height * 0.33 + i * 150 * s;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: cx - w / 2,
                top: cy,
                width: w,
                background: color.white,
                borderRadius: radius.md * s,
                padding: `${24 * s}px ${30 * s}px`,
                boxShadow: "0 30px 60px rgba(0,0,0,0.55)",
                transform: `scale(${interpolate(p, [0, 1], [2.2, 1])}) rotate(${(i - 1) * 5 - 3}deg)`,
                opacity: Math.min(1, p * 3),
              }}
            >
              <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 24 * s, letterSpacing: 3 * s, color: color.inkMuted }}>{tr("INVOICE · NOVEMBER")}</div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 6 * s }}>
                <span style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 40 * s, color: color.ink }}>{inv.name}</span>
                <span style={{ fontFamily: font.display, fontWeight: 900, fontSize: 48 * s, color: color.ink }}>{inv.amount}</span>
              </div>
              <div
                style={{
                  position: "absolute",
                  right: 26 * s,
                  bottom: -26 * s,
                  border: `${6 * s}px solid ${RED}`,
                  color: RED,
                  fontFamily: font.display,
                  fontWeight: 900,
                  fontSize: 44 * s,
                  padding: `${2 * s}px ${18 * s}px`,
                  borderRadius: 12 * s,
                  background: "rgba(255,255,255,0.9)",
                  transform: `rotate(-9deg) scale(${interpolate(sp(t.invoices, SLAM, i * 4 + 3), [0, 1], [2.4, 1])})`,
                  opacity: sp(t.invoices, SLAM, i * 4 + 3) > 0.05 ? 1 : 0,
                }}
              >
                {tr("UNPAID")}
              </div>
            </div>
          );
        })}
      </AbsoluteFill>
      <CaptionScrim strong />
    </Shell>
  );
};

// ──────────────────────────────── Loading ────────────────────────────────

export const LoadingScene: React.FC<{
  label: string;
  etas: string[];
  big: string;
  doneLabel: string;
  t: Cues; // eta1.., big, done
}> = ({ label, etas, big, doneLabel, t }) => {
  const { ms, sp, frame, shake, lin } = useClock();
  const { s, width, height } = useLayout();
  const done = t.done;
  const isDone = done !== undefined && ms >= done;
  const zip = sp(done, { damping: 18, stiffness: 160 });
  // Crawl with stalls: 0 → ~3% over the scene, then the zip to 100%.
  const crawl = 0.004 + 0.028 * interpolate(ms, [0, 3600], [0, 1], { ...clamp, easing: Easing.out(Easing.cubic) }) + 0.002 * Math.max(0, Math.sin(ms / 400));
  const p = Math.min(1, isDone ? crawl + (1 - crawl) * zip : crawl);
  const etaIdx = etas.reduce((acc, _, i) => (i > 0 && t[`eta${i}`] !== undefined && ms >= (t[`eta${i}`] as number) ? i : acc), 0);
  const etaFlip = sp(t[`eta${etaIdx}`], SNAP);
  const bigIn = sp(t.big, SLAM);
  const sh = shake(t.big, 22 * s, 420);
  const winW = 840 * s;
  const winTop = height * 0.3;
  const barY = winTop + 260 * s;
  // Purple floods out of the bar when it completes.
  const flood = lin(done, 520, Easing.out(Easing.cubic));
  const reach = Math.hypot(width, height);

  return (
    <Shell enter="zoom" exit="none" bg={INK_STAGE}>
      <AbsoluteFill style={{ background: gradient.brand, clipPath: `circle(${flood * reach}px at ${width / 2}px ${barY}px)` }} />
      <AbsoluteFill style={{ transform: `translate(${sh.x}px, ${sh.y}px)` }}>
        <div
          style={{
            position: "absolute",
            left: (width - winW) / 2,
            top: winTop,
            width: winW,
            borderRadius: 28 * s,
            background: color.white,
            boxShadow: "0 40px 90px rgba(0,0,0,0.5)",
            overflow: "hidden",
            transform: `scale(${1 + 0.06 * zip})`,
          }}
        >
          <div style={{ display: "flex", gap: 12 * s, padding: `${18 * s}px ${22 * s}px`, background: "#eef0f5" }}>
            {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
              <div key={c} style={{ width: 22 * s, height: 22 * s, borderRadius: 99, background: c }} />
            ))}
          </div>
          <div style={{ padding: `${30 * s}px ${40 * s}px ${40 * s}px` }}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 * s }}>
              {!isDone ? (
                <div style={{ width: 40 * s, height: 40 * s, borderRadius: 99, border: `${6 * s}px solid ${color.border}`, borderTopColor: color.primary, transform: `rotate(${frame * 14}deg)` }} />
              ) : (
                <div style={{ width: 40 * s, height: 40 * s, borderRadius: 99, background: GREEN, display: "grid", placeItems: "center", transform: `scale(${zip})` }}>
                  <svg width={26 * s} height={26 * s} viewBox="0 0 24 24" fill="none">
                    <path d="M5 12.5l4.5 4.5L19 7.5" stroke="#fff" strokeWidth={3.6} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
              )}
              <div style={{ fontFamily: font.sans, fontWeight: 800, fontSize: 38 * s, color: color.ink }}>{isDone ? doneLabel : label}</div>
            </div>
            <div style={{ marginTop: 30 * s, height: 30 * s, borderRadius: 99, background: "#e8eaf0", overflow: "hidden" }}>
              <div style={{ width: `${p * 100}%`, height: "100%", borderRadius: 99, background: isDone ? GREEN : gradient.brand }} />
            </div>
            <div style={{ marginTop: 18 * s, display: "flex", justifyContent: "space-between", fontFamily: font.sans, fontSize: 32 * s, fontWeight: 700 }}>
              <span style={{ color: color.inkMuted }}>{Math.round(p * 100)}%</span>
              {!isDone ? (
                <span style={{ color: etaIdx === etas.length - 1 ? RED : color.inkMuted, display: "inline-block", transform: `translateY(${(1 - etaFlip) * 20 * s}px)`, opacity: 0.3 + 0.7 * etaFlip }}>
                  {tr("Remaining: {eta}", { eta: etas[etaIdx] })}
                </span>
              ) : null}
            </div>
          </div>
        </div>
        {/* The verdict word */}
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: winTop + 470 * s,
            textAlign: "center",
            fontFamily: font.display,
            fontWeight: 900,
            fontSize: 170 * s,
            lineHeight: 1,
            color: RED,
            letterSpacing: -4 * s,
            opacity: bigIn * (1 - zip),
            transform: `scale(${interpolate(bigIn, [0, 1], [2.6, 1])}) rotate(-4deg)`,
            textShadow: "0 12px 40px rgba(239,68,68,0.45)",
          }}
        >
          {big}
        </div>
      </AbsoluteFill>
      <CaptionScrim strong={!isDone} />
    </Shell>
  );
};

// ──────────────────────────────── Type ───────────────────────────────────

export const TypeScene: React.FC<{ words: { text: string; accent?: boolean }[]; marquee?: string; t: Cues }> = ({ words, marquee, t }) => {
  const { sp, frame, ms } = useClock();
  const { s, width, height } = useLayout();
  const push = 1 + 0.05 * (frame / 70);
  const accentIdx = words.findIndex((w) => w.accent);
  const accentAt = accentIdx >= 0 ? t[`w${accentIdx}`] : undefined;
  const marqueeOn = accentAt !== undefined && ms >= accentAt;

  return (
    <Shell enter="none" exit="blur" bg={gradient.brand}>
      {/* Light rays */}
      <AbsoluteFill style={{ background: `repeating-conic-gradient(from ${frame * 0.6}deg at 50% 46%, rgba(255,255,255,0.07) 0deg 9deg, transparent 9deg 22deg)` }} />
      {marquee && marqueeOn
        ? [0, 1, 2, 3].map((row) => (
            <div
              key={row}
              style={{
                position: "absolute",
                top: height * 0.18 + row * 300 * s,
                left: 0,
                whiteSpace: "nowrap",
                fontFamily: font.display,
                fontWeight: 900,
                fontSize: 260 * s,
                color: "transparent",
                WebkitTextStroke: `${3 * s}px rgba(255,255,255,0.22)`,
                transform: `translateX(${(row % 2 ? -1 : 1) * ((frame * 14) % (width * 1.2)) - width * 0.6}px)`,
              }}
            >
              {`${marquee} `.repeat(6)}
            </div>
          ))
        : null}
      <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", transform: `scale(${push})` }}>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 * s, marginTop: -120 * s }}>
          {words.map((w, i) => {
            const p = sp(t[`w${i}`], SLAM);
            return (
              <div
                key={i}
                style={{
                  fontFamily: font.display,
                  fontWeight: 900,
                  fontSize: (w.accent ? 205 : 110) * s,
                  lineHeight: 0.95,
                  letterSpacing: (w.accent ? -8 : -2) * s,
                  color: w.accent ? color.white : color.lilac,
                  opacity: Math.min(1, p * 2),
                  transform: `scale(${interpolate(p, [0, 1], [3, 1])})`,
                  filter: `blur(${(1 - Math.min(1, p)) * 18}px)`,
                  textShadow: w.accent ? "0 18px 50px rgba(30,10,90,0.55)" : undefined,
                }}
              >
                {w.text}
              </div>
            );
          })}
        </div>
      </AbsoluteFill>
    </Shell>
  );
};

// ──────────────────────────────── Cards ──────────────────────────────────

export const CardsScene: React.FC<{ items: { label: string; screen: string; portrait?: boolean }[]; t: Cues }> = ({ items, t }) => {
  const { sp, ms } = useClock();
  const { s, width, height, inset } = useLayout();
  const arrived = items.map((_, i) => t[`c${i}`] !== undefined && ms >= (t[`c${i}`] as number));
  const current = arrived.lastIndexOf(true);
  const cy = height * 0.5;

  return (
    <Shell enter="zoom" exit="blur" bg={color.surfaceTint}>
      <AbsoluteFill style={{ backgroundImage: `radial-gradient(${color.lilac} ${2.2 * s}px, transparent ${2.6 * s}px)`, backgroundSize: `${46 * s}px ${46 * s}px`, opacity: 0.6 }} />
      {/* Label */}
      <div style={{ position: "absolute", left: inset.right, right: inset.right, top: inset.top, height: 190 * s, overflow: "hidden" }}>
        {items.map((it, i) => {
          const p = sp(t[`c${i}`], SNAP);
          const gone = sp(t[`c${i + 1}`], SNAP);
          if (p <= 0 || gone >= 1) return null;
          return (
            <div key={i} style={{ position: "absolute", left: 0, right: 0, top: 0, transform: `translateY(${(1 - p) * 190 * s - gone * 190 * s}px)` }}>
              <div style={{ fontFamily: font.display, fontWeight: 800, fontSize: 40 * s, color: color.primary }}>
                0{i + 1}
                <span style={{ color: color.inkMuted }}> / 0{items.length}</span>
              </div>
              <div style={{ fontFamily: font.display, fontWeight: 900, fontSize: 104 * s, lineHeight: 1.02, color: color.ink, letterSpacing: -3 * s }}>{it.label}</div>
            </div>
          );
        })}
      </div>
      {/* The deck */}
      <AbsoluteFill style={{ perspective: `${1800 * s}px` }}>
        {items.map((it, i) => {
          const p = sp(t[`c${i}`], { damping: 16, stiffness: 140, mass: 0.8 });
          if (p <= 0) return null;
          const depth = Math.max(0, current - i);
          const back = depth > 0 ? sp(t[`c${current}`], SOFT) : 0;
          const d = depth - 1 + back;
          const w = (it.portrait ? 380 : 880) * s;
          const h = it.portrait ? w * 1.56 : w * 0.465;
          const lift = depth > 0 ? -(d + 1) * 90 * s : 0;
          const scale = depth > 0 ? 1 - (d + 1) * 0.1 : 1;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: (width - w) / 2,
                top: cy - h / 2 + 40 * s,
                width: w,
                height: h,
                borderRadius: 26 * s,
                overflow: "hidden",
                background: color.white,
                border: `${3 * s}px solid ${color.white}`,
                boxShadow: `0 40px 80px ${alpha(color.deep, 0.35)}`,
                transform: `translateX(${(1 - p) * width}px) translateY(${lift}px) rotateY(${interpolate(p, [0, 1], [-55, 0])}deg) rotateZ(${(1 - p) * 8}deg) scale(${scale})`,
                filter: depth > 0 ? `blur(${Math.min(4, (d + 1) * 1.5)}px) brightness(${1 - (d + 1) * 0.12})` : undefined,
                zIndex: i,
              }}
            >
              <Img src={staticFile(it.screen)} style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "left top" }} />
            </div>
          );
        })}
      </AbsoluteFill>
      <CaptionScrim />
    </Shell>
  );
};

// ─────────────────────────────── Receipt ─────────────────────────────────

export const ReceiptScene: React.FC<{
  header: string;
  items: { label: string; price: string }[];
  totalLabel: string;
  total: number;
  discountLabel: string;
  stamp: string;
  t: Cues; // i0.., total, discount, zero, stamp
}> = ({ header, items, totalLabel, total, discountLabel, stamp, t }) => {
  const { ms, sp, shake, lin, frame } = useClock();
  const { s, width, inset } = useLayout();
  const paperW = 700 * s;
  const left = (width - paperW) / 2;
  const top = inset.top + 30 * s;
  const lineH = 66 * s;
  const fmt = (v: number) => `${v.toFixed(2).replace(".", ",")} €`;
  // Each printed row: [cue key, height]
  const rows: { key: string; h: number }[] = [{ key: "header", h: 170 * s }, ...items.map((_, i) => ({ key: `i${i}`, h: lineH })), { key: "total", h: 130 * s }, { key: "discount", h: lineH + 10 * s }];
  const at = (key: string) => (key === "header" ? 0 : t[key]);
  // Printed height grows line by line (each line feeds over 180 ms).
  let printed = 0;
  for (const r of rows) {
    const a = at(r.key);
    if (a === undefined || ms < a) break;
    printed += r.h * interpolate(ms, [a, a + 180], [0, 1], clamp);
  }
  const count = t.zero === undefined ? total : interpolate(ms, [t.zero, t.zero + 550], [total, 0], { ...clamp, easing: Easing.out(Easing.cubic) });
  const zeroed = t.zero !== undefined && ms >= t.zero;
  const stampP = sp(t.stamp, SLAM);
  const sh = shake(t.stamp, 30 * s, 500);
  const jitter = rows.some((r) => {
    const a = at(r.key);
    return a !== undefined && ms >= a && ms < a + 180;
  })
    ? Math.sin(frame * 5) * 2 * s
    : 0;
  const totalPop = sp(t.total, SLAM);
  let y = 0;

  return (
    <Shell enter="drop" exit="blur" bg={`radial-gradient(800px 900px at 50% 38%, #2d2366 0%, ${color.ink} 70%)`}>
      <AbsoluteFill style={{ transform: `translate(${sh.x}px, ${sh.y}px)` }}>
        {/* Printer slot */}
        <div style={{ position: "absolute", left: left - 40 * s, top: top - 34 * s, width: paperW + 80 * s, height: 46 * s, borderRadius: 18 * s, background: "#1b1f2e", boxShadow: "0 10px 30px rgba(0,0,0,0.6), inset 0 -6px 0 #0c0f18" }} />
        {/* Paper */}
        <div style={{ position: "absolute", left, top: top, width: paperW, height: printed, overflow: "hidden", transform: `translateY(${jitter}px)` }}>
          <div style={{ background: "#fdfdfb", padding: `0 ${40 * s}px`, boxShadow: "0 30px 60px rgba(0,0,0,0.5)", minHeight: printed }}>
            {rows.map((r) => {
              const rowTop = y;
              y += r.h;
              const a = at(r.key);
              if (a === undefined || ms < a) return null;
              const base: React.CSSProperties = { position: "absolute", left: 40 * s, right: 40 * s, top: rowTop, height: r.h, display: "flex", alignItems: "center", fontFamily: font.sans };
              if (r.key === "header")
                return (
                  <div key={r.key} style={{ ...base, flexDirection: "column", justifyContent: "center", borderBottom: `${3 * s}px dashed #c9ccd6` }}>
                    <Logo height={44 * s} />
                    <div style={{ marginTop: 10 * s, fontWeight: 800, fontSize: 26 * s, letterSpacing: 4 * s, color: color.inkMuted }}>{header}</div>
                  </div>
                );
              if (r.key.startsWith("i")) {
                const it = items[Number(r.key.slice(1))];
                return (
                  <div key={r.key} style={{ ...base, gap: 12 * s, fontSize: 31 * s, color: color.ink }}>
                    <span style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{it.label}</span>
                    <span style={{ flex: 1, borderBottom: `${3 * s}px dotted #c4c7d1`, transform: `translateY(${8 * s}px)` }} />
                    <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>{it.price}</span>
                  </div>
                );
              }
              if (r.key === "total")
                return (
                  <div key={r.key} style={{ ...base, justifyContent: "space-between", borderTop: `${3 * s}px dashed #c9ccd6` }}>
                    <span style={{ fontWeight: 900, fontSize: 40 * s, letterSpacing: 3 * s, color: color.ink }}>{totalLabel}</span>
                    <span
                      style={{
                        fontFamily: font.display,
                        fontWeight: 900,
                        fontSize: 72 * s,
                        color: zeroed ? GREEN : color.ink,
                        display: "inline-block",
                        transform: `scale(${interpolate(totalPop, [0, 1], [1.8, 1])})`,
                        transformOrigin: "right center",
                      }}
                    >
                      {fmt(count)}
                    </span>
                  </div>
                );
              return (
                <div key={r.key} style={{ ...base, gap: 12 * s, fontSize: 31 * s, color: GREEN }}>
                  <span style={{ fontWeight: 800, whiteSpace: "nowrap" }}>{discountLabel}</span>
                  <span style={{ flex: 1, borderBottom: `${3 * s}px dotted ${GREEN}`, transform: `translateY(${8 * s}px)` }} />
                  <span style={{ fontWeight: 900, whiteSpace: "nowrap" }}>−{fmt(total)}</span>
                </div>
              );
            })}
          </div>
        </div>
        {/* Torn edge under the printed part */}
        <svg style={{ position: "absolute", left, top: top + printed - 1, width: paperW, height: 18 * s }} viewBox="0 0 70 2" preserveAspectRatio="none">
          <path d={`M0 0 ${Array.from({ length: 35 }, (_, i) => `L${i * 2 + 1} 2 L${i * 2 + 2} 0`).join(" ")} Z`} fill="#fdfdfb" />
        </svg>
        {/* The stamp */}
        {stampP > 0 ? (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: top + printed * 0.42,
              display: "flex",
              justifyContent: "center",
            }}
          >
            <div
              style={{
                border: `${10 * s}px solid ${GREEN}`,
                color: GREEN,
                background: "rgba(236,253,245,0.82)",
                borderRadius: 24 * s,
                padding: `${10 * s}px ${40 * s}px`,
                fontFamily: font.display,
                fontWeight: 900,
                fontSize: 128 * s,
                letterSpacing: -2 * s,
                transform: `rotate(-12deg) scale(${interpolate(stampP, [0, 1], [3.2, 1])})`,
                opacity: Math.min(1, stampP * 2.5),
                boxShadow: `0 0 0 ${4 * s}px rgba(16,185,129,0.25)`,
              }}
            >
              {stamp}
            </div>
          </div>
        ) : null}
        {/* Ink burst */}
        {t.stamp !== undefined && ms >= t.stamp
          ? Array.from({ length: 36 }, (_, i) => {
              const k = lin(t.stamp, 700, Easing.out(Easing.cubic));
              const a = random(`a${i}`) * Math.PI * 2;
              const r = (180 + random(`d${i}`) * 420) * s * k;
              const sz = (8 + random(`z${i}`) * 18) * s;
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    left: width / 2 + Math.cos(a) * r,
                    top: top + printed * 0.5 + Math.sin(a) * r * 0.8,
                    width: sz,
                    height: sz,
                    borderRadius: 99,
                    background: confetti[i % confetti.length],
                    opacity: 1 - k,
                  }}
                />
              );
            })
          : null}
      </AbsoluteFill>
      <CaptionScrim strong />
    </Shell>
  );
};

// ──────────────────────────────── Call ───────────────────────────────────

export const CallScene: React.FC<{
  formTitle: string;
  badge: string;
  fields: { label: string; value: string }[];
  submit: string;
  name: string;
  ringing: string;
  connected: string;
  t: Cues; // form, ring, accept
}> = ({ formTitle, badge, fields, submit, name, ringing, connected, t }) => {
  const { ms, sp, frame, lin } = useClock();
  const { s, width, height, inset, aboveCaptions } = useLayout();
  const floor = height - aboveCaptions;
  const formIn = sp(t.form, { damping: 15, stiffness: 150 });
  const typeStart = (t.form ?? 0) + 350;
  const perField = Math.max(300, ((t.ring ?? typeStart + 1500) - typeStart - 250) / fields.length);
  const sent = t.ring !== undefined && ms >= t.ring - 150;
  const ring = t.ring !== undefined && ms >= t.ring;
  const accepted = t.accept !== undefined && ms >= t.accept;
  const acc = sp(t.accept, SNAP);
  const secs = accepted ? Math.floor((ms - (t.accept as number)) / 1000) : 0;
  const ringShake = ring && !accepted ? Math.sin(frame * 3.2) * 6 * s : 0;
  const avatar = 190 * s;
  const avY = inset.top + 420 * s;

  return (
    <Shell enter="zoom" exit="none" bg={`linear-gradient(170deg, #3b1d8f 0%, ${color.indigo} 45%, #160f3d 100%)`}>
      {/* Form card */}
      <div
        style={{
          position: "absolute",
          left: inset.right,
          right: inset.right,
          top: inset.top - 20 * s,
          background: color.white,
          borderRadius: 30 * s,
          padding: `${24 * s}px ${30 * s}px`,
          boxShadow: "0 30px 70px rgba(0,0,0,0.4)",
          transform: `translateY(${(1 - formIn) * -500 * s}px) scale(${accepted ? 1 - 0.08 * acc : 1})`,
          opacity: Math.min(1, formIn * 2) * (accepted ? 1 - 0.35 * acc : 1),
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontFamily: font.display, fontWeight: 900, fontSize: 46 * s, color: color.ink }}>{formTitle}</div>
          <div style={{ background: "#dcfce7", color: "#15803d", fontFamily: font.sans, fontWeight: 800, fontSize: 24 * s, padding: `${6 * s}px ${16 * s}px`, borderRadius: 99 }}>{badge}</div>
        </div>
        {fields.map((f, i) => {
          const start = typeStart + i * perField;
          const chars = Math.floor(interpolate(ms, [start, start + perField * 0.8], [0, f.value.length], clamp));
          const active = ms >= start && ms < start + perField;
          return (
            <div key={f.label} style={{ marginTop: 14 * s, display: "flex", alignItems: "center", gap: 14 * s, height: 62 * s, padding: `0 ${20 * s}px`, borderRadius: 16 * s, border: `${3 * s}px solid ${active ? color.primary : color.border}`, fontFamily: font.sans, fontSize: 30 * s }}>
              <span style={{ color: color.inkMuted, fontWeight: 700, width: 150 * s }}>{f.label}</span>
              <span style={{ color: color.ink, fontWeight: 800 }}>
                {f.value.slice(0, chars)}
                {active && frame % 16 < 8 ? <span style={{ color: color.primary }}>|</span> : null}
              </span>
            </div>
          );
        })}
        <div style={{ marginTop: 16 * s, height: 70 * s, borderRadius: 99, display: "grid", placeItems: "center", background: sent ? GREEN : gradient.brand, color: color.white, fontFamily: font.sans, fontWeight: 800, fontSize: 32 * s }}>
          {sent ? tr("Sent ✓") : submit}
        </div>
      </div>

      {/* Incoming call */}
      {ring
        ? [0, 1, 2].map((k) => {
            const ph = ((ms - (t.ring as number)) / 1400 + k / 3) % 1;
            return (
              <div
                key={k}
                style={{
                  position: "absolute",
                  left: width / 2 - avatar / 2,
                  top: avY,
                  width: avatar,
                  height: avatar,
                  borderRadius: 999,
                  border: `${4 * s}px solid ${accepted ? GREEN : color.white}`,
                  opacity: (1 - ph) * 0.6,
                  transform: `scale(${1 + ph * 1.6})`,
                }}
              />
            );
          })
        : null}
      <div
        style={{
          position: "absolute",
          left: width / 2 - avatar / 2,
          top: avY,
          width: avatar,
          height: avatar,
          borderRadius: 999,
          background: color.white,
          display: "grid",
          placeItems: "center",
          boxShadow: `0 0 0 ${8 * s}px rgba(255,255,255,0.15), 0 20px 50px rgba(0,0,0,0.45)`,
          transform: `translateX(${ringShake}px) scale(${interpolate(lin(t.ring, 300), [0, 1], [0.85, 1])})`,
          opacity: interpolate(lin(t.form, 400), [0, 1], [0.35, 1]),
        }}
      >
        <LogoMark size={avatar * 0.62} />
      </div>
      <div style={{ position: "absolute", left: 0, right: 0, top: avY + avatar + 30 * s, textAlign: "center" }}>
        <div style={{ fontFamily: font.display, fontWeight: 800, fontSize: 60 * s, color: color.white }}>{name}</div>
        <div style={{ marginTop: 6 * s, fontFamily: font.sans, fontWeight: 700, fontSize: 32 * s, color: accepted ? "#86efac" : color.lilac, opacity: ring && !accepted ? 0.55 + 0.45 * Math.abs(Math.sin(frame / 6)) : 1 }}>
          {accepted ? `${connected} · 00:${String(secs).padStart(2, "0")}` : ring ? ringing : " "}
        </div>
      </div>

      {/* Answer / decline */}
      {ring ? (
        <div style={{ position: "absolute", left: inset.right + 60 * s, right: inset.right + 60 * s, top: floor - 140 * s, display: "flex", justifyContent: accepted ? "center" : "space-between" }}>
          {!accepted ? (
            <div style={{ width: 120 * s, height: 120 * s, borderRadius: 99, background: RED, display: "grid", placeItems: "center", boxShadow: "0 12px 30px rgba(239,68,68,0.5)" }}>
              <svg width={56 * s} height={56 * s} viewBox="0 0 24 24" fill="#fff" style={{ transform: "rotate(135deg)" }}>
                <path d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1z" />
              </svg>
            </div>
          ) : null}
          <div
            style={{
              width: 120 * s,
              height: 120 * s,
              borderRadius: 99,
              background: GREEN,
              display: "grid",
              placeItems: "center",
              boxShadow: "0 12px 30px rgba(16,185,129,0.55)",
              transform: `scale(${accepted ? 1 + 0.25 * acc : 1 + 0.1 * Math.abs(Math.sin(frame / 4))}) rotate(${accepted ? 0 : Math.sin(frame / 2) * 12}deg)`,
            }}
          >
            <svg width={56 * s} height={56 * s} viewBox="0 0 24 24" fill="#fff">
              <path d="M6.6 10.8a15.1 15.1 0 006.6 6.6l2.2-2.2a1 1 0 011-.25 11.4 11.4 0 003.6.57 1 1 0 011 1V20a1 1 0 01-1 1A17 17 0 013 4a1 1 0 011-1h3.5a1 1 0 011 1c0 1.25.2 2.45.57 3.57a1 1 0 01-.25 1z" />
            </svg>
          </div>
        </div>
      ) : null}
      <CaptionScrim strong />
    </Shell>
  );
};
