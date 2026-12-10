/** The storyboard engine: a rough idea → a filmable plan (shots, camera, cast, props, shoot order). */
import { ask, type Schema } from "./llm.ts";
import { FILM_GUIDE, brandContext } from "./knowledge.ts";
import { log, loadPlan, newPlanId, now, savePlan } from "./store.ts";
import { t } from "../shared/i18n.ts";
import { LANG_NAME, config } from "../shared/workspace.ts";
import { ANGLES, FUNNELS, MOVES, SHOT_SIZES, type Plan, type Shot } from "./types.ts";

const str = { type: "string" };
const strs = { type: "array", items: str };

/** Every text field is written in the workspace's language (L); only `visual` is English, for the image model. */
const L = LANG_NAME;

const SHOT_SCHEMA: Schema = {
  type: "object",
  properties: {
    beat: { type: "string", description: `Role in the story, in ${L}: Hook, Setup, Twist, Reaction, Ad, CTA…` },
    seconds: { type: "number" },
    size: { type: "string", enum: [...SHOT_SIZES] },
    angle: { type: "string", enum: [...ANGLES] },
    move: { type: "string", enum: [...MOVES] },
    lens: { type: "string", enum: ["0.5x", "1x", "2x", "3x", "selfie"] },
    location: { type: "string", description: `Short name of the place, in ${L}; the same for every shot filmed there` },
    subject: { type: "string", description: `Who/what is in frame, in ${L}` },
    action: { type: "string", description: `In ${L}: exactly what happens, physically filmable` },
    dialogue: { type: "string", description: `The spoken line or voice-over, in ${L}; empty if none` },
    onScreenText: { type: "string", description: `On-screen text, in ${L}; empty if none` },
    sound: { type: "string", description: `Sound/music, in ${L}` },
    transition: { type: "string", description: `How it moves into the next shot, in ${L}` },
    direction: { type: "string", description: `A practical tip for the actor or camera operator, in ${L}` },
    visual: { type: "string", description: "ENGLISH ONLY (for the image model). One concrete sentence: who (e.g. 'a young man in white tennis clothes and a headband', never 'protagonist'), clothes, where, pose, what's in the background" },
  },
  required: ["beat", "seconds", "size", "angle", "move", "lens", "location", "subject", "action", "dialogue", "onScreenText", "sound", "transition", "direction", "visual"],
};

export const PLAN_SCHEMA: Schema = {
  type: "object",
  properties: {
    title: { type: "string", description: `Title, in ${L}` },
    logline: { type: "string", description: `One sentence in ${L}: what the video is about` },
    hook: { type: "string", description: `In ${L}: literally what the viewer sees and hears in seconds 0-2` },
    attention: { ...strs, description: `In ${L}: concrete things/people in frame that hold attention (e.g. "4 players on the next court dressed as a dinosaur, an astronaut, a bride and a knight")` },
    funnel: { type: "string", enum: [...FUNNELS] },
    lengthS: { type: "number" },
    style: { type: "string", description: `Tone and look, in ${L}` },
    cast: { type: "array", items: { type: "object", properties: { name: str, role: { type: "string", description: `in ${L}` }, wardrobe: { type: "string", description: `Clothes, in ${L}` } }, required: ["name", "role", "wardrobe"] } },
    props: { ...strs, description: `Props, in ${L}` },
    locations: { ...strs, description: `1-3 places, in ${L}` },
    gear: { ...strs, description: `Gear, in ${L}` },
    shots: { type: "array", items: SHOT_SCHEMA, minItems: 5, maxItems: 10 },
    caption: { type: "string", description: `Post caption, in ${L}` },
    hashtags: { ...strs, description: "3-5 hashtags" },
    risks: { ...strs, description: `In ${L}: what can go wrong on the shoot day and the fallback` },
  },
  required: ["title", "logline", "hook", "attention", "funnel", "lengthS", "style", "cast", "props", "locations", "gear", "shots", "caption", "hashtags", "risks"],
};

