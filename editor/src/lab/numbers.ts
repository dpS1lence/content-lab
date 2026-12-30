/** Number graphics (pure): their data, their box for placement, and how a value is written. Drawn by src/ds/Numbers.tsx. */
import { lang } from "../../brand/i18n";
import { numbers as T, unit } from "../../brand/tokens";
import type { Shot } from "./director";
import { faceBoxDuring } from "./framing";
import { autoPlace, overlayBoxes, type Box } from "./place";
import { isNumberKind, type NumberKind, type Project } from "./schema";

/** 12500 → "12,500" (en) / "12 500" (bg). Fixed decimals, so the width doesn't jump while it counts. */
export const formatNumber = (n: number, decimals = 0) => {
  const [int, dec] = Math.abs(n).toFixed(decimals).split(".");
  const grouped = int.length > (lang === "bg" ? 4 : 3) ? int.replace(/\B(?=(\d{3})+$)/g, lang === "bg" ? "\u00a0" : ",") : int;
  const sign = n < 0 && Number(n.toFixed(decimals)) !== 0 ? "−" : "";
  return `${sign}${grouped}${dec ? (lang === "bg" ? "," : ".") + dec : ""}`;
};

/** The card's size (px at 1080 wide): what auto placement keeps clear of the face. */
export const numberBoxPx = (kind: NumberKind, props: Record<string, unknown>): { w: number; h: number } => {
  const w = typeof props.size === "number" ? props.size : T.width[kind];
  const k = w / T.width[kind];
  const title = props.title ? T.title * 1.25 + 18 : 0;
  const inner =
    kind === "counter"
      ? T.value * 1.05 + (props.label ? T.label * 1.25 * 2 + 10 : 0)
      : kind === "bars"
        ? title + (Array.isArray(props.items) ? props.items.length : 3) * (T.label * 1.25 + 8 + T.barHeight + T.barGap) - T.barGap
        : title + T.tipValue * 1.1 + 14 + T.plotHeight + (props.startLabel || props.endLabel ? T.label * 1.25 + 12 : 0);
  return { w, h: (inner + T.pad * 2) * k };
};

/** Where each number graphic sits (by its index in overlays.graphics): its own x/y, or clear of the face, captions, elements and other overlays. */
export const placeNumbers = (project: Project, shots: Shot[], W: number, H: number, hookOn: boolean, elementAt: { x: number; y: number; scale: number }[]): Record<number, { x: number; y: number; scale: number }> => {
  const o = project.overlays;
  const s = unit(W, H);
  const out: Record<number, { x: number; y: number; scale: number }> = {};
  const box = (at: { x: number; y: number; scale: number }, px: { w: number; h: number }): Box => {
    const w = (px.w * at.scale * s) / W;
    const h = (px.h * at.scale * s) / H;
    return { x: at.x - w / 2, y: at.y - h / 2, w, h };
  };
  o.graphics.forEach((g, i) => {
    if (!isNumberKind(g.kind)) return;
    const { x, y } = g.props as { x?: number; y?: number };
    if (x !== undefined && y !== undefined) return void (out[i] = { x, y, scale: 1 });
    const end = g.atMs + g.durationMs;
    const live = (e: { atMs: number; durationMs: number }) => e.atMs < end && e.atMs + e.durationMs > g.atMs;
    const others = [
      ...overlayBoxes(o, g.atMs, end, W, H, hookOn),
      ...o.elements.flatMap((e, j) => (live(e) && elementAt[j] ? [box(elementAt[j], { w: e.size, h: e.size })] : [])),
      ...o.graphics.slice(0, i).flatMap((e, j) => (live(e) && out[j] && isNumberKind(e.kind) ? [box(out[j], numberBoxPx(e.kind, e.props))] : [])),
    ];
    out[i] = autoPlace(numberBoxPx(g.kind, g.props), W, H, faceBoxDuring(shots, project, W, H, g.atMs, end), others);
  });
  return out;
};
