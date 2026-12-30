/**
 * Number graphics over the footage: the speaker says a number, the number happens beside them.
 *
 *  counter  one big value that counts up and lands with a bump and a drawn underline ("saves 8 hours")
 *  bars     2-5 bars that grow one after another, their values counting along (a comparison)
 *  line     a line that draws itself, a glowing dot and the value riding its tip (growth over time)
 *
 * A glass card like the premium elements: springs in, tilts gently in 3D, leaves with a blur. The data is
 * checked by NUMBER_PROPS (src/lab/schema.ts) and the place comes from placeNumbers() (src/lab/numbers.ts).
 */
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, color, element as E, font, numbers as T } from "../../brand/tokens";
import { formatNumber } from "../lab/numbers";
import { NUMBER_PROPS, type NumberKind, type NumberProps } from "../lab/schema";
import { useLayout } from "./layout";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const out3 = Easing.out(Easing.cubic);

/** Shared clock: when the numbers start and how long they run, always leaving time to read the result. */
const useRun = () => {
  const frame = useCurrentFrame();
  const { durationInFrames: D } = useVideoConfig();
  const run = Math.max(6, Math.min(T.maxRun, (D - T.startAt) * T.run, D - T.startAt - T.exitFrames - T.hold));
  return { frame, run, end: T.startAt + run };
};
const useLanding = (at: number) => {
  const frame = useCurrentFrame();
  return interpolate(frame, [at, at + 3, at + T.landFrames], [1, T.landScale, 1], clamp);
};

const valueStyle = (px: number): React.CSSProperties => ({
  fontFamily: font.display,
  fontWeight: 800,
  fontSize: px,
  lineHeight: 1.05,
  color: color.white,
  textShadow: E.card.textShadow,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
});
const labelStyle = (px: number): React.CSSProperties => ({ fontFamily: font.sans, fontWeight: 600, fontSize: px, lineHeight: 1.25, color: alpha(color.white, 0.86), textShadow: E.card.textShadow });
const Title: React.FC<{ k: number; children?: string }> = ({ k, children }) =>
  children ? <div style={{ ...labelStyle(T.title * k), color: color.white, marginBottom: 18 * k }}>{children}</div> : null;

const Counter: React.FC<{ p: NumberProps<"counter">; k: number; inner: number }> = ({ p, k, inner }) => {
  const { frame, run, end } = useRun();
  const t = interpolate(frame, [T.startAt, end], [0, 1], { ...clamp, easing: Easing.out(Easing.quad) });
  const write = (n: number) => `${p.prefix}${formatNumber(n, p.decimals)}${p.suffix}`;
  // The widest value it will show decides the size, so it never outgrows the card or resizes mid-count.
  const chars = Math.max(write(p.from).length, write(p.to).length);
  const px = Math.min(T.value * k, inner / (chars * 0.62));
  const line = interpolate(frame, [end - run * 0.25, end + 5], [0, 1], { ...clamp, easing: out3 });
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ ...valueStyle(px), transform: `scale(${useLanding(end)})` }}>{write(p.from + (p.to - p.from) * t)}</div>
      <svg width={inner} height={14 * k} viewBox="0 0 100 6" preserveAspectRatio="none" style={{ display: "block", overflow: "visible" }}>
        <path d="M12 4 Q 50 0 88 3" fill="none" stroke={color.primaryLight} strokeWidth={2.4} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - line} opacity={line > 0 ? 1 : 0} />
      </svg>
      {p.label ? <div style={{ ...labelStyle(T.label * k), marginTop: 10 * k }}>{p.label}</div> : null}
    </div>
  );
};

