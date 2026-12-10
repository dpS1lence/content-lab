/// <reference types="vite/client" />
/**
 * UI language of the monitor and the timeline. Source strings are English; translations live in
 * ./i18n/<lang>.*.ts (each exports a default Record<English, translation>; picked up automatically).
 * The language comes from the active workspace (brand/theme.json, generated on start).
 *
 *   t("Render")                     → "Рендерирай" when the workspace is Bulgarian
 *   t("{n} clips", { n: 3 })        → placeholders in {braces}
 *   t("Edit|tab")                  → "Edit": text after "|" is context, for words that translate differently
 */
import theme from "../../brand/theme.json";

export type Lang = "en" | "bg";
export const lang = (theme.language ?? "en") as Lang;

const dicts = import.meta.glob<{ default: Record<string, string> }>("./i18n/*.ts", { eager: true });
const words: Record<string, string> =
  lang === "en" ? {} : Object.assign({}, ...Object.entries(dicts).filter(([f]) => f.includes(`/${lang}.`)).map(([, m]) => m.default));

export const t = (en: string, vars?: Record<string, string | number>) => {
  const s = words[en] || en.replace(/\|.*$/, "");
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
};

export const locale = () => (lang === "bg" ? "bg-BG" : "en-GB");
