/** Sound design (pure): kit sounds on events, manual sfx, music ducking, referenced assets. */
import { MUSIC, SOUND_ROLES, kitId, type SoundRole } from "../../brand/sound";
import type { Shot } from "./director";
import type { Project, Word } from "./schema";
import { bodyDurationMs } from "./timeline";
import { isKinetic, motionCues, offerTimeline, sceneCues } from "./offer";
import { payoffEnvelope } from "./music";

export type SoundEvent = { atMs: number; asset: string; volume: number; role?: SoundRole };

/** Stagger between repeated reveals in motion scenes (messages, fee rows): keeps each one audible (>250 ms). */
export const MOTION_STAGGER_MS = 267;
/** One month per step in the chaos scene's calendar flip. */
export const MONTH_FLIP_MS = 260;

export const soundEvents = (
  project: Project,
  shots: Shot[],
  hasHook: boolean,
  transcripts: Record<string, Word[]> = {},
  /** The payoff moment (src/lab/music.ts payoffMs): riser into it, bass drop on it. */
  payoff?: number,
): SoundEvent[] => {
  const out: SoundEvent[] = [];
  const g = project.sound.gain;
  // Opt-in only: a role plays a sound only if the user picked one for this video.
  const pick = (role: SoundRole) => project.sound.kit[role] ?? "none";
  const kit = (role: SoundRole, atMs: number) => {
    if (pick(role) === "none") return; // the user picked "no sound" for this role
    out.push({ atMs: Math.max(0, atMs), asset: pick(role), volume: SOUND_ROLES[role].volume * g * (project.sound.roleGain?.[role] ?? 1), role });
  };
  if (project.sound.auto) {
    const o = project.overlays;
    if (hasHook) kit("impact", 0);
    const vh = visualHook(o);
    for (const s of shots) {
      if (s.framing.kind === "whip" || s.framing.kind === "soft") kit("whoosh", s.startMs - 80);
      if (s.framing.kind === "snap") kit("zoom", s.startMs - 40);
    }
    // A whoosh when the picture leaves the speaker for a cutaway, not between back-to-back cutaways (a list of clips).
    for (const b of o.broll) if (!b.silent && !o.broll.some((x) => x !== b && Math.abs(x.atMs + x.durationMs - b.atMs) <= 100)) kit("whoosh", b.atMs - 80);
    for (const d of o.devices) {
      kit("whoosh", d.atMs - 80);
      if (d.toast) kit("chime", d.atMs + d.syncMs);
    }
    for (const x of o.stickers) kit(((x.sound ?? "pop") as SoundRole), x.atMs);
    // The visual hook's entrance is covered by the frame-1 impact; don't stack a pop on it.
    for (const x of o.elements) if (x.sound !== "none" && !(hasHook && x === vh && !x.sound)) kit(((x.sound ?? "pop") as SoundRole), x.atMs);
    // The payoff: a riser builds into it, the bass drop lands on it (each only if picked).
    if (payoff !== undefined) {
      if (payoff >= SOUND_ROLES.riser.leadMs) kit("riser", payoff - SOUND_ROLES.riser.leadMs);
      kit("drop", payoff);
    }
    for (const x of o.callouts) kit("click", x.atMs);
    for (const x of o.lowerThirds) kit(x.size === "lg" ? "ding" : "swish", x.atMs); // a guest intro dings
    for (const x of o.titleCards) kit("ding", x.atMs);
    // Offer scene: a pop per item, a chime on the price, a click when the CTA button lands.
    const offer = offerTimeline(project, transcripts);
    if (offer) {
      for (const t of offer.items) kit("pop", t);
      kit("chime", offer.priceMs);
      kit("click", offer.ctaMs);
    }
    // Motion scenes: whoosh into each scene after the first; pops on reveals; chime on the price; click on the CTA.
    project.overlays.motion.forEach((m, i) => {
      if (i > 0) kit("whoosh", m.atMs - 80);
      if (isKinetic(m)) {
        const t = sceneCues(project, transcripts, m);
        for (const c of m.cues) {
          const at = t[c.key];
          if (!c.sound || at === undefined) continue;
          // Repeats follow the visual rhythm but never closer than 260 ms (the de-dupe window), so each one is heard.
          const gap = Math.max(c.everyMs ?? 0, 260);
          const n = c.repeat ? Math.max(1, Math.round((c.repeat * (c.everyMs ?? gap)) / gap)) : 1;
          for (let k = 0; k < n; k++) kit(c.sound as SoundRole, m.atMs + at + k * gap - (c.sound === "riser" ? SOUND_ROLES.riser.leadMs : 0));
        }
        return;
      }
      const c = motionCues(project, transcripts, m);
      if (m.kind === "chaos") {
        if (c.messages !== undefined) m.messages.forEach((_, k) => kit("notify", c.messages + k * MOTION_STAGGER_MS));
        if (c.fees !== undefined) m.fees.forEach((_, k) => kit("swish", c.fees + k * MOTION_STAGGER_MS));
        if (c.months !== undefined) kit("flip", c.months); // one flip sound; a sound per month would smear into the shake
        if (c.shake !== undefined) kit("impact", c.shake);
      } else if (m.kind === "checklist") {
        if (c.title !== undefined) kit("ding", c.title);
        m.items.forEach((_, k) => c[`item${k}`] !== undefined && kit("pop", c[`item${k}`]));
      } else if (m.kind === "offer") {
        if (c.total !== undefined) kit("cash", c.total);
        if (c.price !== undefined) {
          kit("riser", c.price - SOUND_ROLES.riser.leadMs);
          kit("stamp", c.price);
          kit("confetti", c.price + 260);
        }
        if (c.cta !== undefined) kit("click", c.cta);
      }
    });
    const body = bodyDurationMs(project);
    if (o.endCard.enabled && o.endCard.style === "app") kit("chime", body + 150);
    if (o.endCard.enabled && o.endCard.style === "overlay") kit("chime", Math.max(0, body - o.endCard.durationMs));
  }
  // Never stack two auto sounds within 250 ms. The bigger moment wins (a payoff drop beats the whoosh
  // of the cut just before it); between equals, the first one.
  out.sort((a, b) => a.atMs - b.atMs);
  const rank = (r?: SoundRole) => (r === "drop" || r === "impact" ? 2 : r === "riser" ? 1 : 0);
  const deduped: typeof out = [];
  for (const e of out) {
    const last = deduped[deduped.length - 1];
    if (!last || e.atMs - last.atMs >= 250) deduped.push(e);
    else if (rank(e.role) > rank(last.role)) deduped[deduped.length - 1] = e;
  }
  return [...deduped, ...project.sound.sfx.map((x) => ({ ...x, role: x.role as SoundRole | undefined, volume: x.volume * g }))].sort((a, b) => a.atMs - b.atMs);
};