const SYSTEM = async () => `You are a short-form video director and storyboard artist for the brand ${config.brand.name} (${config.brand.url}). You turn rough ideas into a precise, filmable shot list for a vertical (9:16) phone shoot with a small crew.

${await brandContext()}

## Filmmaking language
${FILM_GUIDE}

## Platform rules
- Most viewers decide in 1-2 s: the first frame already shows the strangest/funniest thing, with speech or a sound in the first 0.5 s.
- Something changes on screen every 1.5-3 s (new framing, cut, movement). Captions/text sit in the middle of the frame.
- Target 15-35 s. End fast: the CTA is one line, no long outro.

## Your output
- LANGUAGE: write EVERY text field in ${L} (titles, actions, directions, cast, props, risks, caption…). The ONLY exception is "visual", which is English for the image model.
- 5 to 8 shots (unless the idea clearly needs more). Every shot is one camera setup someone can film without asking questions.
- Keep the user's idea and its jokes; make it sharper, don't replace it. Add specific, cheap attention grabbers.
- Shot 1 IS the hook. No intros, no logos first.
- Every video is for ${config.brand.name}. If there's an ad/product moment, make it a clear INSERT or OTS of the product (e.g. the app on a phone/laptop), 3-7 s, and say exactly which real feature from the brand file is on screen. Never invent features, prices or a free trial; the CTA is one from the brand file.
- Address the viewer the way the brand file describes the audience (informal and direct unless it says otherwise).
- Durations must add up to lengthS. Typical: 15-35 s.
- "locations" lists 1-3 real places; every shot's "location" is EXACTLY one of them (so we can film all shots in one place together).
- Empty string when there's no dialogue / text / sound. Never write "N/A", "none" or the like in any language. Dialogue is the actual words, without quotes.
- Be concrete: not "a dramatic fall" but "spins 180°, the racket flies off, lands on his back on the court with his legs in the air".

## Example of the level of detail we want (different idea, different brand; yours is written in ${L})
Idea: "A customer ambushes the dance teacher in the supermarket to ask about the schedule change"
Shots (excerpt):
1. Hook · 2 s · MCU · eye · handheld · 1x · @Supermarket aisle · The teacher reaches for the pasta; a hand from off-screen slaps down on the same pack. Line: Excuse me! Is there class on Saturday? · Text: When the schedule only lives in a group chat · Sound: record scratch · Visual: a woman in a dance-studio hoodie in a supermarket aisle, a second hand grabbing the same pasta pack, surprised face.
2. Escalation · 3 s · WS · high · static · 0.5x · @Supermarket aisle · Four more customers pop out from behind the shelf with phones raised and surround her. · Visual: five people holding phones up surround a teacher in a narrow supermarket aisle, shot from above.
5. Ad · 5 s · INSERT · eye · push-in · 1x · @Studio · The phone screen: the brand's app, the Schedule tab, Saturday's class marked "cancelled", a push notification "Everyone has been notified". · Visual: hand holding a phone showing a clean schedule app, notification banner on top.`;

let seq = 0;
const shotId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

const toShots = (raw: Partial<Shot>[]): Shot[] =>
  raw.map((s) => ({
    id: shotId(),
    beat: s.beat ?? "",
    seconds: Number(s.seconds) || 2,
    size: (SHOT_SIZES as readonly string[]).includes(s.size as string) ? s.size! : "MS",
    angle: s.angle ?? "eye",
    move: s.move ?? "static",
    lens: s.lens ?? "1x",
    location: s.location ?? "",
    subject: s.subject ?? "",
    action: s.action ?? "",
    dialogue: s.dialogue ?? "",
    onScreenText: s.onScreenText ?? "",
    sound: s.sound ?? "",
    transition: s.transition ?? "cut",
    direction: s.direction ?? "",
    visual: s.visual ?? "",
    frames: [],
  }));

type Draft = Omit<Plan, "id" | "status" | "created" | "updated" | "idea" | "shots"> & { shots: Partial<Shot>[] };

const EMPTY = /^(n\/?a|none|no( dialogue| text| sound)?|-|—|нищо|няма|без( реплика| текст| звук)?)\.?$/i;
const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));

