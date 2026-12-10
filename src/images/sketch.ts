/**
 * Built-in "stick-figure storyboard" renderer: instant, free, offline. Draws the framing (shot size),
 * the angle, the camera move arrow and the beat, so you can plan even with no image model at all.
 */
import type { Shot } from "../types.ts";
import { t } from "../../shared/i18n.ts";
import { config } from "../../shared/workspace.ts";

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const W = 540;
const H = 960;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** How big a person is in frame for each shot size (head height in px) and where the head sits. */
const SCALE: Record<string, { head: number; y: number }> = {
  EWS: { head: 18, y: 640 },
  WS: { head: 46, y: 360 },
  MS: { head: 120, y: 330 },
  MCU: { head: 200, y: 360 },
  CU: { head: 340, y: 420 },
  ECU: { head: 700, y: 480 },
  OTS: { head: 130, y: 330 },
  POV: { head: 0, y: 0 },
  INSERT: { head: 0, y: 0 },
};

const SIZE_LABEL: Record<string, string> = { EWS: "extreme wide", WS: "wide", MS: "medium", MCU: "medium close", CU: "close", ECU: "detail", OTS: "over shoulder", POV: "1st person", INSERT: "insert" };
const MOVE_LABEL: Record<string, string> = { static: "static", handheld: "handheld", "push-in": "push in", "pull-out": "pull out", pan: "pan", tilt: "tilt", tracking: "tracking", whip: "whip", orbit: "orbit", "crash-zoom": "zoom" };

const wrap = (text: string, max: number) => {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > max) {
      if (cur) lines.push(cur);
      cur = w;
    } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
};

const person = (cx: number, headY: number, head: number, tilt = 0) => {
  const r = head / 2;
  const body = head * 2.6;
  const neck = headY + r;
  return `<g transform="rotate(${tilt} ${cx} ${headY})" stroke="#222" stroke-width="${Math.max(2, head / 18)}" fill="none" stroke-linecap="round">
    <circle cx="${cx}" cy="${headY}" r="${r}" fill="#fff"/>
    <line x1="${cx}" y1="${neck}" x2="${cx}" y2="${neck + body}"/>
    <line x1="${cx}" y1="${neck + body * 0.25}" x2="${cx - head}" y2="${neck + body * 0.6}"/>
    <line x1="${cx}" y1="${neck + body * 0.25}" x2="${cx + head}" y2="${neck + body * 0.55}"/>
    <line x1="${cx}" y1="${neck + body}" x2="${cx - head * 0.6}" y2="${neck + body * 1.6}"/>
    <line x1="${cx}" y1="${neck + body}" x2="${cx + head * 0.6}" y2="${neck + body * 1.6}"/>
    ${head > 100 ? `<circle cx="${cx - r * 0.35}" cy="${headY - r * 0.1}" r="${r * 0.07}" fill="#222"/><circle cx="${cx + r * 0.35}" cy="${headY - r * 0.1}" r="${r * 0.07}" fill="#222"/><path d="M ${cx - r * 0.3} ${headY + r * 0.4} Q ${cx} ${headY + r * 0.55} ${cx + r * 0.3} ${headY + r * 0.4}"/>` : ""}
  </g>`;
};

const moveArrow = (move: string) => {
  const a = `stroke="#8c52fe" stroke-width="8" fill="none" marker-end="url(#arrow)" stroke-linecap="round"`;
  switch (move) {
    case "push-in":
    case "crash-zoom":
      return `<path d="M 60 60 L 150 150" ${a}/><path d="M ${W - 60} 60 L ${W - 150} 150" ${a}/><path d="M 60 ${H - 60} L 150 ${H - 150}" ${a}/><path d="M ${W - 60} ${H - 60} L ${W - 150} ${H - 150}" ${a}/>`;
    case "pull-out":
      return `<path d="M 150 150 L 60 60" ${a}/><path d="M ${W - 150} 150 L ${W - 60} 60" ${a}/><path d="M 150 ${H - 150} L 60 ${H - 60}" ${a}/><path d="M ${W - 150} ${H - 150} L ${W - 60} ${H - 60}" ${a}/>`;
    case "pan":
    case "whip":
    case "tracking":
      return `<path d="M 120 ${H - 90} L ${W - 120} ${H - 90}" ${a}/>`;
    case "tilt":
      return `<path d="M ${W - 70} ${H - 220} L ${W - 70} 220" ${a}/>`;
    case "orbit":
      return `<path d="M 110 ${H - 120} Q ${W / 2} ${H - 30} ${W - 110} ${H - 120}" ${a}/>`;
    case "handheld":
      return `<path d="M 100 ${H - 90} q 20 -20 40 0 t 40 0 t 40 0 t 40 0" stroke="#8c52fe" stroke-width="6" fill="none"/>`;
    default:
      return "";
  }
};

