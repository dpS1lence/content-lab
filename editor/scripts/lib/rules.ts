/**
 * Editing rules: how THIS creator likes their videos edited, learned from their own picks and notes and kept
 * between videos, so the next edit starts from their taste and not from zero. (memory/profile.md is what works
 * for the audience: ideas. This is the edit: music, sounds, graphics, captions, endings.)
 *
 * <workspace>/memory/editing.md, plain Markdown they can edit freely:
 *   ## Always / ## You like / ## Avoid     one rule per line, ending with the videos it comes from: [video:<id>]
 *
 * `lab start` prints it before every edit, and Gemini's review gets it too. Rules are only ever added or
 * extended here (`lab rules add`); removing one is the creator's call, in the file.
 */
import fs from "node:fs/promises";
import path from "node:path";
import bgEditor from "../../../shared/i18n.editor.bg.ts";
import { t } from "../../../shared/i18n.ts";
import { MEMORY } from "../../../shared/workspace";
import { loadHandoff } from "./handoff";
import { loadReview } from "./review";
import { listProjects } from "./store";

export const RULES_FILE = path.join(MEMORY, "editing.md");

const TITLE = "How you like your videos edited";
const HINT = "Learned from your picks and notes. Claude reads this before every edit. Change or delete anything.";
const SECTIONS = { always: "Always", like: "You like", avoid: "Avoid" } as const;
export type RuleKind = keyof typeof SECTIONS;
export const RULE_KINDS = Object.keys(SECTIONS) as RuleKind[];

/** A heading in every built-in language: the file may have been written before a language switch. */
const headings = (k: RuleKind) => [SECTIONS[k], t(SECTIONS[k]), bgEditor[SECTIONS[k]]].filter(Boolean).map((h) => `## ${h}`);

export const readRules = async (): Promise<string> => {
  try {
    return await fs.readFile(RULES_FILE, "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return "";
    throw e;
  }
};

/** Just the sections that have something in them (no title or hint), for prompts and `lab start`. Empty when there are none. */
export const rulesText = async (): Promise<string> =>
  (await readRules())
    .split(/^(?=## )/m)
    .filter((part) => part.startsWith("## ") && part.split("\n").slice(1).some((l) => l.trim()))
    .map((part) => part.trim())
    .join("\n");

const CITE = /\s*\[video:[^\]]+\]/g;
const bare = (line: string) => line.replace(/^-\s*/, "").replace(CITE, "").trim().toLowerCase();

/** Add a rule, or add the video to a rule that's already there word for word. Everything else in the file stays as it is. */
export const addRule = async (kind: RuleKind, text: string, videoId?: string): Promise<"added" | "extended" | "known"> => {
  const rule = text.replace(/\s+/g, " ").replace(/^-\s*/, "").trim();
  if (!rule) throw new Error("The rule is empty.");
  const cite = videoId ? ` [video:${videoId}]` : "";
  const lines = ((await readRules()) || `# ${t(TITLE)}\n_${t(HINT)}_\n`).trimEnd().split("\n");
  const save = async () => {
    await fs.mkdir(MEMORY, { recursive: true });
    await fs.writeFile(`${RULES_FILE}.tmp`, lines.join("\n") + "\n");
    await fs.rename(`${RULES_FILE}.tmp`, RULES_FILE);
  };

  const same = lines.findIndex((l) => l.startsWith("- ") && bare(l) === bare(rule));
  if (same >= 0) {
    if (!cite || lines[same].includes(cite.trim())) return "known";
    lines[same] += cite;
    await save();
    return "extended";
  }
  let head = lines.findIndex((l) => headings(kind).includes(l.trim()));
  if (head < 0) {
    lines.push("", `## ${t(SECTIONS[kind])}`);
    head = lines.length - 1;
  }
  // After the section's last line of text (its rules may span lines, or it may be empty).
  let end = lines.findIndex((l, i) => i > head && l.startsWith("## "));
  if (end < 0) end = lines.length;
  while (end > head + 1 && !lines[end - 1].trim()) end--;
  lines.splice(end, 0, `- ${rule}${cite}`);
  await save();
  return "added";
};

export type Pick = { video: string; title: string; at: string; question: string; picked: string; over: string[]; note?: string };
export type Said = { video: string; title: string; at: string; text: string };

/** What the creator picked, turned down and wrote, across every video: what the rules are learned from. */
export const gatherPicks = async (only?: string): Promise<{ picks: Pick[]; said: Said[] }> => {
  const picks: Pick[] = [];
  const said: Said[] = [];
  for (const p of await listProjects()) {
    if (only && p.id !== only) continue;
    const from = { video: p.id, title: p.title };
    const r = await loadReview(p.id);
    for (const d of r.decisions) {
      const o = d.options.find((x) => x.id === d.answer);
      if (!o) continue;
      picks.push({ ...from, at: d.answeredAt ?? d.askedAt, question: d.question, picked: o.label, over: d.options.filter((x) => x !== o).map((x) => x.label), note: d.note });
    }
    // Gemini's notes are its opinion, not the creator's taste.
    for (const n of r.notes) if (n.author === "you") said.push({ ...from, at: n.createdAt, text: n.text });
    const h = await loadHandoff(p.id);
    if (h?.text) said.push({ ...from, at: h.at, text: h.text });
  }
  const byDate = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
  return { picks: picks.sort(byDate), said: said.sort(byDate) };
};
