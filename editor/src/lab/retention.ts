/**
 * Retention check: scores a project against the short-form playbook (brand/PLAYBOOK.md).
 * Used by `lab check` and the dashboard. Pure functions.
 */
import { autoZooms, direct } from "./director";
import type { Analysis } from "./analysis";
import { faceBoxDuring } from "./framing";
import { musicOffsetMs, payoffMs, timelineBeats } from "./music";
import { ON_BEAT_MS, beatCuts } from "./onbeat";
import { autoPlace, overlayBoxes } from "./place";
import { shotVariety } from "./rhythm";

import { motionCues, offerTimeline } from "./offer";
import { FILLERS } from "./edit";
import { type Asset, credit } from "./library";
import { referencedAssets, visualHook } from "./sound";
import { FRAMEWORKS, FUNNEL } from "./strategy";
import type { Project, Word } from "./schema";
import { bodyDurationMs, outputWords, segmentFrames, toSegments } from "./timeline";
import { t } from "../../brand/i18n";
import { formats, safeZone, type, unit, zones } from "../../brand/tokens";

export type Check = { id: string; level: "ok" | "warn" | "fail"; title: string; detail: string };

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const sec = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

export const analyze = (
  project: Project,
  transcripts: Record<string, Word[]>,
  assets?: Record<string, Asset>,
  analysis: Analysis = {},
): { score: number; checks: Check[]; credits: string[] } => {
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const body = bodyDurationMs(project);
  const words = outputWords(project, transcripts);
  const o = project.overlays;

  // Hook
  // A motion scene with a title on frame 1 is the hook (voice-over videos have no camera to put a card over).
  const firstScene = o.motion.find((m) => m.atMs === 0);
  const sceneHook =
    firstScene && (firstScene.kind === "chaos" || firstScene.kind === "checklist")
      ? firstScene.title
      : firstScene && "props" in firstScene && typeof firstScene.props.title === "string"
        ? (firstScene.props.title as string)
        : undefined;
  const vHook = visualHook(o);
  if (!o.hook && vHook) add({ id: "hook", level: "ok", title: "Visual hook from frame 1", detail: `Element ${vHook.asset} pops in on frame 1 (captions carry the words).` });
  else if (!o.hook && sceneHook) add({ id: "hook", level: "ok", title: "Hook on screen from frame 1", detail: sceneHook });
  else if (!o.hook) add({ id: "hook", level: "fail", title: "No on-screen hook", detail: "Put an element on screen from frame 1 (overlays.elements with atMs 0): a visual pattern interrupt that doubles as the cover frame." });
  else if (o.hook.text.length > 60) add({ id: "hook", level: "warn", title: "Hook is long", detail: `${o.hook.text.length} chars; aim for under 45 so it reads in about 1 second.` });
  else add({ id: "hook", level: "ok", title: "Hook on screen from frame 1", detail: o.hook.text });

  const firstWord = words[0]?.startMs ?? Infinity;
  add(
    firstWord <= 500
      ? { id: "cold-open", level: "ok", title: "Speech starts immediately", detail: `First word at ${sec(firstWord)}.` }
      : { id: "cold-open", level: firstWord <= 1200 ? "warn" : "fail", title: "Slow start", detail: `First word at ${sec(firstWord)}. Trim the start; the first second decides the swipe.` },
  );

  // Length
  const lenLevel = body < 12000 ? "warn" : body <= 45000 ? "ok" : body <= 75000 ? "warn" : "fail";
  add({ id: "length", level: lenLevel, title: `Length ${sec(body)}`, detail: "Sweet spot for explainers is 20-45s; shorter is easier to finish and rewatch." });

  // Dead air
  const gaps = words.slice(1).map((w, i) => ({ at: words[i].endMs, gap: w.startMs - words[i].endMs })).filter((g) => g.gap > 700);
  add(
    gaps.length
      ? { id: "dead-air", level: "warn", title: `${gaps.length} pause(s) over 0.7s`, detail: gaps.slice(0, 5).map((g) => `${sec(g.at)} (${sec(g.gap)})`).join(", ") + ". Run auto-cut." }
      : { id: "dead-air", level: "ok", title: "No dead air", detail: "No pauses over 0.7s." },
  );

  // Fillers
  const fillers = words.filter((w) => FILLERS.has(norm(w.text)));
  add(
    fillers.length
      ? { id: "fillers", level: "warn", title: `${fillers.length} filler word(s)`, detail: fillers.slice(0, 6).map((w) => `"${w.text.trim()}" @${sec(w.startMs)}`).join(", ") }
      : { id: "fillers", level: "ok", title: "No filler words", detail: "" },
  );

  // Pace
  const wps = words.length / Math.max(1, body / 1000);
  // Bulgarian words are longer than English ones, so the comfortable range is lower.
  const [lo, hi] = project.language === "bg" ? [1.9, 3.6] : [2.2, 4.2];
  add({
    id: "pace",
    level: wps >= lo && wps <= hi ? "ok" : "warn",
    title: `Pace ${wps.toFixed(1)} words/s`,
    detail: `${lo}-${hi} words/s feels energetic but followable${project.language === "bg" ? " in Bulgarian" : ""}.`,
  });

  // Pattern interrupts
  const track = project.music?.asset ? assets?.[project.music.asset] : undefined;
  const payoff = payoffMs(project, transcripts, analysis);
  const shots = direct(project, transcripts, { analysis, beats: timelineBeats(project, track, musicOffsetMs(project, track, payoff), body) });
  const offer = offerTimeline(project, transcripts);
  const changes = [
    ...(offer ? [...offer.items, offer.priceMs, offer.ctaMs] : []),
    ...shots.map((s) => s.startMs),
    ...o.lowerThirds.map((x) => x.atMs),
    ...o.stickers.map((x) => x.atMs),
    ...o.graphics.flatMap((x) => [x.atMs, x.atMs + x.durationMs]),
    ...o.callouts.map((x) => x.atMs),
    ...o.titleCards.map((x) => x.atMs),
    ...[...o.zooms, ...autoZooms(project, transcripts)].flatMap((x) => [x.atMs, x.atMs + x.durationMs - 800]),
    ...o.broll.flatMap((x) => [x.atMs, x.atMs + x.durationMs]),
    ...o.devices.flatMap((x) => [x.atMs, x.atMs + 400, x.atMs + x.syncMs, x.atMs + x.durationMs]),
    ...o.motion.flatMap((m) => [m.atMs, m.atMs + 300, ...Object.values(motionCues(project, transcripts, m))]),
    body,
  ].sort((a, b) => a - b);
  const longest = changes.slice(1).reduce((m, t, i) => Math.max(m, t - changes[i]), 0);
  add({
    id: "interrupts",
    level: longest <= 3500 ? "ok" : longest <= 5000 ? "warn" : "fail",
    title: `Longest stretch without a visual change: ${sec(longest)}`,
    detail: `${changes.length - 1} visual changes in ${sec(body)} (target: one every 2-4s).`,
  });

  // Clip cuts against the music's beat (camera moves inside a clip already snap to it).
  const cuts = beatCuts(project, transcripts, assets ?? {}, analysis);
  if (cuts.length >= 2) {
    const on = cuts.filter((c) => Math.abs(c.offMs) <= ON_BEAT_MS).length;
    const movable = cuts.filter((c) => c.moveMs).length;
    // Clips someone arranged by hand are a choice, not a mistake.
    add({
      id: "beat",
      level: movable && !project.cut.manual ? "warn" : "ok",
      title: `${on} of ${cuts.length} clip cuts land on the beat`,
      detail: movable ? `${movable} more can, without touching a word: \`lab onbeat <id>\`.` : "The rest are held by speech.",
    });
  }

  // Captions
  add(
    project.captions.enabled && words.length
      ? { id: "captions", level: "ok", title: "Burned-in captions", detail: "Most short-form views start muted." }
      : { id: "captions", level: "fail", title: "No captions", detail: project.captions.enabled ? "No transcript yet; run lab prep." : "Captions are disabled." },
  );

  // Low-confidence words (likely ASR errors)
  const unsure = words.filter((w) => (w.confidence ?? 1) < 0.5);
  if (unsure.length)
    add({ id: "asr", level: "warn", title: `${unsure.length} uncertain caption word(s)`, detail: unsure.slice(0, 8).map((w) => `"${w.text.trim()}"`).join(", ") + ". Review them in the transcript editor." });

  // End card
  const end = o.endCard;
  add(
    !end.enabled || end.style !== "app"
      ? o.offer && !end.enabled
        ? { id: "outro", level: "ok", title: "Ends on the offer card", detail: "The voice-over builds the offer and ends on its CTA button." }
        : { id: "outro", level: "ok", title: end.enabled ? "CTA over the last line" : "No end card (loop)", detail: end.enabled ? `${sec(end.durationMs)} of CTA while she finishes.` : "Ends on the last word for a rewatch; CTA lives in the caption." }
      : end.durationMs >= 3000 && end.durationMs <= 4500
        ? { id: "outro", level: "ok", title: `End card ${sec(end.durationMs)}`, detail: "Long enough to read the CTA, short enough not to lose the loop." }
        : { id: "outro", level: "warn", title: `End card ${sec(end.durationMs)}`, detail: "Aim for 3-4.5 s: readable, without a long dead outro." },
  );

  // Re-hook in the middle (open loop)
  const mid = (t: number) => t > body * 0.3 && t < body * 0.7;
  // A re-hook doesn't need text: a snap zoom on a key word, a callout or a card in the middle all count.
  const midHook =
    o.titleCards.some((t) => mid(t.atMs)) ||
    o.callouts.some((t) => mid(t.atMs)) ||
    o.motion.some((m) => mid(m.atMs)) ||
    shots.some((s) => s.framing.kind === "snap" && mid(s.startMs)) ||
    autoZooms(project, transcripts).some((z) => mid(z.atMs));
  if (body > 25000)
    add({
      id: "rehook",
      level: midHook ? "ok" : "warn",
      title: midHook ? "Mid-video re-hook present" : "No mid-video re-hook",
      detail: t("For videos over 25s, put a turning point around the middle: an emphasis word with a snap zoom (director.emphasis), e.g. “Now” or “and most importantly”."),
    });

  // Publish metadata
  const p = project.publish;
  add(
    p.caption && p.hashtags.length >= 2 && p.hashtags.length <= 6
      ? { id: "seo", level: "ok", title: "Post caption + hashtags set", detail: `${p.hashtags.length} hashtags.` }
      : { id: "seo", level: "warn", title: "Post metadata incomplete", detail: "Write a keyword-rich caption and 3-5 specific hashtags; platforms index them for search." },
  );

  // Strategy (funnel, script framework, CTA fit, testing)
  const st = project.strategy;
  // An offer scene (voice-over + offer card) carries its own CTA button.
  const cta = `${o.endCard.cta ?? ""} ${o.offer?.cta ?? ""}`.toLowerCase();
  // Matches Bulgarian and English CTAs alike (the footage language can differ from the workspace language).
  const hardCta =
    /демо|купи|цена|резервирай|попълнете|форм|оферт|преминете|demo|buy|price|pricing|book|sign up|signup|form\b|offer|order|trial|get started|switch/.test(cta) ||
    /демо|demo/i.test(st.keyword ?? "");
  if (st.funnel === "tofu" && o.endCard.enabled && hardCta)
    add({ id: "cta-fit", level: "warn", title: "Hard sell on a TOFU video", detail: "Cold viewers swipe at sales pitches. Use a soft CTA (follow / save / comment) and keep demos for BOFU." });
  else if (st.funnel === "bofu" && !hardCta && !st.keyword && !(o.endCard.enabled && !o.endCard.cta))
    add({ id: "cta-fit", level: "warn", title: "BOFU video without a conversion CTA", detail: t("Ask for the demo: end card CTA or a comment keyword like “DEMO”.") });
  else add({ id: "cta-fit", level: "ok", title: `CTA fits ${st.funnel.toUpperCase()}`, detail: FUNNEL[st.funnel].cta });

  const hasCtaButton = (o.endCard.enabled && o.endCard.style !== "loop" && Boolean(o.endCard.cta)) || Boolean(o.offer?.cta);
  if (st.funnel !== "tofu" && !st.keyword && !hasCtaButton)
    add({ id: "keyword", level: "warn", title: "No comment keyword", detail: "“Comment X and I'll send it” drives comments (a strong ranking signal) and opens a DM. Set strategy.keyword." });

  const fw = FRAMEWORKS.find((f) => f.id === st.framework);
  const recorded = Object.values(transcripts).some((w) => w.length);
  if (recorded) {
    // The script matters before filming; once footage is transcribed, the edit is what counts.
  } else if (fw) {
    const filled = st.script.filter((l) => l.text.trim()).length;
    add({
      id: "script",
      level: filled >= fw.beats.length ? "ok" : filled ? "warn" : "fail",
      title: `Script: ${filled}/${fw.beats.length} beats (${fw.name})`,
      detail: fw.beats.filter((b) => !st.script.find((l) => l.beat === b.id && l.text.trim())).map((b) => b.label).join(", ") || "Complete.",
    });
  } else add({ id: "script", level: "warn", title: "No script framework", detail: "Pick results-first, contrarian, re-hook or speed-run on the Strategy tab." });

  const variants = o.hook?.variants.length ?? 0;
  add(
    !o.hook && vHook
      ? { id: "testing", level: "ok", title: "Visual hook", detail: "To A/B test, render versions with a different frame-1 element or opening take." }
      : variants >= 2
      ? { id: "testing", level: "ok", title: `${variants + 1} hook versions to test`, detail: "Post all on TikTok, then send the winner to Instagram/YouTube." }
      : { id: "testing", level: "warn", title: "Only one hook version", detail: "Write 2-3 hook variants: test them on TikTok (it doesn't penalize similar uploads), then distribute the winner." },
  );

  // Asset licenses (only when the library is known)
  const credits: string[] = [];
  if (assets) {
    const ids = referencedAssets(project).filter((id) => !id.startsWith("kit-") || project.sound.auto);
    const missing = ids.filter((id) => !assets[id] && !id.startsWith("kit-"));
    const blocked = ids.map((id) => assets[id]).filter((a): a is Asset => Boolean(a) && !a.license.commercial);
    for (const a of ids.map((id) => assets[id]).filter((a): a is Asset => Boolean(a) && a.license.attribution)) credits.push(credit(a));
    if (missing.length) add({ id: "assets", level: "fail", title: `${missing.length} missing asset(s)`, detail: missing.join(", ") });
    else if (blocked.length) add({ id: "assets", level: "fail", title: "Non-commercial asset in a brand video", detail: blocked.map((a) => `${a.id} (${a.license.name})`).join(", ") });
    else add({ id: "assets", level: credits.length ? "warn" : "ok", title: credits.length ? `${credits.length} asset(s) need credit` : "All assets cleared for commercial use", detail: credits.length ? "Add the credits from the Publish tab to the post caption." : "" });
  }

  // Render integrity: the timeline must be continuous (a gap = black frame, an overlap = doubled audio).
  const segs = toSegments(project);
  let prevEnd = 0;
  const holes: string[] = [];
  for (const sg of segs) {
    const [a, b] = segmentFrames(sg, 30);
    if (a !== prevEnd) holes.push(`frame ${Math.min(a, prevEnd)}`);
    prevEnd = b;
  }
  add(
    holes.length
      ? { id: "timeline", level: "fail", title: `Timeline gaps/overlaps at ${holes.join(", ")}`, detail: "Would render as black frames or doubled audio." }
      : { id: "timeline", level: "ok", title: "Timeline continuous", detail: `${segs.length} segments, no gaps or overlaps.` },
  );

  // Layout: nothing but captions in the caption band (in the video's own frame).
  const { width: FW, height: FH } = formats[project.format];
  const FU = unit(FW, FH);
  const bottomInset = FH / FW > 1.6 ? safeZone.bottom : 90;
  const captionTop = FH - (bottomInset + zones.captionLines * type.caption * 1.32 + zones.captionPad) * FU;
  const crowding = [
    ...o.stickers.filter((x) => x.y * FH + (x.size * FU) / 2 > captionTop - (zones.zoneGap * FU) / 2).map((x) => `sticker ${x.src} @${sec(x.atMs)}`),
    ...o.callouts.filter((x) => x.y * FH + 40 * FU > captionTop - (zones.zoneGap * FU) / 2).map((x) => `callout "${x.text}" @${sec(x.atMs)}`),
  ];
  add(
    crowding.length
      ? { id: "layout", level: "warn", title: `${crowding.length} element(s) crowd the captions`, detail: crowding.join(", ") }
      : { id: "layout", level: "ok", title: "Captions have their own space", detail: "" },
  );

  // Editing engine: rhythm (energy/beat/face) vs the classic timer.
  const cam = project.footage.filter((f) => f.kind === "camera" || f.kind === "broll");
  const talking = project.footage.filter((f) => f.kind === "camera" || f.kind === "audio");
  if (cam.length) {
    const analyzed = cam.every((f) => analysis[f.id]?.energy);
    const camShots = shots.filter((x) => cam.some((f) => f.id === x.footageId));
    const variety = shotVariety(camShots.map((x) => x.endMs - x.startMs));
    if (!analyzed) add({ id: "rhythm", level: "warn", title: "Classic timer edit", detail: "Run `lab analyze <id>`: shots then follow the speech energy and music beat, with face-tracked framing." });
    else
      add({
        id: "rhythm",
        level: variety >= 0.25 ? "ok" : "warn",
        title: `${project.director.engine === "rhythm" && !project.director.smooth ? "Rhythm" : project.director.smooth ? "Smooth" : "Classic"} edit · shot variety ${variety.toFixed(2)}`,
        detail: variety >= 0.25 ? `${camShots.length} shots, lengths vary like a human edit.` : "Shot lengths are too even (reads as a metronome); use the rhythm engine or vary the cut.",
      });

    // Elements and stickers must not cover the face (in the video's own frame).
    const covering: string[] = [];
    const check = (label: string, atMs: number, dur: number, x: number | undefined, y: number | undefined, size: number) => {
      const face = faceBoxDuring(shots, project, FW, FH, atMs, atMs + dur);
      if (!face) return;
      const c = x !== undefined && y !== undefined ? { x, y, scale: 1 } : autoPlace(size, FW, FH, face, overlayBoxes(o, atMs, atMs + dur, FW, FH, Boolean(o.hook)));
      const half = { w: (size * c.scale * FU) / 2 / FW, h: (size * c.scale * FU) / 2 / FH };
      const ox = Math.min(c.x + half.w, face.x + face.w) - Math.max(c.x - half.w, face.x);
      const oy = Math.min(c.y + half.h, face.y + face.h) - Math.max(c.y - half.h, face.y);
      if (ox > 0.02 && oy > 0.02) covering.push(`${label} @${sec(atMs)}`);
    };
    o.elements.forEach((e) => check(`element ${e.asset}`, e.atMs, e.durationMs, e.x, e.y, e.size));
    o.stickers.forEach((st) => check(`sticker ${st.src}`, st.atMs, st.durationMs, st.x, st.y, st.size));
    if (cam.some((f) => analysis[f.id]?.faces))
      add(
        covering.length
          ? { id: "face", level: "warn", title: `${covering.length} overlay(s) cover the face`, detail: `${covering.join(", ")}. Drop x/y to auto-place, or move them.` }
          : { id: "face", level: "ok", title: "Face stays clear", detail: "Framing follows the tracked face; no overlay covers it." },
      );
  }
  if (talking.length) {
    const raw = talking.filter((f) => !f.voice);
    add(
      raw.length
        ? { id: "voice", level: "warn", title: `Unprocessed voice (${raw.map((f) => f.id).join(", ")})`, detail: "Run `lab voice <id>`: denoise, de-mud, presence, de-ess and compression." }
        : { id: "voice", level: "ok", title: "Voice enhanced", detail: talking.map((f) => `${f.id}: ${f.voice}`).join(", ") },
    );
  }

  const weights = { ok: 1, warn: 0.5, fail: 0 } as const;
  const score = Math.round((checks.reduce((n, c) => n + weights[c.level], 0) / checks.length) * 100);
  return { score, checks, credits };
};