export const sketchSvg = (shot: Shot, n: number) => {
  const sc = SCALE[shot.size] ?? SCALE.MS;
  const tilt = shot.angle === "dutch" ? -12 : 0;
  const ground = shot.angle === "high" || shot.angle === "overhead" ? 520 : shot.angle === "low" || shot.angle === "ground" ? 820 : 700;
  let figure = "";
  if (shot.size === "INSERT" || shot.size === "POV") {
    // A phone/laptop/object in the middle of the frame.
    const laptop = /laptop|лаптоп|computer|screen|екран/i.test(shot.action + shot.visual + shot.subject);
    figure = laptop
      ? `<g stroke="#222" stroke-width="5" fill="#fff"><rect x="95" y="330" width="350" height="230" rx="10"/><rect x="115" y="350" width="310" height="190" fill="#f4f0ff" stroke="#8c52fe"/><path d="M 60 560 L 480 560 L 500 600 L 40 600 Z"/></g><text x="${W / 2}" y="455" font-size="34" font-weight="800" text-anchor="middle" fill="#8c52fe" font-family="Inter,Arial">${xml(config.brand.name)}</text>`
      : `<g stroke="#222" stroke-width="5" fill="#fff"><rect x="175" y="260" width="190" height="380" rx="28"/><rect x="190" y="290" width="160" height="320" rx="12" fill="#f4f0ff" stroke="#8c52fe"/></g><text x="${W / 2}" y="460" font-size="26" font-weight="800" text-anchor="middle" fill="#8c52fe" font-family="Inter,Arial">${shot.size === "POV" ? "POV" : "INSERT"}</text>`;
    if (shot.size === "POV") figure += `<path d="M 40 900 L 170 640 M 500 900 L 370 640" stroke="#222" stroke-width="10" stroke-linecap="round"/>`;
  } else {
    const people = shot.size === "EWS" ? [170, 270, 370] : shot.size === "WS" ? [W / 2] : [W / 2];
    figure = people.map((x) => person(x, sc.y, sc.head, tilt)).join("");
    if (shot.size === "OTS") figure += `<ellipse cx="80" cy="760" rx="170" ry="260" fill="#555" opacity="0.85"/>`;
    if (shot.size === "EWS" || shot.size === "WS") figure = `<line x1="0" y1="${ground}" x2="${W}" y2="${ground}" stroke="#bbb" stroke-width="3"/>` + figure;
  }
  const label = `${n} · ${t(SIZE_LABEL[shot.size] ?? shot.size)} · ${t(MOVE_LABEL[shot.move] ?? shot.move)} · ${shot.lens}`;
  const desc = wrap(shot.action || shot.visual, 34).slice(0, 4);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><marker id="arrow" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#8c52fe"/></marker></defs>
  <rect width="${W}" height="${H}" fill="#fcfcfa"/>
  <g opacity="0.25" stroke="#8c52fe" stroke-dasharray="6 8"><line x1="${W / 3}" y1="0" x2="${W / 3}" y2="${H}"/><line x1="${(2 * W) / 3}" y1="0" x2="${(2 * W) / 3}" y2="${H}"/><line x1="0" y1="${H / 3}" x2="${W}" y2="${H / 3}"/><line x1="0" y1="${(2 * H) / 3}" x2="${W}" y2="${(2 * H) / 3}"/></g>
  ${figure}
  ${moveArrow(shot.move)}
  <rect x="0" y="0" width="${W}" height="56" fill="#0f172a"/>
  <text x="18" y="37" font-size="22" font-weight="700" fill="#fff" font-family="Inter,Arial">${esc(label)}</text>
  <rect x="0" y="${H - 40 - desc.length * 30}" width="${W}" height="${40 + desc.length * 30}" fill="#ffffffe6"/>
  ${desc.map((l, i) => `<text x="18" y="${H - 22 - (desc.length - 1 - i) * 30}" font-size="22" fill="#0f172a" font-family="Inter,Arial">${esc(l)}</text>`).join("")}
</svg>`;
};
