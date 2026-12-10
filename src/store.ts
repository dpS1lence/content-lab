/** Files on disk. plans/<id>/plan.json, inspiration/<id>/item.json, memory/*. */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { Idea, IdeaRequest, Inspo, Plan } from "./types.ts";

export { BRAND, INSPO, MEMORY, PLANS, PROJECTS, ROOT as REPO, EDITOR as VIDEO_LAB } from "../shared/workspace.ts";
import { INSPO, MEMORY, PLANS, linkWorkspace } from "../shared/workspace.ts";
import { t } from "../shared/i18n.ts";
linkWorkspace();

const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ж: "zh", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p",
  р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "sht", ъ: "a", ь: "y", ю: "yu", я: "ya",
};
export const slug = (s: string) =>
  s
    .toLowerCase()
    .split("")
    .map((c) => TRANSLIT[c] ?? c)
    .join("")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48) || "untitled";

export const now = () => new Date().toISOString();
const month = () => new Date().toISOString().slice(0, 7);

export const readJson = async <T>(f: string, fallback: T): Promise<T> => {
  try {
    return JSON.parse(await fsp.readFile(f, "utf8")) as T;
  } catch {
    return fallback;
  }
};
/** Atomic write so the live UI never reads half a file. */
export const writeJson = async (f: string, data: unknown) => {
  await fsp.mkdir(path.dirname(f), { recursive: true });
  const tmp = `${f}.${process.pid}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(data, null, 2) + "\n");
  await fsp.rename(tmp, f);
};

const uniqueDir = (root: string, base: string) => {
  let id = base;
  for (let n = 2; fs.existsSync(path.join(root, id)); n++) id = `${base}-${n}`;
  return id;
};

// ── Plans ────────────────────────────────────────────────────────────────
export const planDir = (id: string) => path.join(PLANS, id);
export const planFile = (id: string) => path.join(planDir(id), "plan.json");
export const framesDir = (id: string) => path.join(planDir(id), "frames");
export const newPlanId = (title: string) => uniqueDir(PLANS, `${month()}-${slug(title)}`);

export const loadPlan = async (id: string) => {
  const p = await readJson<Plan | null>(planFile(id), null);
  if (!p) throw new Error(t("No plan “{id}”", { id }));
  return p;
};
export const savePlan = async (p: Plan) => {
  p.updated = now();
  await writeJson(planFile(p.id), p);
  return p;
};
export const listPlans = async () => {
  if (!fs.existsSync(PLANS)) return [];
  const ids = (await fsp.readdir(PLANS)).filter((d) => fs.existsSync(planFile(d)));
  const ps = await Promise.all(ids.map((id) => readJson<Plan | null>(planFile(id), null)));
  return (ps.filter(Boolean) as Plan[]).sort((a, b) => b.updated.localeCompare(a.updated));
};

// ── Inspiration ──────────────────────────────────────────────────────────
export const inspoDir = (id: string) => path.join(INSPO, id);
export const inspoFile = (id: string) => path.join(inspoDir(id), "item.json");
export const newInspoId = (hint: string) => uniqueDir(INSPO, `${new Date().toISOString().slice(0, 10)}-${slug(hint).slice(0, 30)}`);
export const loadInspo = async (id: string) => {
  const x = await readJson<Inspo | null>(inspoFile(id), null);
  if (!x) throw new Error(t("No reference “{id}”", { id }));
  return x;
};
export const saveInspo = (x: Inspo) => writeJson(inspoFile(x.id), x).then(() => x);
export const listInspo = async () => {
  if (!fs.existsSync(INSPO)) return [];
  const ids = (await fsp.readdir(INSPO)).filter((d) => fs.existsSync(inspoFile(d)));
  const xs = await Promise.all(ids.map((id) => readJson<Inspo | null>(inspoFile(id), null)));
  return (xs.filter(Boolean) as Inspo[]).sort((a, b) => b.added.localeCompare(a.added));
};

// ── Memory ───────────────────────────────────────────────────────────────
export const IDEAS_FILE = path.join(MEMORY, "ideas.json");
export const LEARNINGS_FILE = path.join(MEMORY, "learnings.md");
export const loadIdeas = () => readJson<Idea[]>(IDEAS_FILE, []);
export const REQUESTS_FILE = path.join(MEMORY, "requests.json");
export const loadRequests = () => readJson<IdeaRequest[]>(REQUESTS_FILE, []);
export const saveRequests = (xs: IdeaRequest[]) => writeJson(REQUESTS_FILE, xs);
export const saveIdeas = (xs: Idea[]) => writeJson(IDEAS_FILE, xs);
export const readText = async (f: string) => (fs.existsSync(f) ? fsp.readFile(f, "utf8") : "");

/** Activity log the UI shows ("what the engine is doing"). Newest first, capped. */
const LOG_FILE = path.join(MEMORY, "activity.json");
export type LogLine = { at: string; text: string; kind?: "done" | "warn" | "work"; ref?: string };
export const log = async (text: string, kind?: LogLine["kind"], ref?: string) => {
  const xs = await readJson<LogLine[]>(LOG_FILE, []);
  xs.unshift({ at: now(), text, kind, ref });
  await writeJson(LOG_FILE, xs.slice(0, 200));
  if (process.env.LAB_QUIET !== "1") console.log(`${kind === "warn" ? "!" : "·"} ${text}`);
};
export const readLog = () => readJson<LogLine[]>(LOG_FILE, []);
