/**
 * Auto placement for elements (pure): inside the safe zone, above the captions, clear of the speaker's
 * face (the torso is fine to cover) and of other overlays on screen at the time (hook, lower thirds,
 * stickers, callouts). Prefers the side away from the face, then high in the frame.
 */
import { element, safeZone, type, zones } from "../../brand/tokens";
import { unit } from "../../brand/tokens";

export type Box = { x: number; y: number; w: number; h: number; soft?: boolean };

const overlap = (a: Box, b: Box) => {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
};

/** Size (px at 1080 wide) of an element including its glass card, if any. */
export const elementBoxPx = (size: number, card?: { label: string; sub?: string }) => {
  if (!card) return { w: size, h: size };
  const c = element.card;
  const chars = Math.max(card.label.length, (card.sub?.length ?? 0) * 0.65);
  const text = Math.min(520, chars * c.labelSize * 0.55);
  return { w: c.pad * 2.6 + size + c.gap + text, h: size + c.pad * 2 };
};

/**
 * Center (frame fractions) for a box of `px` (at 1080 wide) in a W×H frame.
 * `face`: face box in frame fractions. `avoid`: other overlays on screen (frame fractions).
 */
export const autoPlace = (px: { w: number; h: number } | number, W: number, H: number, face?: Box, avoid: Box[] = []): { x: number; y: number; scale: number } => {
  // Full size first; in close-ups with no room beside the face, shrink until it clears.
  let fallback: { x: number; y: number; scale: number; hit: number } | undefined;
  for (const scale of [1, 0.85, 0.7]) {
    const r = placeAt(px, scale, W, H, face, avoid);
    if (r.hit < 0.02) return { x: r.x, y: r.y, scale };
    if (!fallback || r.hit < fallback.hit) fallback = { ...r, scale };
  }
  return { x: fallback!.x, y: fallback!.y, scale: fallback!.scale };
};

const placeAt = (px: { w: number; h: number } | number, k: number, W: number, H: number, face?: Box, avoid: Box[] = []) => {
  const raw = typeof px === "number" ? { w: px, h: px } : px;
  const size = { w: raw.w * k, h: raw.h * k };
  const s = unit(W, H);
  const vertical = H / W > 1.6;
  const ins = vertical ? safeZone : { top: 70, bottom: 90, left: 60, right: 60 };
  const ew = Math.min((size.w * s) / W, 1 - ((ins.left + ins.right) * s) / W);
  const eh = (size.h * s) / H;
  const captionTop = (H - ins.bottom * s - (zones.captionLines * type.caption * 1.32 + zones.captionPad) * s) / H;
  const left = (ins.left * s) / W + ew / 2;
  const right = 1 - (ins.right * s) / W - ew / 2;
  const top = (ins.top * s) / H + eh / 2;
  const bottom = captionTop - (zones.zoneGap * s) / H - eh / 2;
  const xs = right > left ? [right, left, (left + right) / 2] : [0.5];
  const ys = [0, 0.25, 0.5, 0.75, 1].map((k) => top + (bottom - top) * k);
  const pad = element.faceClear;
  // Only the face counts (brows to chin, plus a little margin at the sides): hair, ears and body may be covered.
  const fb = face ? { x: face.x - pad / 2, y: face.y, w: face.w + pad, h: face.h + pad / 2 } : undefined;
  const faceCx = face ? face.x + face.w / 2 : 0.5;
  let best = { x: xs[0], y: ys[0], score: Infinity, hit: 1 };
  for (const x of xs)
    for (const [yi, y] of ys.entries()) {
      const box = { x: x - ew / 2, y: y - eh / 2, w: ew, h: eh };
      const area = ew * eh;
      const hitFace = fb ? overlap(box, fb) / area : 0;
      // Soft obstacles (the hook card) may be overlapped at the edge; hard ones (lower thirds, stickers) not.
      const hitOther = avoid.reduce((n, b) => n + overlap(box, b) * (b.soft ? 0.25 : 1), 0) / area;
      const score =
        hitFace * 100 + hitOther * 60 + (face ? Math.max(0, 0.5 - Math.abs(x - faceCx)) * 3 : 0) + yi * 0.35 + xs.indexOf(x) * 0.2;
      if (score < best.score) best = { x, y, score, hit: hitFace };
    }
  return best;
};

/** Boxes (frame fractions) of the other overlays on screen during [fromMs, toMs): what an element must not cover. */
export const overlayBoxes = (o: import("./schema").Overlays, fromMs: number, toMs: number, W: number, H: number, hookOn: boolean): Box[] => {
  const s = unit(W, H);
  const vertical = H / W > 1.6;
  const ins = vertical ? safeZone : { top: 70, bottom: 90, left: 60, right: 60 };
  const live = (x: { atMs: number; durationMs: number }) => x.atMs < toMs && x.atMs + x.durationMs > fromMs;
  const captionTop = H - ins.bottom * s - (zones.captionLines * type.caption * 1.32 + zones.captionPad) * s;
  const out: Box[] = [];
  // The hook card (elements render above it, so overlapping its edge is fine; its text is not).
  if (hookOn && o.hook && fromMs < o.hook.durationMs) out.push({ x: (ins.left * s) / W, y: (ins.top * s) / H, w: 1 - ((ins.left + ins.right) * s) / W, h: (260 * s) / H, soft: true });
  if (o.lowerThirds.some(live)) {
    const bottom = captionTop - zones.zoneGap * s;
    out.push({ x: (ins.left * s) / W, y: (bottom - 120 * s) / H, w: 0.62, h: (120 * s) / H });
  }
  for (const st of o.stickers.filter(live)) out.push({ x: st.x - (st.size * s) / W / 2, y: st.y - (st.size * s) / H / 2, w: (st.size * s) / W, h: (st.size * s) / H });
  for (const c of o.callouts.filter(live)) out.push({ x: c.side === "right" ? c.x : c.x - 0.45, y: c.y - 0.03, w: 0.45, h: 0.06 });
  return out;
};