/** Music volume at `ms` on the output timeline: ducks while anyone is speaking, fades in/out, breathes before the payoff. */
export const musicVolumeAt = (
  ms: number,
  totalMs: number,
  base: number,
  duck: boolean,
  speech: [number, number][],
  duckTo: number = MUSIC.duckTo,
  payoff?: number,
) => {
  let v = base * payoffEnvelope(ms, payoff);
  if (duck && speech.length) {
    let d = Infinity;
    for (const [a, b] of speech) {
      if (ms >= a && ms <= b) {
        d = 0;
        break;
      }
      d = Math.min(d, ms < a ? a - ms : ms - b);
    }
    const k = Math.min(1, d / 300);
    v *= duckTo + (1 - duckTo) * k;
  }
  v *= Math.min(1, ms / MUSIC.fadeInMs, Math.max(0, (totalMs - ms) / MUSIC.fadeOutMs));
  return Math.max(0, v);
};

/** Merge word times into speech intervals (gaps under 250 ms are bridged). */
export const speechIntervals = (words: Word[]): [number, number][] => {
  const out: [number, number][] = [];
  for (const w of words) {
    const last = out[out.length - 1];
    if (last && w.startMs - last[1] < 250) last[1] = Math.max(last[1], w.endMs);
    else out.push([w.startMs, w.endMs]);
  }
  return out;
};

/** Every library asset id the project needs at render time. */
export const referencedAssets = (project: Project): string[] => {
  const ids = new Set<string>();
  for (const r of Object.keys(SOUND_ROLES) as SoundRole[]) {
    const pick = project.sound.kit[r];
    if (project.sound.auto && pick && pick !== "none") ids.add(pick);
  }
  if (project.music?.asset) ids.add(project.music.asset);
  for (const s of project.sound.sfx) ids.add(s.asset);
  for (const b of project.overlays.broll) ids.add(b.asset);
  for (const s of project.overlays.stickers) if (s.src.startsWith("lib:")) ids.add(s.src.slice(4));
  for (const e of project.overlays.elements) ids.add(e.asset);
  if (project.overlays.endCard.screen) ids.add(project.overlays.endCard.screen);
  return [...ids];
};

/** Which sound roles a project actually triggers (so you only pick sounds that will be heard). */
/**
 * Visual hook: an element on screen from frame 1 (the default; captions already carry the words, so the
 * hook is a picture, not a text card). Returns that element, if any.
 */
export const visualHook = (o: Project["overlays"]) => o.elements.find((e) => e.atMs <= 150);

export const usedRoles = (project: Project, shots: Shot[], hasHook: boolean, transcripts: Record<string, Word[]> = {}, payoff?: number): SoundRole[] =>
  [
    ...new Set(
      soundEvents({ ...project, sound: { ...project.sound, auto: true, kit: Object.fromEntries(Object.keys(SOUND_ROLES).map((r) => [r, kitId(r as SoundRole)])) } }, shots, hasHook, transcripts, payoff)
        .map((e) => e.role)
        .filter(Boolean),
    ),
  ] as SoundRole[];
