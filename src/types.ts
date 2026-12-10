/** Data model. Everything is plain JSON on disk (inspiration/, memory/) so Claude can edit it too. */

export const FUNNELS = ["tofu", "mofu", "bofu"] as const;
export type Funnel = (typeof FUNNELS)[number];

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
  hook: string; // seconds 0-2: what we see and hear
  concept: string;
  /** What to film, in order: what the camera sees + what's said. */
  shots?: string[];
  funnel: Funnel;
  format: string;
  effort: "low" | "medium" | "high";
  why: string; // the evidence: "remix of [video:…] (3.9× usual), but …"
  bet: "proven" | "experiment"; // a remix of what worked for this creator, or something new to test
  inspiredBy: string[]; // what it builds on: "video:<id>", "post:<id>" or a saved reference's id
  vote?: 1 | -1;
  votedAt?: string;
  /** The video made from it (editor project id): its results come back to the idea. */
  videoId?: string;
  engine?: string; // who wrote it: "ollama:gemma4:12b", "claude"…
  /** Older ideas only. */
  grabber?: string;
  planId?: string;
};

/** "Claude in the chat" mode: the app files a request, Claude answers it with `npm run plan -- add-ideas` (or `set-profile`). */
export type IdeaRequest = {
  id: string;
  /** "ideas" (default) or "profile": rebuild what works for you. */
  kind?: "ideas" | "profile";
  created: string;
  count: number;
  topic?: string;
  funnel?: string;
  wild: number;
  status: "pending" | "done" | "cancelled";
  answered?: string;
};
