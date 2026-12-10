/**
 * One undo history per video, shared by the timeline editor and Claude (`lab edit`). Each entry keeps the
 * project as it was before the change, who made it and a short label. Lives with the footage (not in git):
 * <footage root>/<id>/work/history.json
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Project } from "../../src/lab/schema";
import { loadProject, saveProject, workDir } from "./store";

export type Who = "you" | "claude";
type Entry = { at: string; by: Who; label: string; project: Project };
type Store = { undo: Entry[]; redo: Entry[] };
export type HistoryView = { undo: { at: string; by: Who; label: string }[]; redo: number };

const MAX = 80;
const file = (id: string) => path.join(workDir(id), "history.json");
const read = async (id: string): Promise<Store> => {
  try {
    return JSON.parse(await fs.readFile(file(id), "utf8")) as Store;
  } catch {
    return { undo: [], redo: [] };
  }
};
const write = async (id: string, s: Store) => {
  await fs.mkdir(workDir(id), { recursive: true });
  await fs.writeFile(file(id) + ".tmp", JSON.stringify(s));
  await fs.rename(file(id) + ".tmp", file(id));
};
const view = (s: Store): HistoryView => ({ undo: s.undo.map(({ at, by, label }) => ({ at, by, label })), redo: s.redo.length });

export const loadHistory = async (id: string) => view(await read(id));

/** Save `next` as the project, remembering `before` as an undo step. */
export const commitEdit = async (before: Project, next: Project, by: Who, label: string) => {
  const s = await read(before.id);
  s.undo = [...s.undo, { at: new Date().toISOString(), by, label, project: before }].slice(-MAX);
  s.redo = [];
  const saved = await saveProject(next);
  await write(before.id, s);
  return { project: saved, history: view(s) };
};

const step = async (id: string, from: "undo" | "redo") => {
  const s = await read(id);
  const e = s[from].pop();
  if (!e) return { project: await loadProject(id), history: view(s) };
  const current = await loadProject(id);
  s[from === "undo" ? "redo" : "undo"].push({ ...e, project: current });
  const saved = await saveProject(e.project);
  await write(id, s);
  return { project: saved, history: view(s), label: e.label, by: e.by };
};
export const undoEdit = (id: string) => step(id, "undo");
export const redoEdit = (id: string) => step(id, "redo");
