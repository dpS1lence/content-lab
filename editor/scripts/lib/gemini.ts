/**
 * Gemini video understanding for the lab (REST, no SDK). Gemini *watches* the footage and the cut:
 *  - review:  the rendered edit, as a scrolling viewer would see it → predicted retention, swipe
 *             risks with timestamps and lab-specific fixes (they land as timestamped notes in the monitor)
 *  - scout:   raw footage before editing → best takes, bad moments (blinks, stumbles, looking away),
 *             emphasis beats, B-roll slots and element ideas
 *  - index:   your own B-roll clips → what's in them, the usable moments (so Claude places them by meaning)
 *  - hooks:   the first seconds of each hook variant side by side → which one stops the scroll
 * Key: GEMINI_API_KEY in .env. Model: LAB_GEMINI_MODEL, else the newest "flash-lite" (the cheapest tier).
 * Cost control: video goes in at low media resolution (~66 tokens/frame instead of 258) and 1-2 fps,
 * so a 30-s review is roughly 10k input tokens (a fraction of a cent on Flash-Lite).
 */
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { FUNNEL } from "../../src/lab/strategy";
import type { Project, Word } from "../../src/lab/schema";
import { outputWords } from "../../src/lab/timeline";
import { env } from "./library";
import { config } from "../../../shared/workspace";
import { REPO } from "./store";

const API = "https://generativelanguage.googleapis.com";
const CACHE = path.join(REPO, "work", "gemini-uploads.json");

const headers = async (extra: Record<string, string> = {}) => ({ "x-goog-api-key": await env("GEMINI_API_KEY"), ...extra });

const call = async (url: string, init: RequestInit) => {
  const r = await fetch(url, init);
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 400)}`);
  return r;
};

/** Newest generally-available "flash-lite" model with generateContent: the cheapest tier (override with LAB_GEMINI_MODEL). */
let modelPromise: Promise<string> | null = null;
export const geminiModel = () =>
  (modelPromise ??= (async () => {
    if (process.env.LAB_GEMINI_MODEL) return process.env.LAB_GEMINI_MODEL;
    const r = await call(`${API}/v1beta/models?pageSize=200`, { headers: await headers() });
    const { models = [] } = (await r.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
    const ver = (n: string) => Number(n.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
    const lite = models
      .map((m) => ({ ...m, id: m.name.replace(/^models\//, "") }))
      .filter((m) => m.supportedGenerationMethods?.includes("generateContent") && /^gemini-[\d.]+-flash-lite(-preview)?(-\d\d-\d\d)?$/.test(m.id))
      .sort((a, b) => ver(b.id) - ver(a.id) || Number(a.id.includes("preview")) - Number(b.id.includes("preview")));
    return lite[0]?.id ?? "gemini-2.5-flash-lite";
  })());

type Uploaded = { uri: string; mimeType: string; expires: number };

/** Upload a video once (Files API, resumable); reuses the upload for ~46 h (Gemini keeps files 48 h). */
export const uploadVideo = async (abs: string, log: (s: string) => void = console.log): Promise<Uploaded> => {
  const st = await fs.stat(abs);
  const key = crypto.createHash("sha1").update(`${abs}:${st.size}:${st.mtimeMs}`).digest("hex");
  const cache: Record<string, Uploaded> = JSON.parse(await fs.readFile(CACHE, "utf8").catch(() => "{}"));
  if (cache[key] && cache[key].expires > Date.now()) return cache[key];
  const mimeType = abs.endsWith(".mov") ? "video/quicktime" : abs.endsWith(".webm") ? "video/webm" : "video/mp4";
  log(`Uploading ${path.basename(abs)} to Gemini (${(st.size / 1e6).toFixed(1)} MB)…`);
  const start = await call(`${API}/upload/v1beta/files`, {
    method: "POST",
    headers: await headers({
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(st.size),
      "X-Goog-Upload-Header-Content-Type": mimeType,
      "content-type": "application/json",
    }),
    body: JSON.stringify({ file: { display_name: path.basename(abs) } }),
  });
  const uploadUrl = start.headers.get("x-goog-upload-url");
  if (!uploadUrl) throw new Error("Gemini upload: no upload URL");
  const done = await call(uploadUrl, {
    method: "POST",
    headers: { "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize" },
    body: await fs.readFile(abs),
  });
  let file = ((await done.json()) as { file: { name: string; uri: string; state: string } }).file;
  for (let i = 0; file.state === "PROCESSING" && i < 120; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    file = (await (await call(`${API}/v1beta/${file.name}`, { headers: await headers() })).json()) as typeof file;
  }
  if (file.state !== "ACTIVE") throw new Error(`Gemini file ${file.name} is ${file.state}`);
  const up = { uri: file.uri, mimeType, expires: Date.now() + 46 * 3600 * 1000 };
  await fs.mkdir(path.dirname(CACHE), { recursive: true });
  await fs.writeFile(CACHE, JSON.stringify({ ...cache, [key]: up }, null, 1));
  return up;
};

/** Ask Gemini about one or more videos; returns parsed JSON matching `schema`. */
export const askVideos = async <T>(videos: { file: Uploaded; label?: string; fps?: number }[], prompt: string, schema: object): Promise<T> => {
  const parts: object[] = [];
  for (const v of videos) {
    if (v.label) parts.push({ text: v.label });
    parts.push({ fileData: { fileUri: v.file.uri, mimeType: v.file.mimeType }, videoMetadata: { fps: v.fps ?? 1 } });
  }
  parts.push({ text: prompt });
  const model = await geminiModel();
  const r = await call(`${API}/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: await headers({ "content-type": "application/json" }),
    body: JSON.stringify({
      contents: [{ role: "user", parts }],
      generationConfig: { responseMimeType: "application/json", responseSchema: schema, temperature: 0.3, mediaResolution: "MEDIA_RESOLUTION_LOW", maxOutputTokens: 8192 },
    }),
  });
  const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number } };
  const u = j.usageMetadata;
  if (u) console.log(`  Gemini ${model}: ${u.promptTokenCount ?? 0} in / ${(u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0)} out tokens`);
  const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new Error(`Gemini returned no content: ${JSON.stringify(j).slice(0, 300)}`);
  return JSON.parse(text) as T;
};

