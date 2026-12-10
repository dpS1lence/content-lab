/** Localised labels for the values stored in the JSON (which stay as short English codes). Maps hold English source strings, translated at call time. */
import { t } from "./i18n";

const map = (m: Record<string, string>) => (v?: string) => (v ? (m[v] ? t(m[v]) : v) : "");

export const sizeBg = map({
  EWS: "Extreme wide shot",
  WS: "Wide shot",
  MS: "Medium shot",
  MCU: "Medium close-up",
  CU: "Close-up",
  ECU: "Detail",
  OTS: "Over the shoulder",
  POV: "First person",
  INSERT: "Insert (object)",
});

export const angleBg = map({
  eye: "eye level",
  low: "low angle",
  high: "high angle",
  overhead: "bird's-eye view",
  dutch: "tilted",
  ground: "from the ground",
});

export const moveBg = map({
  static: "static",
  handheld: "handheld",
  "push-in": "push-in",
  "pull-out": "pull-out",
  pan: "pan",
  tilt: "tilt",
  tracking: "tracking",
  whip: "whip pan",
  orbit: "orbit",
  "crash-zoom": "crash zoom",
});

export const lensBg = map({ selfie: "selfie" });

export const statusBg = map({ idea: "idea", planned: "planned", ready: "ready to film", filmed: "filmed", posted: "posted" });

export const funnelBg = map({ tofu: "Reach (TOFU)", mofu: "Trust (MOFU)", bofu: "Sale (BOFU)" });

export const effortBg = map({ low: "easy", medium: "medium", high: "hard" });

export const platformBg = map({ tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", file: "file", other: "other", facebook: "Facebook" });

/** "Close-up · low angle · handheld · 1x" */
export const techBg = (s: { size: string; angle: string; move: string; lens: string }) => [sizeBg(s.size), angleBg(s.angle), moveBg(s.move), lensBg(s.lens)].join(" · ");

/** "3 ideas": pass the English singular and plural words (both are translated). */
export const plural = (n: number, one: string, many: string) => `${n} ${t(n === 1 ? one : many)}`;
