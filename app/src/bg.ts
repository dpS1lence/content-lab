/** Localised labels for the values stored in the JSON (which stay as short English codes). Maps hold English source strings, translated at call time. */
import { t } from "./i18n";

const map = (m: Record<string, string>) => (v?: string) => (v ? (m[v] ? t(m[v]) : v) : "");

export const funnelBg = map({ tofu: "Reach (TOFU)", mofu: "Trust (MOFU)", bofu: "Sale (BOFU)" });

export const effortBg = map({ low: "easy", medium: "medium", high: "hard" });

export const platformBg = map({ tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", file: "file", other: "other", facebook: "Facebook" });

/** "3 ideas": pass the English singular and plural words (both are translated). */
export const plural = (n: number, one: string, many: string) => `${n} ${t(n === 1 ? one : many)}`;