/* ── schemas (Gemini OpenAPI subset) ─────────────────────────────────── */
const S = (type: string, extra: object = {}) => ({ type, ...extra });
const O = (properties: Record<string, object>, required = Object.keys(properties)) => ({ type: "OBJECT", properties, required, propertyOrdering: Object.keys(properties) });
const A = (items: object) => ({ type: "ARRAY", items });

export const FIX_KINDS = ["cut", "tighten", "reorder", "zoom", "hold", "broll", "element", "sound", "music", "caption", "hook", "cta", "voice", "reshoot"] as const;

export type Review = {
  verdict: string;
  hookScore: number;
  hold3s: number;
  completion: number;
  curve: { sec: number; retention: number }[];
  issues: { atSec: number; endSec: number; severity: "high" | "medium" | "low"; category: string; what: string; why: string; fix: string; fixKind: string }[];
  strengths: string[];
  bestMoments: { atSec: number; why: string }[];
};

export const REVIEW_SCHEMA = O({
  verdict: S("STRING", { description: "Two sentences: would this stop the scroll and hold a potential customer, and the single biggest fix." }),
  hookScore: S("INTEGER", { description: "0-10: how strongly the first 2 seconds stop the scroll." }),
  hold3s: S("INTEGER", { description: "Predicted % of viewers still watching at 3 s." }),
  completion: S("INTEGER", { description: "Predicted % who watch to the end." }),
  curve: A(O({ sec: S("NUMBER"), retention: S("INTEGER", { description: "Predicted % still watching." }) })),
  issues: A(
    O({
      atSec: S("NUMBER"),
      endSec: S("NUMBER"),
      severity: S("STRING", { enum: ["high", "medium", "low"] }),
      category: S("STRING", { enum: ["hook", "pacing", "dead-moment", "visual", "framing", "audio", "music", "caption", "clarity", "cta", "brand", "performance"] }),
      what: S("STRING", { description: "What the viewer sees/hears at that moment that makes them want to swipe." }),
      why: S("STRING"),
      fix: S("STRING", { description: "A concrete fix in the lab's vocabulary (exact words to cut, where to zoom, what element/B-roll to show, which sound)." }),
      fixKind: S("STRING", { enum: [...FIX_KINDS] }),
    }),
  ),
  strengths: A(S("STRING")),
  bestMoments: A(O({ atSec: S("NUMBER"), why: S("STRING") })),
});

export type Scout = {
  summary: string;
  takes: { startSec: number; endSec: number; quality: number; energy: number; note: string }[];
  badMoments: { atSec: number; endSec: number; kind: string; note: string }[];
  emphasis: { atSec: number; word: string; why: string }[];
  brollSlots: { atSec: number; endSec: number; show: string; why: string }[];
  elementIdeas: { atSec: number; endSec: number; element: string; why: string }[];
  framing: string;
};

export const SCOUT_SCHEMA = O({
  summary: S("STRING", { description: "What was recorded and how usable it is, in 2-3 sentences." }),
  takes: A(O({ startSec: S("NUMBER"), endSec: S("NUMBER"), quality: S("INTEGER", { description: "0-10 delivery quality" }), energy: S("INTEGER", { description: "0-10" }), note: S("STRING", { description: "What is said + why this take is better/worse than its retakes." }) })),
  badMoments: A(O({ atSec: S("NUMBER"), endSec: S("NUMBER"), kind: S("STRING", { enum: ["blink", "stumble", "looks-away", "out-of-focus", "bad-expression", "noise", "dead-air", "off-script"] }), note: S("STRING") })),
  emphasis: A(O({ atSec: S("NUMBER"), word: S("STRING", { description: "The exact spoken word (original language)." }), why: S("STRING") })),
  brollSlots: A(O({ atSec: S("NUMBER"), endSec: S("NUMBER"), show: S("STRING", { description: "What to show: prefer the speaker's own product footage / app screens over stock." }), why: S("STRING") })),
  elementIdeas: A(O({ atSec: S("NUMBER"), endSec: S("NUMBER"), element: S("STRING", { description: "A premium 3D/glass object or icon that would pop in here (e.g. 'glossy purple calendar with a checkmark')." }), why: S("STRING") })),
  framing: S("STRING", { description: "Where the face sits, headroom, lighting and background notes." }),
});

