/**
 * Sketch providers, cheapest first in spirit:
 *   sketch       built-in stick-figure boards (instant, offline, free)
 *   pollinations free online image API, no key (slow-ish, small watermark)
 *   mflux        local on this Mac: Z-Image Turbo via MLX (free, ~20-60 s/image, ~6 GB one-time download; `npm run setup`)
 *   a1111        any local Automatic1111-compatible API (Draw Things app → API server, ComfyUI bridges…)
 *   fal          fal.ai FLUX schnell, ~$0.003/image (FAL_KEY in .env)
 */
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { sketchPrompt } from "../knowledge.ts";
import { ollamaList } from "../llm.ts";
import { framesDir, loadPlan, log, now, savePlan } from "../store.ts";
import type { Plan, Shot } from "../types.ts";
import { sketchSvg } from "./sketch.ts";
import { t } from "../../shared/i18n.ts";

const run = promisify(execFile);
const W = 576;
const H = 1024; // 9:16, small = fast

export const PROVIDERS = ["sketch", "pollinations", "mflux", "a1111", "fal"] as const;
export type Provider = (typeof PROVIDERS)[number];

const MFLUX_BIN = process.env.MFLUX_BIN ?? path.join(os.homedir(), ".local/bin/mflux-generate-z-image-turbo");
const MFLUX_CACHE = path.join(os.homedir(), ".cache/huggingface/hub/models--Tongyi-MAI--Z-Image-Turbo");
const A1111 = process.env.A1111_URL ?? "http://127.0.0.1:7860";

const a1111Up = async () => {
  try {
    const r = await fetch(`${A1111}/sdapi/v1/options`, { signal: AbortSignal.timeout(800) });
    return r.ok;
  } catch {
    return false;
  }
};

export const providerStatus = async () => ({
  sketch: { ok: true, label: t("Stick figures (built in)"), cost: t("free · instant · offline") },
  pollinations: { ok: true, label: t("Pollinations (online)"), cost: t("free · ~16 s · watermark") },
  mflux: {
    ok: fs.existsSync(MFLUX_BIN) && fs.existsSync(MFLUX_CACHE),
    label: t("Local: Z-Image Turbo (mflux)"),
    cost: t("free · ~30 s on this Mac"),
    hint: fs.existsSync(MFLUX_BIN) ? t("The model downloads on first use (~6 GB): npm run setup -- images") : t("Install with: npm run setup -- images"),
  },
  a1111: { ok: await a1111Up(), label: t("Local: Draw Things / A1111"), cost: t("free"), hint: t("Start the API server at {url}", { url: A1111 }) },
  fal: { ok: Boolean(process.env.FAL_KEY), label: "fal.ai FLUX schnell", cost: t("~$0.003 / frame"), hint: t("Add FAL_KEY to .env") },
});

/** Best AI provider that's ready right now (local first, then cheap, then free online). */
export const autoProvider = async (): Promise<Provider> => {
  const st = await providerStatus();
  if (process.env.IMAGE_PROVIDER && (PROVIDERS as readonly string[]).includes(process.env.IMAGE_PROVIDER)) return process.env.IMAGE_PROVIDER as Provider;
  if (st.mflux.ok) return "mflux";
  if (st.a1111.ok) return "a1111";
  if (st.fal.ok) return "fal";
  return "pollinations";
};

let lastPollinations = 0;
const seedFor = (planId: string) => [...planId].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 1_000_000;

/** Free the RAM Ollama holds before a local image model loads (16 GB Macs can't hold both comfortably). */
const unloadOllama = async () => {
  for (const model of await ollamaList()) {
    await fetch(`${process.env.OLLAMA_HOST ?? "http://127.0.0.1:11434"}/api/generate`, {
      method: "POST",
      body: JSON.stringify({ model, keep_alive: 0 }),
    }).catch(() => {});
  }
};

const generate = async (provider: Provider, prompt: string, out: string, seed: number, shot: Shot, n: number): Promise<string> => {
  switch (provider) {
    case "sketch": {
      const f = `${out}.svg`;
      await fsp.writeFile(f, sketchSvg(shot, n));
      return f;
    }
    case "pollinations": {
      // Anonymous tier allows roughly one image every ~15 s: pace requests and back off when refused.
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt.slice(0, 900))}?width=${W}&height=${H}&seed=${seed}&nologo=true&model=flux`;
      for (let attempt = 0; attempt < 4; attempt++) {
        const wait = lastPollinations + 16_000 - Date.now();
        if (wait > 0) await new Promise((res) => setTimeout(res, wait));
        lastPollinations = Date.now();
        const r = await fetch(url, { signal: AbortSignal.timeout(120_000) }).catch((e) => e as Error);
        if (r instanceof Response && r.ok && r.headers.get("content-type")?.startsWith("image/")) {
          const f = `${out}.jpg`;
          await fsp.writeFile(f, Buffer.from(await r.arrayBuffer()));
          return f;
        }
        await new Promise((res) => setTimeout(res, 10_000 * (attempt + 1)));
      }
      throw new Error(t("Pollinations didn't answer (busy or rate-limiting). Try ↻ in a minute or pick another image model."));
    }
    case "mflux": {
      await unloadOllama();
      const f = `${out}.png`;
      await new Promise<void>((resolve, reject) => {
        const p = spawn(MFLUX_BIN, ["--prompt", prompt, "--width", String(W), "--height", String(H), "--steps", "9", "--seed", String(seed), "-q", process.env.MFLUX_Q ?? "4", "--output", f], {
          stdio: ["ignore", "ignore", "pipe"],
        });
        let err = "";
        p.stderr.on("data", (d) => (err = (err + d).slice(-2000)));
        p.on("error", reject);
        p.on("close", (code) => (code === 0 && fs.existsSync(f) ? resolve() : reject(new Error(t("mflux failed: {error}", { error: err.trim().split("\n").pop() ?? "" })))));
      });
      return f;
    }
    case "a1111": {
      const r = await fetch(`${A1111}/sdapi/v1/txt2img`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ prompt, negative_prompt: "text, letters, watermark, logo", width: W, height: H, steps: 8, seed, cfg_scale: 2 }),
        signal: AbortSignal.timeout(300_000),
      });
      if (!r.ok) throw new Error(t("The local API returned {status}", { status: r.status }));
      const j = (await r.json()) as { images: string[] };
      const f = `${out}.png`;
      await fsp.writeFile(f, Buffer.from(j.images[0], "base64"));
      return f;
    }
    case "fal": {
      const r = await fetch("https://fal.run/fal-ai/flux/schnell", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Key ${process.env.FAL_KEY}` },
        body: JSON.stringify({ prompt, image_size: { width: W, height: H }, num_inference_steps: 4, seed, enable_safety_checker: true }),
        signal: AbortSignal.timeout(120_000),
      });
      if (!r.ok) throw new Error(`fal.ai ${r.status}: ${(await r.text()).slice(0, 200)}`);
      const j = (await r.json()) as { images: { url: string }[] };
      const img = await fetch(j.images[0].url);
      const f = `${out}.jpg`;
      await fsp.writeFile(f, Buffer.from(await img.arrayBuffer()));
      return f;
    }
  }
};

