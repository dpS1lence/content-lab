/**
 * The one renderer behind every template. Driven entirely by project.json (+ transcripts).
 *  - camera/broll footage → full-bleed with auto-director motion
 *  - screen footage       → PhoneFrame on the brand background
 *  - TestimonialShort     → QuoteCard over the opening seconds
 */
import { Fragment, useMemo } from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  CalculateMetadataFunction,
  Img,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { t } from "../../brand/i18n";
import { formats } from "../../brand/tokens";
import {
  BrandBackground,
  Callout,
  Captions,
  ChaosScene,
  ChecklistScene,
  DevicesScene,
  CtaOverlay,
  Element,
  EndCardApp,
  Hook,
  LowerThird,
  OfferScene,
  PhoneFrame,
  QuoteCard,
  Sticker,
  TitleCard,
} from "../ds";
import { Flash, MotionLayer, motionStyle } from "../ds/Motion";
import { autoZooms, type Shot, type Zoom } from "../lab/director";
import type { Analysis } from "../lab/analysis";
import { placeElements, shotFraming } from "../lab/framing";
import { engineState } from "../lab/engine";
import {
  isKinetic,
  offerCues,
  offerCuesIn,
  sceneCues,
  wordCues,
} from "../lab/offer";
import {
  CallScene,
  CardsScene,
  FloodScene,
  LoadingScene,
  ReceiptScene,
  TypeScene,
} from "../ds/Kinetic";
import {
  LocationTag,
  MeaningScene,
  RouteMapScene,
  WordSplitScene,
} from "../ds/Cutaways";
import { FlagInScene, LightSweep, TextInScene } from "../ds/InScene";
import { PlainText, QuestionSticker } from "../ds/Stickers";
import { BlooperFreeze, BlooperTag } from "../ds/Blooper";
import { NumberCard } from "../ds/Numbers";
import {
  BubbleRing,
  BubbleWrap,
  ExplainerStage,
  LogoPops,
  NotebookJourney,
} from "../ds/Explainer";
import { FUNNEL } from "../lab/strategy";
import { musicVolumeAt, speechIntervals } from "../lab/sound";
import { placeNumbers } from "../lab/numbers";
import { isNumberKind, type Project, type ShortProps, type Word } from "../lab/schema";
import {
  bodyDurationMs,
  crossfades,
  edgeFades,
  heardWords,
  segmentFrames,
  syncFrames,
  toPages,
  toSegments,
  totalDurationMs,
  xfadeIn,
  xfadeOut,
  type Segment,
} from "../lab/timeline";

export const FPS = 30;
const f = (ms: number) => Math.round((ms / 1000) * FPS);
export const footageUrl = (file: string) => staticFile(`footage/${file}`);

export const calculateShortMetadata: CalculateMetadataFunction<ShortProps> = ({
  props,
}) => ({
  fps: FPS,
  durationInFrames: Math.max(1, f(totalDurationMs(props.project))),
  ...formats[props.format ?? "vertical"],
});

/**
 * One continuous video per segment (no remount at director splits = smooth playback);
 * the director's shots become camera moves on top of it.
 */
