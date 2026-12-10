/**
 * Language of text that ends up in the video or in the editor's own data (end cards, scene labels,
 * default captions, history labels, check messages). Source strings are English; translations are in
 * ./i18n.bg.ts. Works in the Remotion bundle, the dashboard and Node alike.
 *
 *   t("Free")                      → "Безплатно" when the workspace is Bulgarian
 *   t("{n} months", { n: 3 })      → placeholders in {braces}
 */
import bg from "./i18n.bg";
import theme from "./theme.json";

export type Lang = "en" | "bg";
export const lang = (theme.language ?? "en") as Lang;
const words: Record<string, string> = lang === "bg" ? bg : {};

export const t = (en: string, vars?: Record<string, string | number>) => {
  const s = words[en] || en;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
};

/** Pick per language when a phrase isn't a straight translation (word lists, regexes). */
export const pick = <T,>(byLang: Partial<Record<Lang, T>> & { en: T }): T => byLang[lang] ?? byLang.en;
