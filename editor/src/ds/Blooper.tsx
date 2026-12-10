/**
 * Blooper moment: the speaker flubs or breaks character and the edit owns it.
 *
 *  BlooperFreeze  wraps one clip: inside [from, to) (frames local to the clip's Sequence) the picture holds on
 *                 the first frame of the range, punches in and loses some color. The clip's own sound keeps
 *                 playing underneath (a laugh off camera, room tone): only the picture stops.
 *  BlooperTag     the red tape label that slams across the frozen frame (a graphics cutaway, kind "blooper").
 *
 * Tokens: `blooper` in brand/tokens.ts.
 */
import { AbsoluteFill, Easing, Freeze, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { blooper, font, shadow } from "../../brand/tokens";
import { unit } from "../../brand/tokens";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** `punch` overrides the punch-in scale (1 = no zoom, for clips marked `still`). */
export const BlooperFreeze: React.FC<{ from: number; to: number; punch?: number; children: React.ReactNode }> = ({ from, to, punch = blooper.punch, children }) => {
  const frame = useCurrentFrame();
  const on = frame >= from && frame < to;
  const t = frame - from;
  const scale = on ? interpolate(t, [0, blooper.punchFrames], [1, punch], { ...clamp, easing: Easing.out(Easing.cubic) }) : 1;
  const sat = on ? interpolate(t, [0, blooper.punchFrames], [1, blooper.saturation], clamp) : 1;
  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      {/* The live clip always plays: its sound must go on (a frozen video is muted). While frozen it is only hidden. */}
      <AbsoluteFill style={{ opacity: on ? 0 : 1 }}>{children}</AbsoluteFill>
      {on ? (
        <AbsoluteFill style={{ transform: `scale(${scale})`, filter: `saturate(${sat})` }}>
          <Freeze frame={from}>{children}</Freeze>
        </AbsoluteFill>
      ) : null}
      {on ? <AbsoluteFill style={{ background: blooper.vignette, opacity: interpolate(t, [0, blooper.punchFrames], [0, 1], clamp) }} /> : null}
    </AbsoluteFill>
  );
};

/** TV test-card colour bars (the "technical difficulties" picture that goes with the 1 kHz beep). */
const Bars: React.FC = () => {
  const top = ["#c0c0c0", "#c0c000", "#00c0c0", "#00c000", "#c000c0", "#c00000", "#0000c0"];
  const mid = ["#0000c0", "#131313", "#c000c0", "#131313", "#00c0c0", "#131313", "#c0c0c0"];
  const bot: [string, number][] = [["#00214c", 5], ["#ffffff", 5], ["#32006a", 5], ["#131313", 6.5], ["#090909", 1.5], ["#131313", 1.5], ["#1d1d1d", 1.5], ["#131313", 3]];
  const row = (cols: [string, number][], h: string) => (
    <div style={{ display: "flex", height: h }}>
      {cols.map(([c, w], i) => <div key={i} style={{ flex: w, background: c }} />)}
    </div>
  );
  return (
    <AbsoluteFill>
      {row(top.map((c) => [c, 1]), "67%")}
      {row(mid.map((c) => [c, 1]), "8%")}
      {row(bot, "25%")}
    </AbsoluteFill>
  );
};

export const BlooperTag: React.FC<{ label?: string; sub?: string; y?: number; bars?: boolean }> = ({ label = "BLOOPER", sub, y = blooper.y, bars }) => {
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames: D } = useVideoConfig();
  const s = unit(width, height);
  if (bars) return <Bars />;
  const inP = spring({ frame, fps, config: blooper.spring });
  const outP = interpolate(frame, [D - blooper.exitFrames, D - 1], [0, 1], { ...clamp, easing: Easing.in(Easing.quad) });
  const scale = (blooper.slamFrom + (1 - blooper.slamFrom) * inP) * (1 - outP * 0.4);
  const opacity = interpolate(frame, [0, 1], [0, 1], clamp) * (1 - outP);
  const subP = spring({ frame: frame - 5, fps, config: blooper.spring });
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <div
        style={{
          position: "absolute",
          left: -40 * s,
          right: -40 * s,
          top: y * height,
          transform: `translateY(-50%) rotate(${blooper.tiltDeg}deg) scale(${scale})`,
          transformOrigin: "50% 50%",
          opacity,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18 * s,
        }}
      >
        <div
          style={{
            width: "100%",
            background: blooper.tape,
            color: blooper.ink,
            fontFamily: font.display,
            fontWeight: 900,
            fontSize: 150 * s,
            letterSpacing: 10 * s,
            lineHeight: 1,
            textAlign: "center",
            padding: `${26 * s}px 0 ${22 * s}px`,
            boxShadow: `0 ${18 * s}px ${50 * s}px rgba(15,23,42,0.45)`,
            textShadow: shadow.text,
            borderTop: `${8 * s}px solid rgba(255,255,255,0.35)`,
            borderBottom: `${8 * s}px solid rgba(0,0,0,0.18)`,
          }}
        >
          {label}
        </div>
        {sub ? (
          <div
            style={{
              background: blooper.ink,
              color: blooper.tape,
              fontFamily: font.display,
              fontWeight: 800,
              fontSize: 54 * s,
              borderRadius: 999,
              padding: `${10 * s}px ${34 * s}px`,
              transform: `scale(${subP})`,
              boxShadow: `0 ${10 * s}px ${30 * s}px rgba(15,23,42,0.35)`,
            }}
          >
            {sub}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
