/**
 * Language of messages the Node side shows the user (activity log, errors, CLI output, the monitor's
 * log lines). Source strings are English; translations are in ./i18n.bg.ts. The language comes from
 * the workspace.
 *
 *   t("No such idea “{id}”", { id })   placeholders in {braces}
 */
import bgEditor from "./i18n.editor.bg.ts";
import bgPlanner from "./i18n.bg.ts";
import { LANG } from "./workspace.ts";

const words: Record<string, string> = LANG === "bg" ? { ...bgPlanner, ...bgEditor } : {};

export const t = (en: string, vars?: Record<string, string | number>) => {
  const s = words[en] || en;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
};
