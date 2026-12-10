/** What every prompt knows: the brand, the playbook from the Video Lab, and practical filmmaking language. */
import fs from "node:fs";
import path from "node:path";
import { BRAND, VIDEO_LAB, readText } from "./store.ts";

export const brandContext = () => readText(path.join(BRAND, "context.md"));

/** The Video Lab's playbook (algorithm + funnel strategy), trimmed to the parts that shape ideas. */
export const playbook = async () => {
  // The workspace's own playbook wins; the editor ships a neutral default.
  const f = [path.join(BRAND, "PLAYBOOK.md"), path.join(VIDEO_LAB, "brand/PLAYBOOK.md")].find((x) => fs.existsSync(x));
  if (!f) return "";
  const md = await readText(f);
  const keep = ["## What the algorithms reward", "## Content strategy", "## Hook formulas", "## Structure of a"];
  return md
    .split(/\n(?=## )/)
    .filter((sec) => keep.some((k) => sec.startsWith(k)))
    .join("\n")
    .slice(0, 6000);
};

export const FILM_GUIDE = `Shot sizes: EWS (extreme wide, place + tiny people), WS (whole body + surroundings), MS (waist up), MCU (chest up), CU (face), ECU (eyes/mouth/detail), OTS (over the shoulder), POV (what a character sees), INSERT (object detail: phone screen, laptop, ball).
Angles: eye, low (hero/comic power), high (small/defeated), overhead (top-down), dutch (tilted, chaos), ground (camera on the floor).
Moves: static (tripod), handheld (energy), push-in (tension/realisation), pull-out (reveal), pan, tilt, tracking (follow), whip (fast pan = transition), orbit (around subject), crash-zoom (comic punch).
Phone lenses: 0.5x (wide, comedic distortion, show the place), 1x (normal), 2x/3x (compressed background, flattering faces), selfie.
Rules for vertical short-form: frame for 9:16; the subject's face in the upper third; the first shot must already contain the hook (no establishing intro); change the picture every 1.5–3 s; keep text inside the middle of the frame; plan a clean product moment (INSERT of the phone/laptop) for the ad beat; reuse locations so the shoot is fast.`;

/** How a sketch should look. The engine adds the shot description after this. */
export const SKETCH_STYLES: Record<string, { label: string; prefix: string; suffix: string }> = {
  pencil: {
    label: "Pencil (storyboard)",
    prefix: "rough storyboard panel, loose graphite pencil sketch on white paper, black and white, simple shapes, expressive gesture drawing,",
    suffix: "vertical 9:16 frame, no text, no letters, no watermark",
  },
  marker: {
    label: "Marker + accent color",
    prefix: "storyboard panel, grey marker sketch with bold black ink outlines, single purple accent color, clean film previsualization,",
    suffix: "vertical 9:16 frame, no text, no letters",
  },
  comic: {
    label: "Comic",
    prefix: "comic book panel, bold ink lines, flat colors, dynamic composition, funny exaggerated expressions,",
    suffix: "vertical 9:16, no speech bubbles, no text",
  },
  photo: {
    label: "Like a photo",
    prefix: "cinematic vertical film still shot on iPhone, natural light, realistic, candid,",
    suffix: "9:16, no text, no watermark",
  },
};

const SIZE_WORDS: Record<string, string> = {
  EWS: "extreme wide shot, tiny figures in a big location",
  WS: "wide shot, full body visible with the surroundings",
  MS: "medium shot from the waist up",
  MCU: "medium close-up, chest and face",
  CU: "close-up on the face",
  ECU: "extreme close-up detail",
  OTS: "over-the-shoulder shot",
  POV: "first-person point of view shot",
  INSERT: "insert close-up of an object",
};
const ANGLE_WORDS: Record<string, string> = {
  eye: "eye-level camera",
  low: "low angle looking up",
  high: "high angle looking down",
  overhead: "top-down overhead view",
  dutch: "tilted dutch angle",
  ground: "camera on the ground",
};

/** Deterministic image prompt from a shot: small LLMs write vague prompts, so we compose it ourselves. */
export const sketchPrompt = (
  shot: { size: string; angle: string; visual: string; subject: string; action: string; location: string },
  cast: { name: string; role: string; wardrobe: string }[],
  style = "pencil",
) => {
  const st = SKETCH_STYLES[style] ?? SKETCH_STYLES.pencil;
  const text = `${shot.visual} ${shot.subject} ${shot.action}`.toLowerCase();
  // Cast members named in this shot get their wardrobe, so the same person looks the same across frames.
  const who = cast
    .filter((c) => c.wardrobe && [c.name, c.role].join(" ").toLowerCase().split(/[^a-zа-я0-9]+/).some((w) => w.length > 3 && text.includes(w)))
    .map((c) => `${c.name.replace(/\(.*?\)/g, "").trim()} wears ${c.wardrobe}`)
    .join("; ");
  // A non-English action only helps when there's no English "visual".
  const scene = shot.visual || (/[а-яА-Я]/.test(shot.action) ? "" : shot.action);
  const latin = (t: string) => (/[а-яА-Я]/.test(t) ? "" : t);
  return [st.prefix, SIZE_WORDS[shot.size] ?? shot.size, ANGLE_WORDS[shot.angle] ?? shot.angle, scene, latin(shot.location) ? `setting: ${shot.location}` : "", latin(who), st.suffix]
    .filter(Boolean)
    .join(", ")
    .replace(/\.,/g, ",")
    .replace(/,\s*,/g, ",");
};