const SegmentView: React.FC<{
  seg: Segment;
  shots: Shot[];
  project: Project;
  transcripts: Record<string, Word[]>;
  xfIn?: number;
  xfOut?: number;
  xfInHold?: boolean;
  xfOutHold?: boolean;
  joinIn?: boolean;
  joinOut?: boolean;
  audioFrom?: number;
}> = ({
  seg,
  shots,
  project,
  transcripts,
  xfIn = 0,
  xfOut = 0,
  xfInHold = false,
  xfOutHold = false,
  joinIn = false,
  joinOut = false,
  audioFrom,
}) => {
  const frame = useCurrentFrame(); // local to the segment's Sequence
  const { fps, width, height } = useVideoConfig();
  const footage = project.footage.find((x) => x.id === seg.footageId);
  const kind = footage?.kind ?? "camera";
  if (kind === "audio") {
    // Voice-over: motion scenes (or the single offer card) build up on its words; no footage, no camera motion.
    const offer = project.overlays.offer;
    const segLen = seg.outMs - seg.inMs;
    const scenes = project.overlays.motion.filter(
      (m) =>
        m.atMs < seg.startMs + segLen && m.atMs + m.durationMs > seg.startMs,
    );
    return (
      <>
        <Audio src={footageUrl(seg.file)} startFrom={f(seg.inMs)} />
        <BrandBackground />
        {scenes.length ? (
          scenes.map((m, i) => {
            const from = f(m.atMs) - f(seg.startMs);
            const dur = f(m.atMs + m.durationMs) - f(m.atMs);
            let scene: React.ReactNode = null;
            if (isKinetic(m)) {
              const t = sceneCues(project, transcripts, m);
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              const p = m.props as any;
              if (m.kind === "flood") scene = <FloodScene {...p} t={t} />;
              else if (m.kind === "loading")
                scene = <LoadingScene {...p} t={t} />;
              else if (m.kind === "type") scene = <TypeScene {...p} t={t} />;
              else if (m.kind === "cards") scene = <CardsScene {...p} t={t} />;
              else if (m.kind === "receipt")
                scene = <ReceiptScene {...p} t={t} />;
              else if (m.kind === "call") scene = <CallScene {...p} t={t} />;
            } else if (m.kind === "chaos") {
              const [chips, messages, fees, months] = wordCues(
                project,
                transcripts,
                m.atMs,
                m.durationMs,
                [m.cues.chips, m.cues.messages, m.cues.fees, m.cues.months],
              );
              scene = (
                <ChaosScene
                  title={m.title}
                  chips={m.chips}
                  messages={m.messages}
                  fees={m.fees}
                  months={m.months}
                  t={{ chips, messages, fees, months }}
                />
              );
            } else if (m.kind === "checklist") {
              const [title, ...items] = wordCues(
                project,
                transcripts,
                m.atMs,
                m.durationMs,
                [m.titleCue, ...m.items.map((x) => x.cue)],
              );
              scene = (
                <ChecklistScene
                  title={m.title}
                  items={m.items.map((x) => x.label)}
                  screens={m.screens}
                  t={{ title, items }}
                />
              );
            } else if (m.kind === "offer" && offer) {
              scene = (
                <OfferScene
                  offer={offer}
                  cues={offerCuesIn(project, transcripts, m.atMs, m.durationMs)}
                />
              );
            }
            return (
              <Sequence
                key={`m${i}`}
                from={from}
                durationInFrames={Math.max(1, dur)}
                premountFor={FPS}
              >
                {scene}
              </Sequence>
            );
          })
        ) : offer ? (
          <OfferScene
            offer={offer}
            cues={offerCues(project, transcripts, seg)}
          />
        ) : null}
      </>
    );
  }
  const segStart = f(seg.startMs);
  const abs = segStart + frame;
  const shot =
    shots.find((s) => abs >= f(s.startMs) && abs < f(s.endMs)) ??
    shots[shots.length - 1];
  const local = abs - f(shot.startMs);
  const dur = Math.max(1, f(shot.endMs) - f(shot.startMs));
  const framed =
    kind === "screen"
      ? {
          framing: {
            ...shot.framing,
            scale: 1 + (shot.framing.scale - 1) * 0.5,
            y: 0.5,
          },
          objectPosition: undefined,
        }
      : shotFraming(shot, footage, project, width, height);
  const style = motionStyle(framed.framing, local, dur, fps, width);
  // The look (a light grade over every camera clip): the same filter on the footage and on its people matte.
  const look = kind === "camera" ? project.look : undefined;
  const lookFilter = look
    ? `contrast(${look.contrast}) saturate(${look.saturation}) brightness(${look.brightness})`
    : undefined;
  const fades = edgeFades(seg, transcripts[seg.footageId] ?? []);
  const segMs = seg.outMs - seg.inMs;
  const [sf, ef] = segmentFrames(seg, fps);
  const segFrames = ef - sf;
  const edgeVolume = (fr: number) => {
    const t = (fr / fps) * 1000;
    // Edges that crossfade with the neighbouring clip use the crossfade curve instead of the edge fade.
    // A joined cut (one unbroken sound across it) never fades its edge.
    const g = Math.max(
      0,
      Math.min(
        1,
        xfIn || joinIn ? 1 : t / fades.inMs,
        xfOut || joinOut ? 1 : (segMs - t) / fades.outMs,
      ),
    );
    let v = Math.sin((g * Math.PI) / 2); // equal-power curve
    // A holding side stays at full level up to the cut (its room tone runs on outside the clip); a crossfading side dips into it.
    if (xfIn && !xfInHold && fr < xfIn)
      v *= xfadeIn((fr + 0.5 + xfIn) / (2 * xfIn));
    if (xfOut && !xfOutHold && fr >= segFrames - xfOut)
      v *= xfadeOut((fr - (segFrames - xfOut) + 0.5) / (2 * xfOut));
    return v;
  };
  const video = (
    // The speaker's audio comes from this same element, so picture and voice can't drift apart (even in the browser Player).
    <>
      <OffthreadVideo
        src={footageUrl(seg.file)}
        startFrom={f(seg.inMs)}
        muted={kind === "screen" || seg.mute || audioFrom !== undefined}
        volume={edgeVolume}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          objectPosition: framed.objectPosition,
          filter: lookFilter,
        }}
      />
      {/* Joined to the previous clip: its sound picks up on the exact frame the previous one stopped. */}
      {audioFrom !== undefined && !seg.mute ? (
        <Audio
          src={footageUrl(seg.file)}
          startFrom={audioFrom}
          volume={edgeVolume}
        />
      ) : null}
    </>
  );
  const camera = (children: React.ReactNode) => (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <AbsoluteFill style={style}>{children}</AbsoluteFill>
    </AbsoluteFill>
  );
  if (kind === "screen") {
    return (
      <BrandBackground>
        {camera(
          <AbsoluteFill
            style={{
              alignItems: "center",
              justifyContent: "flex-start",
              paddingTop: 180,
            }}
          >
            <PhoneFrame>{video}</PhoneFrame>
          </AbsoluteFill>,
        )}
      </BrandBackground>
    );
  }
  // In-scene effects for this clip: footage → graphic → the people cut out on top (they stand in front of it).
  const inScene = project.overlays.inScene.filter(
    (x) => x.footageId === seg.footageId && x.srcInMs === seg.inMs,
  );
  if (inScene.length) {
    const fill = {
      position: "absolute",
      inset: 0,
      width: "100%",
      height: "100%",
      objectFit: "cover",
      objectPosition: framed.objectPosition,
      filter: lookFilter,
    } as const;
    return camera(
      <>
        {video}
        {inScene.map((x, i) => (
          <Sequence
            key={`is${i}`}
            from={f(x.atMs) - f(seg.startMs)}
            durationInFrames={Math.max(1, f(x.atMs + x.durationMs) - f(x.atMs))}
            layout="none"
          >
            {x.kind === "flag" ? (
              <FlagInScene
                flag={x.flag ?? "de"}
                x={x.x}
                y={x.y}
                size={x.size}
                fromY={x.fromY}
                tilt={x.tilt}
              />
            ) : x.kind === "text" ? (
              <TextInScene
                text={x.text ?? ""}
                x={x.x}
                y={x.y}
                size={x.size}
                finish={x.finish}
                anim={x.anim}
                sub={x.sub}
                strikeAt={x.strikeAt}
              />
            ) : (
              <LightSweep y={x.y} />
            )}
          </Sequence>
        ))}
        {/* The people go on top only while an effect is on screen (a matte is softer than the footage, and a long
            one is costly to make). An item's matte starts at source ms `matteInMs` (default: the clip's in). */}
        {mergeMatteWindows(inScene, seg, f).map((w, i) => (
          <Sequence
            key={`mt${i}`}
            from={w.from}
            durationInFrames={w.to - w.from}
            layout="none"
          >
            <OffthreadVideo
              src={footageUrl(w.matte)}
              startFrom={Math.max(0, w.from + f(seg.inMs) - f(w.matteInMs))}
              transparent
              muted
              style={fill}
            />
          </Sequence>
        ))}
      </>,
    );
  }
  return camera(video);
};

