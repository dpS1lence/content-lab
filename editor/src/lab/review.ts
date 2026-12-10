/**
 * Review channel between Claude and the user (projects/<id>/review.json):
 *  - activity:  what Claude is doing (written via `lab log`)
 *  - decisions: questions with options the user picks in the monitor (written via `lab ask`)
 *  - notes:     timestamped feedback the user leaves on the preview
 */
import { z } from "zod";

export const Preview = z.object({
  type: z.enum(["video", "image", "audio", "text"]),
  /** URL: "/footage/…" for local files, or a remote preview URL. */
  url: z.string().optional(),
  /** Poster/thumbnail for video options. */
  poster: z.string().optional(),
});

export const Option = z.object({
  id: z.string(),
  label: z.string(),
  detail: z.string().optional(),
  preview: Preview.optional(),
});
export type Option = z.infer<typeof Option>;

export const Decision = z.object({
  id: z.string(),
  question: z.string(),
  /** Why it matters / what Claude recommends. */
  context: z.string().optional(),
  options: z.array(Option).min(1),
  /** Option id Claude recommends (highlighted). */
  recommended: z.string().optional(),
  answer: z.string().optional(),
  note: z.string().optional(),
  askedAt: z.string(),
  answeredAt: z.string().optional(),
});
export type Decision = z.infer<typeof Decision>;

export const Activity = z.object({
  at: z.string(),
  text: z.string(),
  kind: z.enum(["step", "done", "warn"]).default("step"),
});
export type Activity = z.infer<typeof Activity>;

export const Note = z.object({
  id: z.string(),
  atMs: z.number(),
  text: z.string(),
  createdAt: z.string(),
  resolved: z.boolean().default(false),
  /** Who left it: you (the monitor) or Gemini (`lab review`). */
  author: z.enum(["you", "gemini"]).default("you"),
});
export type Note = z.infer<typeof Note>;

export const Review = z.object({
  activity: z.array(Activity).default([]),
  decisions: z.array(Decision).default([]),
  notes: z.array(Note).default([]),
  /** Questions the user removed in the monitor (`lab answers` lists them, so Claude doesn't ask the same again unasked). */
  removed: z.array(z.object({ id: z.string(), question: z.string(), at: z.string() })).default([]),
});
export type Review = z.infer<typeof Review>;
