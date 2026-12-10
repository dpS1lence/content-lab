/** Data model. Everything is plain JSON on disk (plans/, inspiration/, memory/) so Claude can edit it too. */

export const FUNNELS = ["tofu", "mofu", "bofu"] as const;
export type Funnel = (typeof FUNNELS)[number];

export const STATUSES = ["idea", "planned", "ready", "filmed", "posted"] as const;
export type Status = (typeof STATUSES)[number];

/** Shot sizes, from far to close. Drives the sketch framing too. */
export const SHOT_SIZES = ["EWS", "WS", "MS", "MCU", "CU", "ECU", "OTS", "POV", "INSERT"] as const;
export type ShotSize = (typeof SHOT_SIZES)[number];
export const ANGLES = ["eye", "low", "high", "overhead", "dutch", "ground"] as const;
export const MOVES = ["static", "handheld", "push-in", "pull-out", "pan", "tilt", "tracking", "whip", "orbit", "crash-zoom"] as const;

export type Frame = { file: string; provider: string; prompt: string; created: string };

export type Shot = {
  id: string; // stable, e.g. "s1"
  beat: string; // story role: "Hook", "Twist", "Ad", …
  seconds: number; // screen time
  size: ShotSize;
  angle: string;
  move: string;
  lens: string; // phone lens: "0.5x", "1x", "2x", "3x", "selfie"
  location: string; // which setup this is filmed at (used for the shoot order)
  subject: string; // who/what is in frame
  action: string; // what happens, filmable
  dialogue: string; // spoken line / VO ("" if none)
  onScreenText: string; // text overlay ("" if none)
  sound: string; // sfx / music cue
  transition: string; // into the next shot: cut, whip, match-cut, …
  direction: string; // tips for the actor / camera operator
  visual: string; // one-sentence picture description for the sketch
  frames: Frame[]; // generated sketches, newest last
  pick?: string; // chosen frame file
};

export type Stats = {
  postedAt?: string;
  platform?: string;
  url?: string;
  views?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  follows?: number;
  avgWatchPct?: number; // average % watched
  hold3sPct?: number; // % still watching after 3 s
  note?: string; // "what worked / what didn't" in your words
};

export type Plan = {
  id: string;
  title: string;
  status: Status;
  created: string;
  updated: string;
  idea: string; // the raw idea, as typed
  logline: string; // one sentence pitch
  hook: string; // the first 2 seconds, what stops the scroll
  attention: string[]; // extra attention grabbers in the frame
  funnel: Funnel;
  lengthS: number;
  style: string; // tone/visual style
  cast: { name: string; role: string; wardrobe: string }[];
  props: string[];
  locations: string[];
  gear: string[];
  shots: Shot[];
  caption: string;
  hashtags: string[];
  risks: string[]; // what can go wrong on the day + fallback
  rating?: number; // 1-5, your gut
  stats?: Stats;
  source?: { ideaId?: string; inspoIds?: string[] };
  engine?: { llm: string; ms: number };
};

export type Inspo = {
  id: string;
  url?: string;
  platform: "tiktok" | "instagram" | "youtube" | "file" | "other";
  added: string;
  status: "new" | "fetching" | "analyzing" | "done" | "error";
  error?: string;
  note?: string; // why you saved it
  author?: string;
  caption?: string;
  thumb?: string; // file in inspiration/<id>/
  video?: string;
  frames?: string[];
  transcript?: string;
  seen?: string; // what the vision model saw, frame by frame
  breakdown?: {
    hook: string;
    format: string;
    structure: string[];
    grabbers: string[];
    whyItWorks: string;
    stealThis: string; // how to adapt it for the brand
    tags: string[];
  };
  liked?: boolean;
};

export type Idea = {
  id: string;
  created: string;
  batch: string;
  title: string;
  hook: string;
  concept: string;
  grabber: string;
  funnel: Funnel;
  format: string;
  effort: "low" | "medium" | "high";
  why: string;
  bet: "proven" | "experiment"; // builds on what worked, or tries something new
  inspiredBy: string[]; // inspo ids / plan ids
  vote?: 1 | -1;
  votedAt?: string;
  planId?: string;
  engine?: string; // who wrote it: "ollama:gemma4:12b", "claude"…
};

/** "Claude in the chat" mode: the app files a request, Claude answers it with `npm run plan -- add-ideas`. */
export type IdeaRequest = {
  id: string;
  created: string;
  count: number;
  topic?: string;
  funnel?: string;
  wild: number;
  status: "pending" | "done" | "cancelled";
  answered?: string;
};