// ── Queue: one image at a time (local models need all the RAM), visible to the UI ────────────
export type Job = { planId: string; shotId: string; provider: Provider; style: string; state: "queued" | "drawing"; started?: string };
export const jobs: Job[] = [];
let busy = false;

const pump = async () => {
  if (busy) return;
  const job = jobs.find((j) => j.state === "queued");
  if (!job) return;
  busy = true;
  job.state = "drawing";
  job.started = now();
  try {
    await drawOne(job.planId, job.shotId, job.provider, job.style);
  } catch (e) {
    await log(t("The sketch failed ({provider}): {error}", { provider: job.provider, error: (e as Error).message }), "warn", job.planId);
  } finally {
    jobs.splice(jobs.indexOf(job), 1);
    busy = false;
    void pump();
  }
};

/** Draw one shot now and attach the frame to the plan. */
export const drawOne = async (planId: string, shotId: string, provider: Provider, style = "pencil") => {
  let plan = await loadPlan(planId);
  const n = plan.shots.findIndex((s) => s.id === shotId);
  if (n < 0) return plan;
  const shot = plan.shots[n];
  const prompt = sketchPrompt(shot, plan.cast, style);
  await fsp.mkdir(framesDir(planId), { recursive: true });
  const stamp = Date.now().toString(36);
  const file = await generate(provider, prompt, path.join(framesDir(planId), `${shot.id}-${provider}-${stamp}`), seedFor(planId) + n, shot, n + 1);
  plan = await loadPlan(planId); // re-read: the user may have edited while we drew
  const s = plan.shots.find((x) => x.id === shotId);
  if (!s) return plan;
  const frame = { file: path.basename(file), provider, prompt, created: now() };
  s.frames.push(frame);
  // AI frames win over stick figures automatically; a picked AI frame stays picked.
  const pickedProvider = s.frames.find((f) => f.file === s.pick)?.provider;
  if (!s.pick || provider !== "sketch" || pickedProvider === "sketch") s.pick = frame.file;
  return savePlan(plan);
};

/** Queue sketches for a whole plan (or some shots). Returns immediately; frames appear as they finish. */
export const queueDraw = async (planId: string, opts: { shotIds?: string[]; provider?: Provider | "auto"; style?: string } = {}) => {
  const plan = await loadPlan(planId);
  const provider = !opts.provider || opts.provider === "auto" ? await autoProvider() : opts.provider;
  const ids = opts.shotIds?.length ? opts.shotIds : plan.shots.map((s) => s.id);
  for (const shotId of ids) {
    if (!jobs.some((j) => j.planId === planId && j.shotId === shotId && j.state === "queued"))
      jobs.push({ planId, shotId, provider, style: opts.style ?? "pencil", state: "queued" });
  }
  await log(t(ids.length === 1 ? "Drawing {n} shot with {provider}" : "Drawing {n} shots with {provider}", { n: ids.length, provider }), "work", planId);
  void pump();
  return { provider, queued: ids.length };
};

/** Stick figures for every shot that has no frame yet: instant, so a new storyboard is never empty. */
export const sketchMissing = async (plan: Plan) => {
  for (const [i, s] of plan.shots.entries()) {
    if (s.frames.length) continue;
    const file = path.join(framesDir(plan.id), `${s.id}-sketch-${Date.now().toString(36)}`);
    await fsp.mkdir(framesDir(plan.id), { recursive: true });
    const f = await generate("sketch", "", file, 0, s, i + 1);
    s.frames.push({ file: path.basename(f), provider: "sketch", prompt: "", created: now() });
    s.pick ??= path.basename(f);
  }
  return savePlan(plan);
};

/** Waits until the queue for a plan is empty (CLI use). */
export const drained = async (planId: string) => {
  while (jobs.some((j) => j.planId === planId)) await new Promise((r) => setTimeout(r, 500));
};

export const hasBinary = async (bin: string) => {
  try {
    await run("which", [bin]);
    return true;
  } catch {
    return false;
  }
};
