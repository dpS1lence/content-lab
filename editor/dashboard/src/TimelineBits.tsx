/** Small building blocks of the timeline editor: labels, icons, filmstrip tiles, waveforms. */
import { t } from "./i18n";
import type { OverlayKind } from "../../src/lab/ops";
import type { Filmstrip as Strip } from "../../scripts/lib/strips";

export type Sel =
  | { t: "clip"; i: number }
  | { t: "word"; fromMs: number; toMs: number; text: string }
  | { t: "shot"; i: number }
  | { t: "ov"; k: OverlayKind; i: number }
  | { t: "end" }
  | { t: "sfx"; i: number }
  | { t: "music" }
  | null;

export const LEVEL_BG: Record<string, string> = { wide: t("Wide shot"), medium: t("Medium shot"), tight: t("Tight shot") };
export const LEVEL_SHORT: Record<string, string> = { wide: t("Wide"), medium: t("Medium"), tight: t("Tight") };
export const KIND_BG: Record<string, string> = {
  none: t("no movement"),
  push: t("slow push in"),
  pull: t("slow pull out"),
  punch: t("sharp punch in"),
  snap: t("snap zoom"),
  shake: t("shake"),
  whip: t("fast transition"),
  soft: t("soft transition"),
};
export const ROLE_BG: Record<string, string> = {
  impact: t("Impact"),
  zoom: t("Zoom whoosh"),
  whoosh: t("Transition whoosh"),
  pop: t("Pop"),
  riser: t("Riser"),
  drop: t("Bass hit"),
  chime: t("Chime"),
  click: t("Click"),
  swish: t("Swish"),
  ding: t("Ding"),
  typing: t("Typing"),
  cash: t("Cash register"),
  notify: t("Notification"),
  flip: t("Page flip"),
  stamp: t("Stamp"),
  confetti: t("Confetti"),
  ring: t("Ringing"),
  print: t("Printer"),
};
export const OVERLAY_NAME: Record<OverlayKind, string> = {
  elements: t("Element"),
  devices: t("The app on screen"),
  motion: t("Animated scene"),
  broll: "B-roll",
  stickers: t("Sticker"),
  lowerThirds: t("Name caption"),
  callouts: t("Callout text"),
  titleCards: t("Title card"),
  zooms: t("Zoom"),
  graphics: t("Graphic"),
  inScene: t("Effect behind people"),
  explainers: t("Circle animation"),
};

/** 0:03.2 */
export const fmt = (ms: number) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};
export const secs = (ms: number) => `${(ms / 1000).toFixed(2)} s`;

const ICONS: Record<string, string> = {
  play: "M6 4l14 8-14 8z",
  pause: "M6 4h4v16H6zM14 4h4v16h-4z",
  undo: "M9 7L4 12l5 5M4 12h10a6 6 0 010 12h-2",
  redo: "M15 7l5 5-5 5M20 12H10a6 6 0 000 12h2",
  cut: "M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  magnet: "M6 3v8a6 6 0 0012 0V3h-4v8a2 2 0 01-4 0V3zM6 7h4M14 7h4",
  link: "M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1",
  plus: "M12 5v14M5 12h14",
  lock: "M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z",
  auto: "M12 3l2.2 5.3L20 9l-4.3 3.9L17 19l-5-3-5 3 1.3-6.1L4 9l5.8-.7z",
  history: "M4 12a8 8 0 108-8 8 8 0 00-6 2.7L4 8M4 4v4h4M12 8v4l3 2",
  send: "M4 12l16-8-6 16-3-7z",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  close: "M6 6l12 12M18 6L6 18",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 9h4M4 15h4M16 9h4M16 15h4",
  mic: "M12 3a3 3 0 00-3 3v6a3 3 0 006 0V6a3 3 0 00-3-3zM6 11a6 6 0 0012 0M12 17v4",
  camera: "M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
  layers: "M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17l9 5 9-5",
  bell: "M6 16V11a6 6 0 0112 0v5l2 2H4zM10 20a2 2 0 004 0",
  music: "M9 18V5l11-2v13M9 18a3 3 0 11-3-3 3 3 0 013 3zM20 16a3 3 0 11-3-3 3 3 0 013 3z",
};
export const Icon: React.FC<{ n: keyof typeof ICONS | string; size?: number; fill?: boolean }> = ({ n, size = 16, fill }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={fill ? 0 : 1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={ICONS[n] ?? ""} />
  </svg>
);

/** Frames of the footage along a clip: each tile shows the frame at its own moment. */
export const Filmstrip: React.FC<{ strip?: Strip; inMs: number; widthPx: number; pxPerMs: number; height: number }> = ({ strip, inMs, widthPx, pxPerMs, height }) => {
  if (!strip || widthPx < 2) return null;
  const tw = (strip.tileW / strip.tileH) * height;
  const n = Math.min(400, Math.ceil(widthPx / tw));
  return (
    <div className="ed-strip" aria-hidden>
      {Array.from({ length: n }, (_, k) => {
        const t = inMs + (k * tw + tw / 2) / pxPerMs;
        const idx = Math.max(0, Math.min(strip.count - 1, Math.round(t / strip.intervalMs)));
        return <i key={k} style={{ left: k * tw, width: tw + 0.5, backgroundImage: `url(${strip.url})`, backgroundSize: `${strip.count * tw}px ${height}px`, backgroundPosition: `${-idx * tw}px 0` }} />;
      })}
    </div>
  );
};

/** Mirrored loudness waveform from dB samples. */
export const Wave: React.FC<{ db: number[]; color?: string }> = ({ db, color = "currentColor" }) => {
  if (!db.length) return null;
  const v = (x: number) => Math.max(0.03, Math.min(1, (x + 52) / 44));
  const top = db.map((x, i) => `${i},${50 - v(x) * 46}`);
  const bottom = db.map((x, i) => `${i},${50 + v(x) * 46}`).reverse();
  return (
    <svg className="ed-wave" viewBox={`0 0 ${Math.max(1, db.length - 1)} 100`} preserveAspectRatio="none" aria-hidden>
      <polygon points={[...top, ...bottom].join(" ")} fill={color} />
    </svg>
  );
};
