/**
 * project.json schema: one file per video, shared by Remotion, the lab CLI and the dashboard.
 * All times are milliseconds. Overlay times are on the OUTPUT timeline (after cuts).
 */
import { z } from "zod";
import { lang, t } from "../../brand/i18n";

export const STATUSES = ["idea", "script", "filmed", "editing", "review", "ready", "published"] as const;
export const TEMPLATES = ["TalkingHeadShort", "FeatureDemoShort", "TestimonialShort"] as const;
export const FORMATS = ["vertical", "site", "square", "horizontal"] as const;
/** The frame a video is made in (picked on ＋ New video); renders, the preview and the timeline follow it. */
export const FRAMES = ["vertical", "horizontal"] as const;

/** Number graphics (overlays.graphics kinds drawn by src/ds/Numbers.tsx): their `props`, checked on every save. */
export const NUMBER_KINDS = ["counter", "bars", "line"] as const;
export type NumberKind = (typeof NUMBER_KINDS)[number];
export const isNumberKind = (k: string): k is NumberKind => (NUMBER_KINDS as readonly string[]).includes(k);

const Shared = {
  /** Center in frame fractions; unset = auto-placed clear of the face and the captions. */
  x: z.number().optional(),
  y: z.number().optional(),
  /** Card width in px at 1080 wide. */
  size: z.number().positive().optional(),
  /** Written around every value: "€", "%", " h"… */
  prefix: z.string().default(""),
  suffix: z.string().default(""),
  decimals: z.number().int().min(0).max(3).default(0),
};

export const NUMBER_PROPS = {
  counter: z.object({ ...Shared, from: z.number().default(0), to: z.number(), label: z.string().optional() }),
  bars: z.object({
    ...Shared,
    title: z.string().optional(),
    items: z.array(z.object({ label: z.string(), value: z.number().min(0), highlight: z.boolean().optional() })).min(2).max(5),
  }),
  line: z.object({ ...Shared, title: z.string().optional(), points: z.array(z.number()).min(2).max(60), startLabel: z.string().optional(), endLabel: z.string().optional() }),
} as const;
export type NumberProps<K extends NumberKind> = z.infer<(typeof NUMBER_PROPS)[K]>;

export const Word = z.object({
  text: z.string(),
  startMs: z.number(),
  endMs: z.number(),
  confidence: z.number().nullable().optional(),
});
export type Word = z.infer<typeof Word>;

export const Footage = z.object({
  id: z.string(),
  /** Path relative to the footage root (FOOTAGE_ROOT in scripts/lib/store.ts), e.g. "2026-11-calendar/cam.mp4". */
  file: z.string(),
  kind: z.enum(["camera", "screen", "broll", "audio"]).default("camera"),
  /** Original file name in the project's inbox (uploaded from the monitor). */
  source: z.string().optional(),
  durationMs: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  fps: z.number().optional(),
  /** The untouched file when `file` is a processed copy (voice-enhanced). */
  original: z.string().optional(),
  /** Voice enhancement preset applied to `file` (scripts/lib/voice.ts). */
  voice: z.enum(["natural", "broadcast", "level"]).optional(),
  /** External microphone recording aligned to this clip (same start and length), used instead of the camera's sound (`lab mic`). */
  mic: z.string().optional(),
  /** Color match baked into `file` by `lab match`: channel gains (white balance) + gamma (exposure). */
  grade: z.object({ r: z.number(), g: z.number(), b: z.number(), gamma: z.number() }).optional(),
  /**
   * This file carries exactly the same sound as another one (a second camera angle with the main camera's audio
   * laid in): its time t is the other's t − offsetMs. A cut between the two that continues in time is then
   * one unbroken sound: no crossfade, and the next clip's audio picks up on the exact frame the previous one stopped.
   */
  syncTo: z.object({ footageId: z.string(), offsetMs: z.number() }).optional(),
  /** A speed copy (`lab speed` / the timeline's speed buttons): this file is `footageId` [inMs, outMs) played at `factor`. */
  speedOf: z.object({ footageId: z.string(), inMs: z.number(), outMs: z.number(), factor: z.number() }).optional(),
  /** The file already has captions burned in: the video adds none of its own over this footage. */
  burnedCaptions: z.boolean().optional(),
  /** Eye line for this clip only (frame fraction), overriding director.eyeLine: lines heads up across angles filmed at different heights. */
  eyeLine: z.number().optional(),
  /** Keep this clip's picture as filmed: the director never zooms, punches in or moves the camera on it. */
  still: z.boolean().optional(),
  /** Where the tracked face sits across the frame (0–1, default 0.5): e.g. 0.42 leaves room on the right of a speaker who looks right. */
  faceX: z.number().optional(),
});
export type Footage = z.infer<typeof Footage>;

