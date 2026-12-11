/**
 * The workspace: everything that belongs to one brand, kept outside the app's code.
 *
 *   <workspace>/
 *     workspace.json      name, language, brand (name, url, tagline, CTA), footage folder
 *     .env                API keys for this brand (optional; the repo's .env is read first)
 *     CLAUDE.md           brand-specific rules for Claude (imported through CLAUDE.local.md)
 *     brand/              context.md (who we are), PLAYBOOK.md, theme.json, vocabulary.json, assets/
 *     inspiration/ memory/            ideas data (memory/profile.md: what works for the creator)
 *     projects/                       editing projects
 *
 * Pick one with LAB_WORKSPACE in the repo's .env (a path; ~ works). Without it the app uses ./workspace,
 * created from examples/workspace on first run. Node only: no imports beyond node builtins, so both the
 * planner and the editor can use it.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { linkDir, linksTo } from "./platform.ts";

export const ROOT = path.resolve(import.meta.dirname, "..");
export const EDITOR = path.join(ROOT, "editor");
export const EXAMPLE = path.join(ROOT, "examples", "workspace");

const expand = (p: string, base: string) => path.resolve(base, p.replace(/^~(?=$|[/\\])/, os.homedir()));

/** Minimal .env loader (no dependency). Never overrides a variable that is already set. */
export const loadEnvFile = (f: string) => {
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
};

loadEnvFile(path.join(ROOT, ".env"));

export const WS = expand(process.env.LAB_WORKSPACE ?? "workspace", ROOT);
if (!fs.existsSync(WS)) {
  if (process.env.LAB_WORKSPACE) throw new Error(`LAB_WORKSPACE points to ${WS}, which doesn't exist.`);
  fs.cpSync(EXAMPLE, WS, { recursive: true });
  console.log(`Created a workspace from the example: ${WS}`);
}
loadEnvFile(path.join(WS, ".env"));

export type Language = "en" | "bg";
export type WorkspaceConfig = {
  name: string;
  /** UI language and the language of everything the AI writes. */
  language: Language;
  /** Where raw footage, work files and exports live (big files, never in git). Relative to the workspace. */
  footage?: string;
  brand: {
    name: string;
    url: string;
    /** One line: what the brand is, for prompts that don't read the whole context file. */
    description: string;
    tagline?: string;
    cta?: string;
  };
};

const DEFAULTS: WorkspaceConfig = {
  name: "workspace",
  language: "en",
  brand: { name: "Brand", url: "example.com", description: "a brand" },
};

const readConfig = (): WorkspaceConfig => {
  const f = path.join(WS, "workspace.json");
  const raw = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as Partial<WorkspaceConfig>) : {};
  return { ...DEFAULTS, ...raw, brand: { ...DEFAULTS.brand, ...raw.brand } };
};

export const config = readConfig();
export const LANG: Language = (process.env.LAB_LANG as Language) || config.language || "en";
/** The language's English name, for prompts ("Write every field in Bulgarian"). */
export const LANG_NAME = ({ en: "English", bg: "Bulgarian" } as const)[LANG];

export const INSPO = path.join(WS, "inspiration");
export const MEMORY = path.join(WS, "memory");
export const PROJECTS = path.join(WS, "projects");
export const BRAND = path.join(WS, "brand");
export const ASSETS = path.join(BRAND, "assets");
export const FOOTAGE_ROOT = expand(process.env.LAB_FOOTAGE ?? config.footage ?? "footage", WS);

/** What the browser apps need to know (GET /api/workspace). */
export const publicConfig = () => ({ name: config.name, language: LANG, brand: config.brand });

const link = (target: string, at: string) => {
  fs.mkdirSync(target, { recursive: true });
  try {
    if (fs.lstatSync(at).isSymbolicLink()) {
      if (linksTo(at, target)) return;
      fs.unlinkSync(at);
    } else return console.warn(`${at} is a real folder, not a link: leaving it alone.`);
  } catch {
    /* doesn't exist yet */
  }
  linkDir(target, at);
};

const writeIfChanged = (f: string, text: string) => {
  if (fs.existsSync(f) && fs.readFileSync(f, "utf8") === text) return;
  fs.writeFileSync(f, text);
};

/**
 * Connect the code to the workspace (runs on every start; cheap and idempotent):
 *  - editor/public/brand → <workspace>/brand/assets, editor/public/footage → the footage folder
 *  - editor/brand/theme.json: the defaults merged with <workspace>/brand/theme.json (the video design tokens)
 *  - CLAUDE.local.md: imports the workspace's CLAUDE.md so Claude Code knows the brand rules
 * `language`: what goes in the theme (saveLanguage passes the new one before the restart).
 */
export const linkWorkspace = (language: Language = LANG) => {
  if (fs.existsSync(EDITOR)) {
    link(ASSETS, path.join(EDITOR, "public", "brand"));
    link(FOOTAGE_ROOT, path.join(EDITOR, "public", "footage"));
    const defaults = JSON.parse(fs.readFileSync(path.join(EDITOR, "brand", "theme.defaults.json"), "utf8"));
    const f = path.join(BRAND, "theme.json");
    const own = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
    const theme = {
      ...defaults,
      ...own,
      color: { ...defaults.color, ...own.color },
      brand: { ...defaults.brand, name: config.brand.name, url: config.brand.url, tagline: config.brand.tagline ?? "", cta: config.brand.cta ?? "", ...own.brand },
      language,
    };
    writeIfChanged(path.join(EDITOR, "brand", "theme.json"), JSON.stringify(theme, null, 2) + "\n");
  }
  const claude = path.join(WS, "CLAUDE.md");
  const local = path.join(ROOT, "CLAUDE.local.md");
  if (fs.existsSync(claude))
    writeIfChanged(local, `<!-- Generated from LAB_WORKSPACE (gitignored). Brand rules for the active workspace: -->\nActive workspace: ${WS}\n\n@${claude}\n`);
};

/**
 * Switch the workspace's language (the БГ / EN switch in the Labs header). Saves it in workspace.json
 * and in the editor's theme. Both servers watch that theme file, so they restart in the new language.
 * Returns an error message when LAB_LANG in .env overrides the workspace.
 */
export const saveLanguage = (language: Language): string | null => {
  if (process.env.LAB_LANG) return `LAB_LANG=${process.env.LAB_LANG} in .env decides the language: remove it to switch here.`;
  const f = path.join(WS, "workspace.json");
  const raw = fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as Partial<WorkspaceConfig>) : {};
  if (raw.language !== language) fs.writeFileSync(f, JSON.stringify({ ...raw, language }, null, 2) + "\n");
  linkWorkspace(language);
  return null;
};