/** Frame windows (segment-local) where a people matte must cover the in-scene effects: overlapping items on the same matte merge. */
const mergeMatteWindows = (
  items: Project["overlays"]["inScene"],
  seg: Segment,
  f: (ms: number) => number,
) => {
  const ws = items
    .map((x) => ({
      matte: x.matte,
      matteInMs: x.matteInMs ?? seg.inMs,
      from: Math.max(0, f(x.atMs) - f(seg.startMs)),
      to: f(x.atMs + x.durationMs) - f(seg.startMs),
    }))
    .sort((a, b) => a.from - b.from);
  const out: typeof ws = [];
  for (const w of ws) {
    const last = out.find(
      (o) =>
        o.matte === w.matte && o.matteInMs === w.matteInMs && w.from <= o.to,
    );
    if (last) last.to = Math.max(last.to, w.to);
    else out.push({ ...w });
  }
  return out.filter((w) => w.to > w.from);
};

/** The zoom's center at `t` ms from its start: its tracking keyframes interpolated, or its fixed x/y. */
const trackAt = (z: Zoom, t: number): { x: number; y: number } => {
  const k = z.track;
  if (!k?.length) return { x: z.x, y: z.y };
  const ys = (p: (typeof k)[number]) => p.y ?? z.y;
  if (t <= k[0].ms) return { x: k[0].x, y: ys(k[0]) };
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i].ms) {
      const u = (t - k[i - 1].ms) / Math.max(1, k[i].ms - k[i - 1].ms);
      return { x: k[i - 1].x + (k[i].x - k[i - 1].x) * u, y: ys(k[i - 1]) + (ys(k[i]) - ys(k[i - 1])) * u };
    }
  }
  const last = k[k.length - 1];
  return { x: last.x, y: ys(last) };
};