/** One kept segment of a source file. The ordered list is the edit. */
export const Clip = z.object({
  footageId: z.string(),
  inMs: z.number(),
  outMs: z.number(),
  /** Silence the clip's own sound (music and effects still play). */
  mute: z.boolean().optional(),
  /** Empty time before this clip on the output timeline (a clip placed freely, not butted against the previous one). */
  gapMs: z.number().optional(),
});
export type Clip = z.infer<typeof Clip>;

const Timed = { atMs: z.number(), durationMs: z.number() };

/** A camera move placed by hand on the timeline. */
export const SHOT_KINDS = ["none", "push", "pull", "punch", "snap", "shake", "whip", "soft"] as const;
export const SHOT_LEVELS = ["wide", "medium", "tight"] as const;
export const ManualShot = z.object({ startMs: z.number(), endMs: z.number(), kind: z.enum(SHOT_KINDS), level: z.enum(SHOT_LEVELS) });
export type ManualShot = z.infer<typeof ManualShot>;

export const Overlays = z.object({
  hook: z
    .object({
      eyebrow: z.string().optional(),
      text: z.string(),
      durationMs: z.number().default(2800),
      /** Alternative hook texts; `lab render --variants` renders one file per variant for A/B testing. */
      variants: z.array(z.string()).default([]),
      /** Which hook won the TikTok test: 0 = main text, 1..n = variants. Winner goes to other platforms. */
      winner: z.number().optional(),
    })
    .optional(),
  lowerThirds: z
    .array(
      z.object({
        ...Timed,
        name: z.string(),
        role: z.string().optional(),
        /** Next to the person it names. */
        side: z.enum(["left", "right"]).default("left"),
        /** lg: the guest intro (bigger, pops in). */
        size: z.enum(["md", "lg"]).default("md"),
        /** The brand mark in the card (off for guests). */
        logo: z.boolean().default(true),
        /** light: frosted white card with dark text. */
        theme: z.enum(["dark", "light"]).default("dark"),
      }),
    )
    .default([]),
  stickers: z
    .array(
      z.object({
        ...Timed,
        /** "lib:<assetId>" (3D emoji / Lottie from the library), a file in public/, or an emoji. */
        src: z.string(),
        x: z.number().default(0.75), // 0..1 of frame width
        y: z.number().default(0.3), // 0..1 of frame height
        size: z.number().default(220),
        /** Sound role fired when it pops in (default "pop"); "none" for silent. */
        sound: z.string().optional(),
      }),
    )
    .default([]),
  callouts: z
    .array(z.object({ ...Timed, text: z.string(), x: z.number(), y: z.number(), side: z.enum(["left", "right"]).default("right") }))
    .default([]),
  zooms: z
    .array(z.object({
      ...Timed, scale: z.number().default(1.15), x: z.number().default(0.5), y: z.number().default(0.4),
      /** Ease in/out lengths (default 600/800 ms); 0 snaps, like a cut to a new framing. */
      easeInMs: z.number().optional(), easeOutMs: z.number().optional(),
      /** Camera tracking: keyframes of the zoom's center (ms from the zoom's start), interpolated linearly; overrides x/y between them. */
      track: z.array(z.object({ ms: z.number(), x: z.number(), y: z.number().optional() })).optional(),
    }))
    .default([]),
  titleCards: z.array(z.object({ ...Timed, eyebrow: z.string().optional(), title: z.string() })).default([]),
  /** Cutaways to library B-roll (video or image) while the speaker's audio continues. */
  broll: z
    .array(z.object({
        ...Timed,
        asset: z.string(),
        inMs: z.number().default(0),
        motion: z.enum(["push", "pull", "none"]).default("push"),
        /** Horizontal focus 0..1 when cropping wide clips to vertical (0.5 = center). */
        focusX: z.number().default(0.5),
        /** No whoosh when cutting to this one. */
        silent: z.boolean().optional(),
        /** Crop in (1 = full frame) around focusX / focusY, e.g. onto a phone screen. */
        scale: z.number().optional(),
        focusY: z.number().optional(),
      }))
    .default([]),
  testimonial: z
    .object({ quote: z.string(), author: z.string(), school: z.string().optional(), logo: z.string().optional() })
    .optional(),
  /**
   * Devices scene: the app on laptop, tablet and phone with the speaker in a circle (her audio continues).
   * Keep each one inside a single clip so the picture-in-picture stays in sync. `syncMs` is when the
   * payment toast lands on all three devices (ms from atMs).
   */
  devices: z
    .array(
      z.object({
        ...Timed,
        syncMs: z.number().default(1200),
        toast: z.string().default(t("Maya · Paid ✓")),
        screens: z.enum(["calendar", "finance"]).default("calendar"),
        /** Logo + one line saying what the product is, beside the speaker circle. */
        tagline: z.string().optional(),
      }),
    )
    .default([]),
  /**
   * Offer card shown while a voice-over (an "audio" footage clip in the cut) plays.
   * Each item / the total / the CTA appear when the voice-over says its `cue` word (lowercase prefix).
   */
  offer: z
    .object({
      badge: z.string().optional(),
      title: z.string(),
      /** Part of the title drawn in the brand color. */
      highlight: z.string().optional(),
      items: z.array(z.object({ label: z.string(), value: z.string().optional(), cue: z.string().optional() })),
      totalLabel: z.string().default(t("Total value")),
      totalValue: z.string().optional(),
      price: z.string().default(t("Free")),
      priceCue: z.string().optional(),
      cta: z.string(),
      ctaCue: z.string().optional(),
      sub: z.string().optional(),
      /** Word on which the total value pulses big (before it gets struck through on priceCue). */
      totalCue: z.string().optional(),
    })
    .optional(),
  /**
   * Motion-graphics scenes over a voice-over (no camera). Times are on the output timeline; every reveal
   * inside a scene is cued by a spoken word (src/lab/offer.ts wordCues). Kinds: src/ds/MotionScenes.tsx.
   */
  motion: z
    .array(
      z.discriminatedUnion("kind", [
        z.object({
          kind: z.literal("chaos"),
          ...Timed,
          title: z.string(),
          chips: z.array(z.string()).default([]),
          messages: z.array(z.object({ from: z.string(), text: z.string(), time: z.string() })).default([]),
          fees: z.array(z.object({ name: z.string(), amount: z.string() })).default([]),
          months: z.array(z.string()).default([]),
          cues: z.object({ chips: z.string().optional(), messages: z.string().optional(), fees: z.string().optional(), months: z.string().optional() }).default({}),
        }),
        z.object({
          kind: z.literal("checklist"),
          ...Timed,
          title: z.string().optional(),
          titleCue: z.string().optional(),
          items: z.array(z.object({ label: z.string(), cue: z.string().optional() })),
          screens: z.enum(["calendar", "finance"]).default("calendar"),
        }),
        z.object({ kind: z.literal("offer"), ...Timed }),
        /**
         * Kinetic scenes (src/ds/Kinetic.tsx). `cues` are in spoken order: each `word` is matched to the first
         * following spoken word that starts with it; `sound` fires a kit role there (`repeat` times, `everyMs` apart).
         * `props` are passed to the scene component.
         */
        z.object({
          kind: z.enum(["flood", "loading", "type", "cards", "receipt", "call"]),
          ...Timed,
          cues: z
            .array(z.object({ key: z.string(), word: z.string(), sound: z.string().optional(), repeat: z.number().optional(), everyMs: z.number().optional() }))
            .default([]),
          props: z.record(z.string(), z.any()).default({}),
        }),
      ]),
    )
    .default([]),
  /**
   * Graphic cutaways (src/ds/Cutaways.tsx): full-frame motion graphics that cut away from the camera while the
   * speaker keeps talking. route = 3D map with flight arcs from home; split = two words joining, each tagged
   * with its language; meaning = a word, the meaning it isn't (struck out) and the one it is; location = a map-pin tag;
   * question = an Instagram-style question sticker (src/ds/Stickers.tsx) in place of the interviewer's voice; text = plain
   * Instagram "Classic" text (POV lines); blooper = the picture freezes (punch-in, less color) for the whole
   * duration while the clip's sound plays on, and a red tape label slams across it (props: label, sub, y,
   * freeze: false keeps the picture moving); counter / bars / line = a number that counts up, bars that grow, a line
   * that draws itself, on a glass card beside the speaker (src/ds/Numbers.tsx; props in NUMBER_PROPS; leave x/y unset
   * to auto-place). `props` go to the scene. Every graphic by name, with an example: `lab moves` (src/lab/moves.ts).
   */
  /**
   * In-scene effects (src/ds/InScene.tsx): composited into one clip's footage, behind the people, moving with
   * the camera. `footageId` + `srcInMs` pick the clip; `matte` is that clip's people cut-out (footage-relative
   * webm with alpha: the clip's frames from its in, or from `matteInMs`; it is drawn only while an effect is on screen). x/y are the final center as a fraction of the frame.
   */
  inScene: z
    .array(
      z.object({
        ...Timed,
        /** flag: a waving flag · text: extruded 3D type · sweep: a gleam of light across the background. */
        kind: z.enum(["flag", "text", "sweep"]),
        flag: z.enum(["de", "gb", "bg"]).optional(),
        text: z.string().optional(),
        finish: z.enum(["brand", "red", "chrome"]).optional(),
        anim: z.enum(["rise", "slam"]).optional(),
        sub: z.string().optional(),
        strikeAt: z.number().optional(),
        footageId: z.string(),
        srcInMs: z.number(),
        matte: z.string(),
        /** Source ms where `matte` starts, when it covers only the effect and not the whole clip (default: srcInMs). */
        matteInMs: z.number().optional(),
        x: z.number(),
        y: z.number(),
        size: z.number().default(300),
        fromY: z.number().optional(),
        tilt: z.number().optional(),
      }),
    )
    .default([]),
  graphics: z
    .array(z.object({ ...Timed, kind: z.enum(["route", "split", "meaning", "location", "question", "text", "blooper", "logos", ...NUMBER_KINDS]), props: z.record(z.string(), z.any()).default({}) }).superRefine((g, ctx) => {
      if (!isNumberKind(g.kind)) return;
      const r = NUMBER_PROPS[g.kind].safeParse(g.props);
      if (!r.success) for (const i of r.error.issues) ctx.addIssue({ ...i, path: ["props", ...i.path] });
    }))
    .default([]),
  /**
   * Explainers (src/ds/Explainer.tsx): the speaker shrinks into a circle at the top while the story is drawn below.
   * `face` is where the speaker's face sits in the full frame (x/y fractions, r = circle radius as a fraction of width).
   * `bubble` (ms from the explainer's start) is the part where the speaker is in the circle; outside it the object
   * sits on the footage beside them. Cue times in `props` are ms from the explainer's start.
   */
  explainers: z
    .array(z.object({ ...Timed, scene: z.enum(["notebook"]), bubble: z.object({ fromMs: z.number(), toMs: z.number() }).optional(), face: z.object({ x: z.number(), y: z.number(), r: z.number() }).optional(), props: z.record(z.string(), z.any()).default({}) }))
    .default([]),
  /**
   * Premium elements (Higgsfield-generated 3D/glass objects, logos, product shots) that pop in over the footage.
   * x/y omitted = auto placement: the side away from the face, above the captions (src/lab/place.ts).
   */
  elements: z
    .array(
      z.object({
        ...Timed,
        /** Library asset id (sticker / overlay / image / lottie). */
        asset: z.string(),
        x: z.number().optional(),
        y: z.number().optional(),
        /** Width in px at 1080 wide. */
        size: z.number().default(400),
        anim: z.enum(["pop", "rise", "slide", "drop", "spin", "emerge"]).default("pop"),
        /** Gentle float + 3D tilt while held. */
        float: z.boolean().default(true),
        /** Glass card around the element with a label (e.g. a feature name or a number). */
        card: z.object({ label: z.string(), sub: z.string().optional() }).optional(),
        /** Soft brand-colored glow behind the element. */
        glow: z.boolean().default(true),
        /** Sound role fired on entry (default "pop"); "none" for silent. */
        sound: z.string().optional(),
        /** TikTok-style follow: the image becomes a round profile picture whose follow badge is tapped (+ → ✓) tapMs after entry. */
        follow: z.object({ tapMs: z.number().default(600) }).optional(),
      }),
    )
    .default([]),
  endCard: z
    .object({
      enabled: z.boolean().default(true),
      /** app: end card with the product app in a phone · overlay: CTA over the last line · loop: no CTA, ends for a rewatch */
      style: z.enum(["app", "overlay", "loop"]).default("app"),
      durationMs: z.number().default(3500),
      /** Small line under the CTA, e.g. "Free, no commitment". */
      sub: z.string().optional(),
      headline: z.string().optional(),
      highlight: z.string().optional(),
      cta: z.string().optional(),
      url: z.string().optional(),
      /** app style: library image shown in the phone instead of the product app (e.g. a profile screenshot). */
      screen: z.string().optional(),
      /** app style: false hides the brand logo at the top. */
      logo: z.boolean().optional(),
      /** app style: a larger headline, made the main read. */
      big: z.boolean().optional(),
    })
    .default({ enabled: true, style: "app", durationMs: 3500 }),
});
export type Overlays = z.infer<typeof Overlays>;