/** Small models are sloppy: drop "N/A" filler, snap shot locations to the location list, fit durations to the length. */
const tidy = (d: Draft) => {
  d.locations = (d.locations ?? []).filter(Boolean);
  for (const s of d.shots ?? []) {
    for (const k of ["dialogue", "onScreenText", "sound", "transition", "direction"] as const) {
      const v = String(s[k] ?? "").trim().replace(/^(on-?screen text|text|dialogue|voice-?over|vo|sfx|sound|текст|реплика|глас зад кадър|звук)\s*(\(.*?\))?\s*:\s*/i, "").replace(/^["„“]|["“”]$/g, "");
      s[k] = EMPTY.test(v) || /^\(?(no|без) /i.test(v) ? "" : v;
    }
    const loc = String(s.location ?? "");
    if (d.locations.length && !d.locations.includes(loc)) {
      const w = words(loc);
      const best = d.locations.map((l) => ({ l, n: [...words(l)].filter((x) => w.has(x)).length })).sort((a, b) => b.n - a.n)[0];
      s.location = best.n > 0 ? best.l : d.locations[0];
    }
    if (!d.locations.length && loc) d.locations.push(loc);
  }
  const total = (d.shots ?? []).reduce((t, s) => t + (Number(s.seconds) || 0), 0);
  if (!d.lengthS || d.lengthS < 5) d.lengthS = total || 20;
  if (total && Math.abs(total - d.lengthS) > 2) {
    const k = d.lengthS / total;
    for (const s of d.shots ?? []) s.seconds = Math.max(0.5, Math.round((Number(s.seconds) || 1) * k * 2) / 2);
  }
};

/** Build a new plan from a raw idea. */
export const storyboard = async (idea: string, opts: { title?: string; funnel?: string; extra?: string; source?: Plan["source"] } = {}) => {
  await log(t("Making a storyboard: “{idea}”", { idea: `${idea.slice(0, 80)}${idea.length > 80 ? "…" : ""}` }), "work");
  const prompt = `IDEA:\n${idea}\n${opts.funnel ? `\nFunnel stage: ${opts.funnel}` : ""}${opts.extra ? `\n\nCONTEXT:\n${opts.extra}` : ""}\n\nTurn this into the plan. Everything in ${L} except "visual".`;
  const { data, engine, ms } = await ask<Draft>({ system: await SYSTEM(), prompt, schema: PLAN_SCHEMA, temperature: 0.6, label: "storyboard" });
  tidy(data);
  const id = newPlanId(opts.title || data.title || idea.slice(0, 40));
  const plan: Plan = {
    ...data,
    id,
    title: opts.title || data.title || idea.slice(0, 60),
    status: "planned",
    created: now(),
    updated: now(),
    idea,
    funnel: (FUNNELS as readonly string[]).includes(data.funnel) ? data.funnel : "tofu",
    attention: data.attention ?? [],
    cast: data.cast ?? [],
    props: data.props ?? [],
    locations: data.locations ?? [],
    gear: data.gear ?? [],
    hashtags: data.hashtags ?? [],
    risks: data.risks ?? [],
    shots: toShots(data.shots ?? []),
    source: opts.source,
    engine: { llm: engine, ms },
  };
  await savePlan(plan);
  await log(t("Storyboard ready: {title} ({n} shots, {s} s, {engine})", { title: plan.title, n: plan.shots.length, s: Math.round(ms / 1000), engine }), "done", id);
  return plan;
};

/** Re-plan an existing plan with your note ("make it funnier", "only 1 location", "add a dog"). Keeps the id. */
export const revise = async (id: string, note: string) => {
  const old = await loadPlan(id);
  await log(t("Revising “{title}”: {note}", { title: old.title, note }), "work", id);
  const current = JSON.stringify({ ...old, shots: old.shots.map(({ frames: _f, pick: _p, id: _i, ...s }) => s) }, null, 1);
  const { data, engine, ms } = await ask<Draft>({
    system: await SYSTEM(),
    prompt: `CURRENT PLAN:\n${current}\n\nCHANGE REQUEST:\n${note}\n\nReturn the full revised plan. Keep everything that the request doesn't touch. Everything in ${L} except "visual".`,
    schema: PLAN_SCHEMA,
    temperature: 0.5,
  });
  tidy(data);
  const shots = toShots(data.shots ?? []);
  // Keep sketches for shots that didn't change their picture.
  for (const s of shots) {
    const same = old.shots.find((o) => o.visual === s.visual && o.size === s.size);
    if (same) Object.assign(s, { id: same.id, frames: same.frames, pick: same.pick });
  }
  const plan: Plan = { ...old, ...data, funnel: (FUNNELS as readonly string[]).includes(data.funnel) ? data.funnel : old.funnel, shots, id, idea: old.idea, engine: { llm: engine, ms } };
  await savePlan(plan);
  await log(t("Revised: {title}", { title: plan.title }), "done", id);
  return plan;
};

/** A blank shot to add by hand. */
export const blankShot = (): Shot => toShots([{ beat: t("New shot"), size: "MS", seconds: 2 }])[0];

/** Shooting order: group by location, then by shot size so the camera moves as little as possible. */
export const shootOrder = (p: Plan) => {
  const order = SHOT_SIZES as readonly string[];
  const groups = new Map<string, { shot: Shot; n: number }[]>();
  p.shots.forEach((shot, i) => {
    const k = shot.location || t("Main location");
    groups.set(k, [...(groups.get(k) ?? []), { shot, n: i + 1 }]);
  });
  return [...groups.entries()].map(([location, xs]) => ({
    location,
    shots: [...xs].sort((a, b) => order.indexOf(a.shot.size) - order.indexOf(b.shot.size)),
    seconds: xs.reduce((t, x) => t + x.shot.seconds, 0),
  }));
};