/** Zooms from overlays.zooms plus the smooth director's auto zooms: eased in (0.6 s) and out (0.8 s). */
const ManualZoom: React.FC<{ zooms: Zoom[]; children: React.ReactNode }> = ({
  zooms,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ms = (frame / fps) * 1000;
  let scale = 1;
  let origin = "50% 40%";
  const ease = {
    easing: Easing.inOut(Easing.cubic),
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  } as const;
  for (const z of zooms) {
    // A snapped end (easeOutMs 0) hands over to the next zoom on the same frame: no frame at full size.
    if (ms < z.atMs || ms > z.atMs + z.durationMs || (z.easeOutMs === 0 && ms >= z.atMs + z.durationMs)) continue;
    const easeIn = z.easeInMs ?? 600;
    const easeOut = z.easeOutMs ?? 800;
    const k = Math.min(
      easeIn > 0 ? interpolate(ms, [z.atMs, z.atMs + easeIn], [0, 1], ease) : 1,
      easeOut > 0
        ? interpolate(
            ms,
            [z.atMs + z.durationMs - easeOut, z.atMs + z.durationMs],
            [1, 0],
            ease,
          )
        : 1,
    );
    scale *= 1 + (z.scale - 1) * k;
    const at = trackAt(z, ms - z.atMs);
    origin = `${at.x * 100}% ${at.y * 100}%`;
  }
  return (
    <AbsoluteFill
      style={{ transform: `scale(${scale})`, transformOrigin: origin }}
    >
      {children}
    </AbsoluteFill>
  );
};

const NO_ANALYSIS: Analysis = {};

export const Short: React.FC<
  ShortProps & { hookOverride?: string; showSafe?: boolean }
> = ({
  project,
  transcripts,
  assets = {},
  analysis = NO_ANALYSIS,
  hookOverride,
}) => {
  const { width: W, height: H } = useVideoConfig();
  const zooms = useMemo(
    () => [...project.overlays.zooms, ...autoZooms(project, transcripts)],
    [project, transcripts],
  );
  const segments = useMemo(() => toSegments(project), [project]);
  const xf = useMemo(
    () => crossfades(project, transcripts, FPS, analysis),
    [project, transcripts, analysis],
  );
  // Joined cuts: the next clip's sound continues from the exact frame where the previous clip's sound ended
  // (on the shared master clock), so frame rounding can never skip or repeat a syllable at the cut.
  const audioFrom = useMemo(() => {
    const starts: (number | undefined)[] = [];
    let prevEnd: number | undefined; // master frame where the previous clip's sound ended
    segments.forEach((seg, i) => {
      const [s0, s1] = segmentFrames(seg, FPS);
      const own = f(seg.inMs);
      const off = syncFrames(project, seg.footageId, FPS);
      const start =
        xf[i]?.joined && prevEnd !== undefined ? prevEnd + off : undefined;
      starts.push(start !== undefined && start !== own ? start : undefined);
      prevEnd = (start ?? own) - off + (s1 - s0);
    });
    return starts;
  }, [segments, xf, project]);
  const pages = useMemo(() => {
    // Giant-type scenes already spell the words out: no captions on top of them.
    const typeScenes = project.overlays.motion.filter((m) => m.kind === "type");
    // Colour-bars bloopers replace the picture: a caption still held from the line before ends where the bars start.
    const bars = project.overlays.graphics.filter(
      (g) => g.kind === "blooper" && g.props.bars,
    );
    // Footage with captions burned in already shows the words: none of ours on top.
    const burned = new Set(
      project.footage.filter((x) => x.burnedCaptions).map((x) => x.id),
    );
    const burnedSegs = segments.filter((s) => burned.has(s.footageId));
    return toPages(
      heardWords(project, transcripts).filter(
        (w) =>
          !burnedSegs.some(
            (s) =>
              w.startMs >= s.startMs - 1 &&
              w.startMs < s.startMs + (s.outMs - s.inMs),
          ),
      ),
      project.captions.maxWords,
      project.captions.maxChars,
    )
      .filter(
        (p) =>
          !typeScenes.some(
            (m) =>
              p.startMs >= m.atMs - 50 && p.startMs < m.atMs + m.durationMs,
          ),
      )
      .map((p) => {
        const b = bars.find((g) => p.startMs < g.atMs && p.endMs > g.atMs);
        return b ? { ...p, endMs: b.atMs } : p;
      });
  }, [project, transcripts, segments]);
  const body = bodyDurationMs(project);
  const o = project.overlays;
  const hooks = o.hook ? [o.hook.text, ...o.hook.variants] : [];
  const hookText = hookOverride ?? hooks[o.hook?.winner ?? 0] ?? o.hook?.text;
  // One engine pass: the timeline editor shows exactly these shots and sounds (src/lab/engine.ts).
  const {
    payoff,
    musicOffset,
    shots,
    sfx: events,
  } = useMemo(
    () => engineState(project, transcripts, assets, analysis, hookText),
    [project, transcripts, assets, analysis, hookText],
  );
  const total = totalDurationMs(project);
  const endCta =
    o.endCard.cta ??
    (project.strategy.keyword
      ? t("Comment “{keyword}”", { keyword: project.strategy.keyword })
      : FUNNEL[project.strategy.funnel].endCard.cta);
  const sfx = useMemo(
    () => events.filter((e) => assets[e.asset]),
    [events, assets],
  );
  const elementAt = useMemo(
    () => placeElements(project, shots, W, H, Boolean(hookText)),
    [project, shots, W, H, hookText],
  );
  const numberAt = useMemo(
    () => placeNumbers(project, shots, W, H, Boolean(hookText), elementAt),
    [project, shots, W, H, hookText, elementAt],
  );
  const speech = useMemo(
    () => speechIntervals(heardWords(project, transcripts)),
    [project, transcripts],
  );
  const musicFile = project.music?.asset
    ? assets[project.music.asset]?.file
    : project.music?.file;
  // Music stops dead on a blooper (the record-scratch moment) and comes back right after it.
  // `props.keepMusic` leaves the music playing under the blooper.
  const bloops = o.graphics.filter((g) => g.kind === "blooper" && !(g.props as { keepMusic?: boolean } | undefined)?.keepMusic);
  const bloopGate = (ms: number) => {
    for (const b of bloops) {
      if (ms >= b.atMs && ms < b.atMs + b.durationMs) return 0;
      // Back in fast (a hard return on the next beat; a slow fade-in kills the punch).
      const after = ms - (b.atMs + b.durationMs);
      if (after >= 0 && after < 60) return after / 60;
    }
    return 1;
  };

  // The part of each explainer where the speaker is in the circle (the whole explainer when `bubble` is unset).
  const bubbles = o.explainers.map((x) => ({ atMs: x.atMs + (x.bubble?.fromMs ?? 0), durationMs: x.bubble ? x.bubble.toMs - x.bubble.fromMs : x.durationMs, face: x.face }));

  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {/* Explainer stages sit under the footage: they show where the footage is clipped into the speaker's circle. */}
      {bubbles.map((b, i) => (
        <Sequence key={`ex${i}`} from={f(b.atMs)} durationInFrames={Math.max(1, f(b.atMs + b.durationMs) - f(b.atMs))} premountFor={FPS}>
          <ExplainerStage />
        </Sequence>
      ))}
      {/* Footage, with director motion */}
      <BubbleWrap windows={bubbles}>
        <ManualZoom zooms={zooms}>
          {segments.map((seg, i) => {
            const [s0, s1] = segmentFrames(seg, FPS);
            // A blooper inside this clip freezes its picture (the sound plays on).
            const bl = o.graphics.find(
              (g) =>
                g.kind === "blooper" &&
                g.props.freeze !== false &&
                f(g.atMs) >= s0 &&
                f(g.atMs) < s1,
            );
            const view = (
              <SegmentView
                seg={seg}
                shots={shots.filter(
                  (s) =>
                    s.startMs >= seg.startMs - 1 &&
                    s.startMs < seg.startMs + (seg.outMs - seg.inMs),
                )}
                project={project}
                transcripts={transcripts}
                xfIn={xf[i].in}
                xfOut={xf[i + 1]?.out ?? 0}
                xfInHold={xf[i].inHold}
                xfOutHold={xf[i + 1]?.outHold}
                joinIn={xf[i].joined}
                joinOut={xf[i + 1]?.joined}
                audioFrom={audioFrom[i]}
              />
            );
            return (
              <Sequence
                key={i}
                from={s0}
                durationInFrames={Math.max(1, s1 - s0)}
                premountFor={FPS * 2}
              >
                {bl ? (
                  <BlooperFreeze
                    from={f(bl.atMs) - s0}
                    to={f(bl.atMs + bl.durationMs) - s0}
                    punch={
                      project.footage.find((x) => x.id === seg.footageId)?.still
                        ? 1
                        : undefined
                    }
                  >
                    {view}
                  </BlooperFreeze>
                ) : (
                  view
                )}
              </Sequence>
            );
          })}
          {/* Sound crossfades at the cuts: the outgoing clip's sound runs past the cut, the incoming one starts early (src/lab/timeline.ts crossfades). */}
          {segments.map((next, i) => {
            const { out: ho, in: hi, outHold, inHold } = xf[i];
            if (!ho && !hi) return null;
            const prev = segments[i - 1];
            const [ps, pe] = segmentFrames(prev, FPS);
            const [ns] = segmentFrames(next, FPS);
            return (
              <Fragment key={`xf${i}`}>
                {ho ? (
                  <Sequence from={pe} durationInFrames={ho} layout="none">
                    <Audio
                      src={footageUrl(prev.file)}
                      startFrom={f(prev.inMs) + (pe - ps)}
                      volume={(fr) =>
                        outHold
                          ? xfadeOut((fr + 0.5) / ho)
                          : xfadeOut((ho + fr + 0.5) / (2 * ho))
                      }
                    />
                  </Sequence>
                ) : null}
                {hi ? (
                  <Sequence from={ns - hi} durationInFrames={hi} layout="none">
                    <Audio
                      src={footageUrl(next.file)}
                      startFrom={f(next.inMs) - hi}
                      volume={(fr) =>
                        inHold
                          ? xfadeIn((fr + 0.5) / hi)
                          : xfadeIn((fr + 0.5) / (2 * hi))
                      }
                    />
                  </Sequence>
                ) : null}
              </Fragment>
            );
          })}
          {shots.map((s, i) =>
            i > 0 &&
            (s.framing.kind === "soft" ||
              (project.director.whip !== false
                ? s.hardCut && s.footageId !== shots[i - 1].footageId
                : s.framing.kind === "whip")) ? (
              <Sequence
                key={`fl${i}`}
                from={f(s.startMs)}
                durationInFrames={6}
                layout="none"
              >
                {/* The light transition gets a gentler flash. */}
                <Flash peak={s.framing.kind === "soft" ? 0.35 : undefined} />
              </Sequence>
            ) : null,
          )}
          {/* B-roll cutaways (muted; the speaker keeps talking underneath) */}
          {o.broll.map((b, i) => {
            const a = assets[b.asset];
            if (!a) return null;
            return (
              <Sequence
                key={`b${i}`}
                from={f(b.atMs)}
                durationInFrames={Math.max(1, f(b.durationMs))}
                premountFor={FPS}
              >
                <MotionLayer
                  framing={{
                    kind: b.motion === "none" ? "none" : b.motion,
                    scale: b.scale ?? 1,
                    x: b.focusX,
                    y: b.focusY ?? 0.5,
                  }}
                >
                  {a.type === "video" ? (
                    <OffthreadVideo
                      src={footageUrl(a.file)}
                      startFrom={f(b.inMs)}
                      muted
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: `${b.focusX * 100}% 50%`,
                      }}
                    />
                  ) : (
                    <Img
                      src={footageUrl(a.file)}
                      style={{
                        width: "100%",
                        height: "100%",
                        objectFit: "cover",
                        objectPosition: `${b.focusX * 100}% 50%`,
                      }}
                    />
                  )}
                </MotionLayer>
              </Sequence>
            );
          })}
        </ManualZoom>
      </BubbleWrap>
      <BubbleRing windows={bubbles} />
      {/* The explainer's object: on the footage beside the speaker, or centre stage while they are in the circle. */}
      {o.explainers.map((x, i) => (
        <Sequence key={`exs${i}`} from={f(x.atMs)} durationInFrames={Math.max(1, f(x.atMs + x.durationMs) - f(x.atMs))} premountFor={FPS}>
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {x.scene === "notebook" ? <NotebookJourney {...(x.props as any)} /> : null}
        </Sequence>
      ))}

      {/* Graphic cutaways (full-frame motion graphics; the speaker keeps talking underneath) */}
      {o.graphics.map((g, i) => (
        <Sequence
          key={`g${i}`}
          from={f(g.atMs)}
          durationInFrames={Math.max(1, f(g.atMs + g.durationMs) - f(g.atMs))}
          premountFor={FPS}
        >
          {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
          {isNumberKind(g.kind) ? (
            <NumberCard kind={g.kind} props={g.props} at={numberAt[i]} />
          ) : g.kind === "route" ? (
            <RouteMapScene {...(g.props as any)} />
          ) : g.kind === "split" ? (
            <WordSplitScene {...(g.props as any)} />
          ) : g.kind === "location" ? (
            <LocationTag {...(g.props as any)} />
          ) : g.kind === "question" ? (
            <QuestionSticker {...(g.props as any)} />
          ) : g.kind === "text" ? (
            <PlainText {...(g.props as any)} />
          ) : g.kind === "blooper" ? (
            <BlooperTag {...(g.props as any)} />
          ) : g.kind === "logos" ? (
            <LogoPops
              {...(g.props as any)}
              items={((g.props.items ?? []) as any[]).map((it) => ({
                ...it,
                src:
                  it.asset && assets[it.asset]
                    ? footageUrl(assets[it.asset].file)
                    : undefined,
              }))}
            />
          ) : (
            <MeaningScene {...(g.props as any)} />
          )}
        </Sequence>
      ))}

      {project.music && musicFile ? (
        <Sequence
          from={f(project.music.startMs)}
          durationInFrames={
            project.music.endMs !== undefined
              ? Math.max(1, f(project.music.endMs - project.music.startMs))
              : undefined
          }
          layout="none"
        >
          <Audio
            src={footageUrl(musicFile)}
            loop
            startFrom={f(musicOffset)}
            volume={(fr) => {
              const ms = ((fr + f(project.music!.startMs)) / FPS) * 1000;
              return (
                musicVolumeAt(
                  ms,
                  total,
                  project.music!.volume,
                  project.music!.duck,
                  speech,
                  project.music!.duckTo,
                  project.sound.drop ? payoff : undefined,
                ) * bloopGate(ms)
              );
            }}
          />
        </Sequence>
      ) : null}
      {/* Sound design: kit sounds on events + manual sfx */}
      {sfx.map((e, i) => (
        <Sequence
          key={`x${i}`}
          from={f(e.atMs)}
          durationInFrames={Math.max(
            1,
            f(assets[e.asset].durationMs ?? 1500) + 2,
          )}
          layout="none"
        >
          <Audio src={footageUrl(assets[e.asset].file)} volume={e.volume} />
        </Sequence>
      ))}

      {/* Devices scenes: the app on every screen, the speaker in a circle (in sync with her own audio). */}
      {o.devices.map((d, i) => {
        const seg = segments.find(
          (g) => d.atMs >= g.startMs && d.atMs < g.startMs + (g.outMs - g.inMs),
        );
        if (!seg) return null;
        return (
          <Sequence
            key={`d${i}`}
            from={f(d.atMs)}
            durationInFrames={Math.max(1, f(d.durationMs))}
            premountFor={FPS}
          >
            <DevicesScene
              syncMs={d.syncMs}
              toast={d.toast}
              screens={d.screens}
              tagline={d.tagline}
              pip={
                <OffthreadVideo
                  src={footageUrl(seg.file)}
                  startFrom={f(seg.inMs + (d.atMs - seg.startMs))}
                  muted
                  style={{
                    width: "100%",
                    height: "100%",
                    objectFit: "cover",
                    objectPosition: `${project.director.focusX * 100}% ${project.director.focusY * 100}%`,
                    transform: "scale(1.6)",
                    transformOrigin: `${project.director.focusX * 100}% ${project.director.focusY * 100}%`,
                  }}
                />
              }
            />
          </Sequence>
        );
      })}

      {/* Overlays */}
      {project.captions.enabled ? (
        <Captions pages={pages} style={project.captions.style} />
      ) : null}
      {o.titleCards.map((t, i) => (
        <Sequence
          key={`t${i}`}
          from={f(t.atMs)}
          durationInFrames={f(t.durationMs)}
          layout="none"
        >
          <TitleCard title={t.title} eyebrow={t.eyebrow} />
        </Sequence>
      ))}
      {o.lowerThirds.map((l, i) => (
        <Sequence
          key={`l${i}`}
          from={f(l.atMs)}
          durationInFrames={f(l.durationMs)}
          layout="none"
        >
          <LowerThird
            name={l.name}
            role={l.role}
            side={l.side}
            size={l.size}
            logo={l.logo}
            theme={l.theme}
          />
        </Sequence>
      ))}
      {o.callouts.map((c, i) => (
        <Sequence
          key={`c${i}`}
          from={f(c.atMs)}
          durationInFrames={f(c.durationMs)}
          layout="none"
        >
          <Callout {...c} />
        </Sequence>
      ))}
      {o.stickers.map((st, i) => (
        <Sequence
          key={`s${i}`}
          from={f(st.atMs)}
          durationInFrames={f(st.durationMs)}
          layout="none"
        >
          <Sticker
            {...st}
            asset={
              st.src.startsWith("lib:") ? assets[st.src.slice(4)] : undefined
            }
          />
        </Sequence>
      ))}
      {project.template === "TestimonialShort" && o.testimonial ? (
        <Sequence durationInFrames={f(4500)} layout="none">
          <QuoteCard {...o.testimonial} />
        </Sequence>
      ) : hookText ? (
        <Sequence
          durationInFrames={f(o.hook?.durationMs ?? 2800)}
          layout="none"
        >
          <Hook text={hookText} eyebrow={o.hook?.eyebrow} instant />
        </Sequence>
      ) : null}

      {/* Premium elements (above the hook card): placed clear of the face when x/y are not set */}
      {o.elements.map((e, i) => {
        const at = elementAt[i];
        return (
          <Sequence
            key={`e${i}`}
            from={f(e.atMs)}
            durationInFrames={Math.max(1, f(e.durationMs))}
            premountFor={FPS}
          >
            <Element
              asset={assets[e.asset]}
              x={at.x}
              y={at.y}
              size={e.size * at.scale}
              anim={e.anim}
              float={e.float}
              glow={e.glow}
              card={e.card}
              follow={e.follow}
            />
          </Sequence>
        );
      })}
      {/* Ending (style picked per video) */}
      {o.endCard.enabled && o.endCard.style === "app" ? (
        <Sequence from={f(body)} durationInFrames={f(o.endCard.durationMs)}>
          <EndCardApp
            cta={endCta}
            sub={o.endCard.sub}
            url={o.endCard.url}
            headline={o.endCard.headline}
            highlight={o.endCard.highlight}
            screen={o.endCard.screen && assets[o.endCard.screen] ? footageUrl(assets[o.endCard.screen].file) : undefined}
            logo={o.endCard.logo}
            big={o.endCard.big}
          />
        </Sequence>
      ) : null}
      {o.endCard.enabled && o.endCard.style === "overlay" ? (
        <Sequence
          from={Math.max(0, f(body - o.endCard.durationMs))}
          durationInFrames={f(o.endCard.durationMs)}
          layout="none"
        >
          <CtaOverlay cta={endCta} sub={o.endCard.sub} url={o.endCard.url} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