export const Strategy = z.object({
  /** Funnel stage: tofu = reach, mofu = trust, bofu = convert (src/lab/strategy.ts). */
  funnel: z.enum(["tofu", "mofu", "bofu"]).default("tofu"),
  /** Script framework id from FRAMEWORKS, or "freeform". */
  framework: z.string().default("freeform"),
  /** The script, one line per framework beat. Doubles as a teleprompter. */
  script: z.array(z.object({ beat: z.string(), text: z.string() })).default([]),
  /** Hook formula id from HOOKS that this video uses. */
  hookFormula: z.string().optional(),
  /** Comment keyword for DM automation, e.g. "DEMO" → end card says: Comment “DEMO”. */
  keyword: z.string().optional(),
  /** Recurring series name, e.g. "Weekly tip". */
  series: z.string().optional(),
});
export type Strategy = z.infer<typeof Strategy>;

export const Project = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(STATUSES).default("idea"),
  strategy: Strategy.default({ funnel: "tofu", framework: "freeform", script: [] }),
  template: z.enum(TEMPLATES).default("TalkingHeadShort"),
  language: z.enum(["bg", "en"]).default(lang),
  created: z.string(),
  updated: z.string(),
  footage: z.array(Footage).default([]),
  /** Edit decisions; `clips` is derived from these by computeClips() (src/lab/edit.ts). */
  cut: z
    .object({
      /** Remove silences longer than maxGapMs and filler words. */
      auto: z.boolean().default(false),
      maxGapMs: z.number().default(350),
      removeFillers: z.boolean().default(true),
      /** Struck-out word indices per footage id. */
      drop: z.record(z.string(), z.array(z.number())).default({}),
      /** The user arranged the clips on the timeline: `clips` is the edit, autocut won't overwrite it. */
      manual: z.boolean().default(false),
      /** Half-length of the sound crossfade at cuts (ms). Default 100; longer = softer cuts. Cuts to another recording get twice this. */
      crossfadeMs: z.number().optional(),
    })
    .default({ auto: false, maxGapMs: 350, removeFillers: true, drop: {} }),
  /** The edit. Empty = use every footage file in full, in order. */
  clips: z.array(Clip).default([]),
  /** A light grade over every camera clip (CSS filter on the footage and its people matte), after `lab match` evened the clips. */
  look: z.object({ contrast: z.number().default(1), saturation: z.number().default(1), brightness: z.number().default(1) }).optional(),
  captions: z
    .object({
      enabled: z.boolean().default(true),
      maxWords: z.number().default(6),
      maxChars: z.number().default(30),
      /** Override the house caption style (brand/tokens.ts captionStyle). */
      style: z.enum(["pill", "pop", "box"]).optional(),
    })
    .default({ enabled: true, maxWords: 6, maxChars: 30 }),
  overlays: Overlays.default({}),
  /** Auto-director: camera motion + pattern interrupts (see brand/PLAYBOOK.md). */
  director: z
    .object({
      enabled: z.boolean().default(true),
      /** Longest a shot may run without a visual change. */
      maxShotMs: z.number().default(2800),
      /** Scale used for "frame change" punch-ins. */
      punchScale: z.number().default(1.14),
      /** Where the face usually is (0..1); zooms grow around this point. */
      focusX: z.number().default(0.5),
      focusY: z.number().default(0.35),
      /** Words (lowercase, no punctuation) that get a snap zoom when spoken (smooth: an eased zoom held to the end of the sentence). */
      emphasis: z.array(z.string()).default([]),
      /**
       * Smooth camera: no timed splits or instant punch-ins. Each take gets a slow push, framing changes only
       * at real cuts (hiding jump cuts), and emphasis words get an eased zoom-in that holds through the sentence.
       */
      smooth: z.boolean().default(false),
      /**
       * rhythm: shot lengths, framing and snap zooms follow the speech energy, sentences and the music beat
       * (src/lab/rhythm.ts); needs `lab analyze`. classic: fixed timer + alternating framing.
       */
      engine: z.enum(["rhythm", "classic"]).default("rhythm"),
      /** Frame on the tracked face (analysis faces) instead of the fixed focusX/focusY. */
      track: z.boolean().default(true),
      /** Auto-detect emphasis words from loudness peaks (on top of `emphasis`). */
      autoEmphasis: z.boolean().default(true),
      /** Headroom: where the eyes sit in the frame (0..1 from the top, e.g. 0.27). Unset = where they are in the source. */
      eyeLine: z.number().optional(),
      /**
       * Whip (motion-blurred slide) and a white flash when the cut changes footage. Off for multi-camera interviews: switching
       * between angles of the same take reads as natural only as a straight cut.
       */
      whip: z.boolean().default(true),
      /** Output ms of single cuts that get a light whip + flash even when `whip` is off (e.g. one scene change). */
      whipAt: z.array(z.number()).optional(),
      /**
       * Camera moves set by the user on the timeline (output ms). When present they replace the engine's shots:
       * the engine never re-decides them. Each shot still frames on the tracked face.
       */
      manual: z.array(ManualShot).optional(),
    })
    .default({ enabled: true, maxShotMs: 2800, punchScale: 1.14, focusX: 0.5, focusY: 0.35, emphasis: [], smooth: false, engine: "rhythm", track: true, autoEmphasis: true }),
  /** Background music from the library (asset) or a footage-root file; ducked under speech. */
  music: z
    .object({
      asset: z.string().optional(),
      file: z.string().optional(),
      volume: z.number().default(0.16),
      duck: z.boolean().default(true),
      /** Fraction of volume kept while someone speaks (default brand/sound.ts MUSIC.duckTo). */
      duckTo: z.number().optional(),
      startMs: z.number().default(0),
      /** Where the music stops on the output timeline (ms); unset = it plays (and loops) to the end of the video. */
      endMs: z.number().optional(),
      /** Offset into the track (ms): line a build-up or drop up with a reveal. */
      offsetMs: z.number().default(0),
      /** "payoff": shift the track so its biggest drop lands on the payoff (overrides offsetMs). */
      align: z.enum(["none", "payoff"]).default("none"),
      /** Cut on the beat: director framing changes snap to the track's beats when a word gap allows. */
      beatSync: z.boolean().default(true),
    })
    .optional(),
  /** Sound design: kit sounds on director/overlay events + manual sound effects. */
  sound: z
    .object({
      auto: z.boolean().default(true),
      /** Multiplier for all sound effects. */
      gain: z.number().default(1),
      /** Placed sound effects. With `auto` off (the user edited the sound track) these are all the sounds. */
      sfx: z.array(z.object({ atMs: z.number(), asset: z.string(), volume: z.number().default(0.3), role: z.string().optional() })).default([]),
      /** Per-video sound picks: role → library asset id (overrides the house kit-<role>). */
      kit: z.record(z.string(), z.string()).default({}),
      /** Per-video loudness of a role, relative to its house level (e.g. { impact: 0.4 } = a quiet hit). */
      roleGain: z.record(z.string(), z.number()).optional(),
      /** The payoff moment (output ms): riser into it, music drops out just before, bass drop on it. Auto when unset. */
      payoffMs: z.number().optional(),
      /** Pull the music out for ~0.5 s before the payoff, then slam back in. */
      drop: z.boolean().default(true),
    })
    .default({ auto: true, gain: 1, sfx: [], kit: {}, drop: true }),
  format: z.enum(FRAMES).default("vertical"),
  outputs: z.array(z.enum(FORMATS)).default(["vertical"]),
  publish: z
    .object({
      caption: z.string().default(""),
      hashtags: z.array(z.string()).default([]),
      platforms: z.array(z.enum(["tiktok", "instagram", "youtube", "facebook", "site"])).default([]),
      scheduledFor: z.string().optional(),
      publishedAt: z.string().optional(),
      links: z.record(z.string(), z.string()).default({}),
    })
    .default({ caption: "", hashtags: [], platforms: [], links: {} }),
  notes: z.string().default(""),
});
export type Project = z.infer<typeof Project>;

/** Props passed to the Remotion composition for a project. */
export type ShortProps = {
  project: Project;
  /** Library assets the project references (see referencedAssets()). */
  assets?: Record<string, import("./library").Asset>;
  /** Word transcripts by footage id (from projects/<id>/transcripts/<footageId>.json). */
  transcripts: Record<string, Word[]>;
  /** Footage analysis by footage id (energy, faces); see src/lab/analysis.ts. */
  analysis?: import("./analysis").Analysis;
  format: (typeof FORMATS)[number];
};
