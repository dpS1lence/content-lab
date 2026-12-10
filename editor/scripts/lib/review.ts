/** Node-side review.json I/O (shared by the CLI and the monitor server). */
import fs from "node:fs/promises";
import path from "node:path";
import { Review, type Activity, type Decision, type Note } from "../../src/lab/review";
import { t } from "../../../shared/i18n.ts";
import { projectDir } from "./store";

const file = (id: string) => path.join(projectDir(id), "review.json");

export const loadReview = async (id: string): Promise<Review> => {
  try {
    return Review.parse(JSON.parse(await fs.readFile(file(id), "utf8")));
  } catch {
    return Review.parse({});
  }
};

const save = async (id: string, r: Review) => {
  await fs.mkdir(projectDir(id), { recursive: true });
  const tmp = `${file(id)}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(r, null, 2) + "\n");
  await fs.rename(tmp, file(id));
  return r;
};

/** Serialize read-modify-write per process so concurrent log() calls don't clobber each other. */
let chain: Promise<unknown> = Promise.resolve();
const update = (id: string, fn: (r: Review) => void) => {
  const next = chain.then(async () => {
    const r = await loadReview(id);
    fn(r);
    return save(id, r);
  });
  chain = next.catch(() => undefined);
  return next;
};

export const log = (id: string, text: string, kind: Activity["kind"] = "step") =>
  update(id, (r) => {
    r.activity.push({ at: new Date().toISOString(), text, kind });
    r.activity = r.activity.slice(-200);
  });

export const ask = (id: string, d: Omit<Decision, "askedAt">) =>
  update(id, (r) => {
    r.decisions = [...r.decisions.filter((x) => x.id !== d.id), { ...d, askedAt: new Date().toISOString() }];
  });

export const answer = (id: string, decisionId: string, optionId: string, note?: string) =>
  update(id, (r) => {
    const d = r.decisions.find((x) => x.id === decisionId);
    if (!d) throw new Error(`No decision ${decisionId}`);
    if (!d.options.some((o) => o.id === optionId)) throw new Error(`No option ${optionId}`);
    d.answer = optionId;
    d.note = note || d.note;
    d.answeredAt = new Date().toISOString();
    const label = d.options.find((o) => o.id === optionId)!.label;
    r.activity.push({ at: d.answeredAt, text: `You picked “${label}” for: ${d.question}`, kind: "done" });
  });

/** The user removed a question in the monitor (asked or answered). `lab answers` lists it under "Removed by you"; the activity log keeps a line. */
export const removeDecision = (id: string, decisionId: string) =>
  update(id, (r) => {
    const d = r.decisions.find((x) => x.id === decisionId);
    if (!d) throw new Error(`No decision ${decisionId}`);
    r.decisions = r.decisions.filter((x) => x.id !== decisionId);
    const at = new Date().toISOString();
    r.removed = [...r.removed.filter((x) => x.id !== decisionId), { id: d.id, question: d.question, at }].slice(-50);
    r.activity.push({ at, text: t("You removed the question: {q}", { q: d.question }), kind: "warn" });
  });

export const addNote = (id: string, atMs: number, text: string, author: Note["author"] = "you") =>
  update(id, (r) => {
    const n: Note = { id: `n${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, atMs, text, createdAt: new Date().toISOString(), resolved: false, author };
    r.notes.push(n);
  });

/** Replace Gemini's open notes with a fresh review's (resolved ones stay as history). */
export const replaceGeminiNotes = (id: string, notes: { atMs: number; text: string }[]) =>
  update(id, (r) => {
    r.notes = r.notes.filter((n) => n.author !== "gemini" || n.resolved);
    const now = Date.now();
    notes.forEach((x, i) =>
      r.notes.push({ id: `g${(now + i).toString(36)}`, atMs: x.atMs, text: x.text, createdAt: new Date().toISOString(), resolved: false, author: "gemini" }),
    );
    r.notes.sort((a, b) => a.atMs - b.atMs);
  });

export const setNoteResolved = (id: string, noteId: string, resolved: boolean) =>
  update(id, (r) => {
    const n = r.notes.find((x) => x.id === noteId);
    if (n) n.resolved = resolved;
  });