const Bars: React.FC<{ p: NumberProps<"bars">; k: number }> = ({ p, k }) => {
  const { frame, run } = useRun();
  const max = Math.max(...p.items.map((x) => x.value)) || 1;
  // Bars start one after another and all finish inside the run.
  const step = Math.min(T.stagger, run / (p.items.length * 2));
  const grow = run - step * (p.items.length - 1);
  const anyHighlight = p.items.some((x) => x.highlight);
  return (
    <div>
      <Title k={k}>{p.title}</Title>
      <div style={{ display: "flex", flexDirection: "column", gap: T.barGap * k }}>
        {p.items.map((x, i) => {
          const from = T.startAt + i * step;
          const t = interpolate(frame, [from, from + grow], [0, 1], { ...clamp, easing: out3 });
          const lit = !anyHighlight || x.highlight;
          return (
            <div key={i}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 16 * k, marginBottom: 8 * k, ...labelStyle(T.label * k), color: alpha(color.white, lit ? 1 : 0.86) }}>
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.label}</span>
                <span style={{ fontFamily: font.display, fontWeight: 800, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{`${p.prefix}${formatNumber(x.value * t, p.decimals)}${p.suffix}`}</span>
              </div>
              <div style={{ height: T.barHeight * k, borderRadius: T.barHeight * k, background: T.track, overflow: "hidden" }}>
                <div
                  style={{
                    height: "100%",
                    width: `${(x.value / max) * t * 100}%`,
                    borderRadius: T.barHeight * k,
                    background: lit ? `linear-gradient(90deg, ${color.primary}, ${color.primaryLight})` : alpha(color.white, 0.45),
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Line: React.FC<{ p: NumberProps<"line">; k: number; inner: number }> = ({ p, k, inner }) => {
  const { frame, end } = useRun();
  const t = interpolate(frame, [T.startAt, end], [0, 1], { ...clamp, easing: Easing.inOut(Easing.quad) });
  const h = T.plotHeight * k;
  const pad = T.stroke * 1.6 * k; // the stroke and the dot stay inside the plot
  const lo = Math.min(...p.points);
  const span = Math.max(...p.points) - lo || 1;
  const xy = p.points.map((v, i) => [pad + (i / (p.points.length - 1)) * (inner - pad * 2), h - pad - ((v - lo) / span) * (h - pad * 2)] as const);
  // The tip runs along the points, so the dot, the line and the value always agree.
  const pos = t * (p.points.length - 1);
  const i = Math.min(p.points.length - 2, Math.floor(pos));
  const u = pos - i;
  const tip = [xy[i][0] + (xy[i + 1][0] - xy[i][0]) * u, xy[i][1] + (xy[i + 1][1] - xy[i][1]) * u] as const;
  const value = p.points[i] + (p.points[i + 1] - p.points[i]) * u;
  const drawn = [...xy.slice(0, i + 1), tip].map(([x, y]) => `${x},${y}`);
  const pulse = 1 + 0.18 * Math.sin(frame / 4);
  const r = T.stroke * k;
  return (
    <div>
      <Title k={k}>{p.title}</Title>
      <div style={{ ...valueStyle(T.tipValue * k), transform: `scale(${useLanding(end)})`, transformOrigin: "0 50%", marginBottom: 14 * k }}>{`${p.prefix}${formatNumber(value, p.decimals)}${p.suffix}`}</div>
      <svg width={inner} height={h} style={{ display: "block", overflow: "visible" }}>
        <line x1={0} x2={inner} y1={h - 1} y2={h - 1} stroke={T.track} strokeWidth={2 * k} />
        <polygon points={[`${xy[0][0]},${h}`, ...drawn, `${tip[0]},${h}`].join(" ")} fill={alpha(color.primaryLight, 0.22)} />
        <polyline points={drawn.join(" ")} fill="none" stroke={color.primaryLight} strokeWidth={r} strokeLinecap="round" strokeLinejoin="round" />
        <circle cx={tip[0]} cy={tip[1]} r={r * 2.1 * pulse} fill={alpha(color.primaryLight, 0.35)} />
        <circle cx={tip[0]} cy={tip[1]} r={r * 1.15} fill={color.white} />
      </svg>
      {p.startLabel || p.endLabel ? (
        <div style={{ display: "flex", justifyContent: "space-between", marginTop: 12 * k, ...labelStyle(T.label * k) }}>
          <span>{p.startLabel}</span>
          <span>{p.endLabel}</span>
        </div>
      ) : null}
    </div>
  );
};

export const NumberCard: React.FC<{ kind: NumberKind; props: Record<string, unknown>; at: { x: number; y: number; scale: number } }> = ({ kind, props, at }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames: D } = useVideoConfig();
  const { s, width, height } = useLayout();
  const size = (typeof props.size === "number" ? props.size : T.width[kind]) * at.scale;
  const k = (size / T.width[kind]) * s;
  const w = size * s;
  const inner = w - T.pad * 2 * k;

  const enter = spring({ frame, fps, config: E.springPop });
  const exit = interpolate(frame, [D - T.exitFrames, D], [1, 0], clamp);
  const held = Math.min(1, Math.max(0, (frame - 10) / 12));
  const phase = (frame / E.floatPeriod) * Math.PI * 2;
  // Turned slightly toward the speaker, like an object in the room rather than a flat label.
  const lean = at.x > 0.5 ? -1 : 1;
  const tiltY = lean * E.tiltDeg * 0.8 + Math.cos(phase * 0.6) * E.tiltDeg * 0.4 * held;
  const tiltX = Math.sin(phase * 0.8) * E.tiltDeg * 0.4 * held;
  const blur = (1 - exit) * E.exitBlurPx;

  return (
    <div style={{ position: "absolute", inset: 0, perspective: E.perspective * s, pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: at.x * width,
          top: at.y * height,
          width: w,
          boxSizing: "border-box",
          padding: T.pad * k,
          borderRadius: T.pad * 1.1 * k,
          background: T.bg,
          border: E.card.border,
          backdropFilter: `blur(${E.card.blur}px)`,
          boxShadow: E.card.shadow,
          opacity: Math.min(1, enter * 1.6) * exit,
          filter: blur ? `blur(${blur}px)` : undefined,
          transform: `translate(-50%, -50%) translateY(${Math.sin(phase) * E.floatPx * 0.6 * s * held}px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) scale(${enter * (0.6 + 0.4 * exit)})`,
        }}
      >
        {kind === "counter" ? (
          <Counter p={NUMBER_PROPS.counter.parse(props)} k={k} inner={inner} />
        ) : kind === "bars" ? (
          <Bars p={NUMBER_PROPS.bars.parse(props)} k={k} />
        ) : (
          <Line p={NUMBER_PROPS.line.parse(props)} k={k} inner={inner} />
        )}
      </div>
    </div>
  );
};