export type Index = { summary: string; tags: string[]; quality: number; moments: { startSec: number; endSec: number; text: string; quality: number }[] };
export const INDEX_SCHEMA = O({
  summary: S("STRING"),
  tags: A(S("STRING")),
  quality: S("INTEGER", { description: "0-10 visual quality (sharpness, light, steadiness)." }),
  moments: A(O({ startSec: S("NUMBER"), endSec: S("NUMBER"), text: S("STRING", { description: "What is visible; name UI screens/products exactly." }), quality: S("INTEGER") })),
});

export type HookRank = { ranking: { index: number; score: number; why: string }[]; advice: string };
export const HOOK_SCHEMA = O({
  ranking: A(O({ index: S("INTEGER", { description: "1-based clip number" }), score: S("INTEGER", { description: "0-10 scroll-stopping power" }), why: S("STRING") })),
  advice: S("STRING", { description: "How to make the best hook even stronger." }),
});

/* ── prompts ─────────────────────────────────────────────────────────── */
export const projectContext = (p: Project, transcripts: Record<string, Word[]>, editingRules = "") => {
  const f = FUNNEL[p.strategy.funnel];
  const words = outputWords(p, transcripts).map((w) => w.text.trim()).join(" ");
  return [
    `Brand: ${config.brand.name} (${config.brand.description}). Audience: the brand's customers scrolling TikTok/Reels/Shorts.`,
    `Video: "${p.title}" · language ${p.language === "bg" ? "Bulgarian" : "English"} · funnel ${f.name}: ${f.goal} CTA style: ${f.cta}.`,
    p.overlays.hook ? `On-screen hook: "${p.overlays.hook.text}".` : "",
    p.strategy.script.length ? `Script beats: ${p.strategy.script.map((l) => `[${l.beat}] ${l.text}`).join(" | ")}` : "",
    words ? `Spoken words (after the cut): ${words}` : "",
    `House rules: on-screen text is only the hook (first ~2.6 s) and burned-in captions; re-hooks come from structure, snap zooms and sound, not text cards. Target 20-45 s. B-roll should be the speaker's own product footage or app screens; premium 3D/glass elements can pop in beside the face.`,
    editingRules ? `This creator's own editing rules (never suggest a fix that breaks one):\n${editingRules}` : "",
  ]
    .filter(Boolean)
    .join("\n");
};

export const REVIEW_PROMPT = (ctx: string) => `${ctx}

You are a world-class short-form editor and retention analyst. Watch this edit exactly as a busy potential customer would, frame by frame, with sound.
Judge it like the TikTok/Reels ranking does: swipe-away in the first 1-3 s, average watch time, rewatches, saves/comments.
Find every moment a viewer would be tempted to swipe (dead air, a static shot that runs too long, a cut that lands on a blink, unclear sentence, weak framing, music fighting the voice, a payoff that doesn't land, a CTA that doesn't fit the funnel stage).
For each issue give the exact timestamp and a concrete fix the editor can apply. Do not invent problems; if something is good, say so in strengths.
Timestamps are seconds from the start of this video. Answer in English; quote spoken words exactly as spoken, in their original language.`;

export const SCOUT_PROMPT = (ctx: string) => `${ctx}

You are the editor receiving this RAW recording (before any cut). Watch all of it with sound.
Identify the takes (and retakes of the same line: say which is best), moments that must not be used (blinks, stumbles, looking away, out of focus, bad expression, noise),
words worth a punch-in zoom, where B-roll or an app screen would help understanding, and where a premium element (3D/glass object, icon, number) would add punch beside the face.
Timestamps are seconds into this raw file. Answer in English; quote spoken words exactly, in their original language.`;

export const INDEX_PROMPT = `This is a B-roll clip recorded by ${config.brand.name} (${config.brand.description}) for its short videos.
Describe what is visible so an editor can find it later: name UI screens, devices, products and actions exactly, list usable moments with start/end seconds, and rate visual quality honestly.`;

export const HOOK_PROMPT = (ctx: string, n: number) => `${ctx}

Above are ${n} versions of the same video's opening (clip 1..${n}); only the hook differs. For a potential customer scrolling fast,
rank them by how strongly they stop the scroll in the first 2 seconds (clarity, curiosity, relevance, readability of the on-screen text). Be decisive.`;
