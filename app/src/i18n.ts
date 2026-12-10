/**
 * UI language. Source strings are English; translations live in ./i18n/<lang>.*.ts (each exports a
 * default Record<English, translation>; every file in that folder is picked up automatically).
 * The language comes from the workspace (GET /api/workspace) and is set once before the first render.
 *
 *   t("Make this video →")                     → "Направи това видео →" when the workspace is Bulgarian
 *   t("{n} videos", { n: 6 })                  → placeholders in {braces}
 *   t(n === 1 ? "{n} idea" : "{n} ideas", { n })  plurals: pick the English form, both get translated
 *   t("Edit|tab")                              → "Edit": text after "|" is context, for words that
 *                                                translate differently (the Edit tab vs an Edit button)
 */
export type Lang = "en" | "bg";

const dicts = import.meta.glob<{ default: Record<string, string> }>("./i18n/*.ts", { eager: true });
const table = (l: Lang) => Object.assign({}, ...Object.entries(dicts).filter(([f]) => f.includes(`/${l}.`)).map(([, m]) => m.default)) as Record<string, string>;

export let lang: Lang = "en";
let words: Record<string, string> = {};
export const setLang = (l: Lang) => {
  lang = l;
  words = l === "en" ? {} : table(l);
  document.documentElement.lang = l;
};

export const t = (en: string, vars?: Record<string, string | number>) => {
  const s = words[en] || en.replace(/\|.*$/, "");
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
};

/** Dates and numbers in the workspace's locale. */
export const locale = () => (lang === "bg" ? "bg-BG" : "en-GB");
