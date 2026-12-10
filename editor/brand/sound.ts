/**
 * Sonic identity: one sound per motion/overlay event, used in every video.
 * Assets live in the library as "kit-<role>" (built by `lab kit` from CC0 Freesound sounds;
 * swap any of them in the dashboard Library). Volumes are relative to speech (1 = speech level).
 */
export const SOUND_ROLES = {
  whoosh: { use: "Whip transition to new footage / B-roll", volume: 0.32, query: "whoosh swish fast", seconds: [0.2, 1.4] },
  pop: { use: "Sticker appears", volume: 0.38, query: "pop bubble", seconds: [0.05, 0.6] },
  click: { use: "Callout appears", volume: 0.3, query: "ui click soft", seconds: [0.03, 0.4] },
  swish: { use: "Lower third slides in", volume: 0.22, query: "swish soft short", seconds: [0.15, 1.0] },
  ding: { use: "Title card / re-hook", volume: 0.3, query: "ding notification", seconds: [0.3, 2.0] },
  impact: { use: "Hook on frame 1", volume: 0.26, query: "impact hit cinematic", seconds: [0.3, 2.5] },
  zoom: { use: "Snap zoom on emphasis word", volume: 0.2, query: "whoosh", seconds: [0.15, 0.7] },
  chime: { use: "End card / logo", volume: 0.34, query: "success chime", seconds: [0.5, 3.0] },
  typing: { use: "Screen-recording demos (manual)", volume: 0.25, query: "keyboard typing", seconds: [1, 8] },
  cash: { use: "Payments topic / a price appears", volume: 0.3, query: "cash register", seconds: [0.3, 3.0] },
  notify: { use: "A message / notification lands", volume: 0.3, query: "notification pop message", seconds: [0.1, 1.0] },
  flip: { use: "A page / month flips", volume: 0.28, query: "page flip", seconds: [0.2, 2.5] },
  /** Starts `leadMs` before its cue so the rise lands exactly on the reveal. */
  riser: { use: "Build-up into the big reveal (kept low: a felt swell under the voice, not a sound you notice)", volume: 0.1, query: "riser", seconds: [2.5, 4.5], leadMs: 3000 },
  stamp: { use: "The price / verdict stamps in", volume: 0.36, query: "stamp", seconds: [0.3, 1.6] },
  confetti: { use: "Confetti burst", volume: 0.3, query: "party popper", seconds: [0.3, 1.5] },
  ring: { use: "Phone rings (call-back promise)", volume: 0.26, query: "phone ring short", seconds: [0.2, 5.5] },
  print: { use: "A receipt line prints", volume: 0.26, query: "receipt printer", seconds: [0.3, 2.0] },
  /** The payoff lands: a sub drop / bass hit right as the music slams back in. */
  drop: { use: "Bass drop on the payoff", volume: 0.34, query: "sub drop bass hit", seconds: [0.5, 3.0] },
} as const;

export type SoundRole = keyof typeof SOUND_ROLES;
export const kitId = (role: SoundRole) => `kit-${role}`;

/** Music bed defaults. */
export const MUSIC = {
  volume: 0.16, // under speech, before ducking
  duckTo: 0.35, // fraction of volume while someone is speaking
  fadeInMs: 400,
  fadeOutMs: 700,
} as const;
