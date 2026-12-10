/**
 * Timeline hand-off: the user arranges the edit on the monitor's timeline (edits save straight to
 * project.json), then sends it to Claude with a note. Claude reads what changed since the last hand-off
 * (`lab timeline <id>`), cleans up around it and marks it done.
 *
 * Files (projects/<id>/timeline/):
 *   base.json     project as it was before the user's first timeline edit since the last hand-off
 *   handoff.json  the open hand-off: note + change list
 */
import fs from "node:fs/promises";
import path from "node:path";
import type { Project } from "../../src/lab/schema";
import { projectDir } from "./store";

export type Handoff = { at: string; text: string; changes: string[]; status: "open" | "done"; doneAt?: string };

const dir = (id: string) => path.join(projectDir(id), "timeline");
const baseFile = (id: string) => path.join(dir(id), "base.json");
const handoffFile = (id: string) => path.join(dir(id), "handoff.json");

const readJson = async <T,>(file: string): Promise<T | undefined> => {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return undefined;
  }
};

/** Keep the pre-edit project once, so the hand-off can say what the user changed. */
export const ensureBase = async (before: Project) => {
  if (await readJson(baseFile(before.id))) return;
  await fs.mkdir(dir(before.id), { recursive: true });
  await fs.writeFile(baseFile(before.id), JSON.stringify(before, null, 2));
};

export const loadHandoff = (id: string) => readJson<Handoff>(handoffFile(id));

export const createHandoff = async (p: Project, text: string): Promise<Handoff> => {
  const base = (await readJson<Project>(baseFile(p.id))) ?? p;
  const h: Handoff = { at: new Date().toISOString(), text: text.trim(), changes: describeChanges(base, p), status: "open" };
  await fs.mkdir(dir(p.id), { recursive: true });
  await fs.writeFile(handoffFile(p.id), JSON.stringify(h, null, 2));
  return h;
};

/** Claude finished the hand-off: close it and start a fresh base from the current project. */
export const closeHandoff = async (p: Project) => {
  const h = await loadHandoff(p.id);
  if (h) await fs.writeFile(handoffFile(p.id), JSON.stringify({ ...h, status: "done", doneAt: new Date().toISOString() }, null, 2));
  await fs.rm(baseFile(p.id), { force: true });
};

const s = (ms: number) => `${(ms / 1000).toFixed(2)}s`;

/** One line per item on each track, so a plain diff of lines reads as "what moved". */
export const describeTracks = (p: Project): Record<string, string[]> => {
  const o = p.overlays;
  let t = 0;
  const clips = p.clips.map((c) => {
    const line = `${s(t)} ${c.footageId} [${s(c.inMs)}–${s(c.outMs)}] (${s(c.outMs - c.inMs)})`;
    t += c.outMs - c.inMs;
    return line;
  });
  const timed = (kind: string, list: { atMs: number; durationMs: number }[], label: (x: never) => string) =>
    list.map((x) => `${kind} ${label(x as never)} @${s(x.atMs)} for ${s(x.durationMs)}`);
  return {
    clips,
    camera: p.director.manual ? p.director.manual.map((m) => `${s(m.startMs)}–${s(m.endMs)} ${m.kind} ${m.level}`) : ["(auto)"],
    sounds: [
      p.sound.auto ? "(auto events)" : "(manual)",
      ...p.sound.sfx.map((x) => `${x.role ?? "sfx"} ${x.asset} @${s(x.atMs)} vol ${x.volume.toFixed(2)}`),
    ],
    music: p.music ? [`${p.music.asset ?? p.music.file ?? "?"} offset ${s(p.music.offsetMs)} align ${p.music.align} vol ${p.music.volume}`] : ["(none)"],
    overlays: [
      ...timed("element", o.elements, (x: { asset: string }) => x.asset),
      ...timed("devices", o.devices, (x: { screens?: string }) => x.screens ?? ""),
      ...timed("motion", o.motion, (x: { kind: string }) => x.kind),
      ...timed("broll", o.broll, (x: { src?: string; asset?: string }) => x.asset ?? x.src ?? ""),
      ...timed("sticker", o.stickers, (x: { src: string }) => x.src),
      ...timed("lowerThird", o.lowerThirds, (x: { name: string }) => x.name),
      ...timed("callout", o.callouts, (x: { text?: string }) => x.text ?? ""),
      ...timed("titleCard", o.titleCards, (x: { title?: string; text?: string }) => x.title ?? x.text ?? ""),
      `endCard ${o.endCard.enabled ? o.endCard.style : "off"} for ${s(o.endCard.durationMs)}`,
    ],
  };
};

export const describeChanges = (before: Project, after: Project): string[] => {
  const a = describeTracks(before);
  const b = describeTracks(after);
  const out: string[] = [];
  for (const track of Object.keys(b)) {
    const was = new Set(a[track] ?? []);
    const now = new Set(b[track]);
    const removed = (a[track] ?? []).filter((x) => !now.has(x));
    const added = b[track].filter((x) => !was.has(x));
    if (!removed.length && !added.length) continue;
    out.push(`[${track}]`);
    for (const x of removed) out.push(`  - ${x}`);
    for (const x of added) out.push(`  + ${x}`);
  }
  return out;
};
