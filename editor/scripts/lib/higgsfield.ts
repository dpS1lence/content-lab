/**
 * Higgsfield elements: premium objects (3D/glass icons, product shots, logos restyled) generated on a
 * transparent background through the Higgsfield CLI (`higgsfield`, logged in once with `higgsfield auth login`),
 * then imported into the library with their prompt. Not for whole generated scenes: your own footage
 * stays the picture; elements pop in beside it.
 *
 *  - image elements: gpt_image_2_6 with background=transparent (PNG)
 *  - animated elements (--animate): the same model as a short GIF, converted to VP9-alpha WebM ("overlay" assets)
 *  - --ref: your own product photo / app screenshot / logo as an image reference ("make this a premium 3D icon")
 *  - elementFromImage: your own photo / logo cut out locally (no generation, no credits)
 * Models that can't render transparency are cut out locally with Apple Vision (scripts/face/cutout.swift).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { ELEMENT_MODEL, ELEMENT_STYLES, type ElementStyle } from "../../brand/elements";
import { LICENSES, type Asset } from "../../src/lab/library";
import { cutout } from "./analyze";
import { LIB_ROOT, upsertAsset } from "./library";
import { commandFor } from "../../../shared/platform";
import { exec, footageRel, probe, slugify } from "./store";

/** The Higgsfield CLI (`npm i -g @higgsfield/cli`): found on PATH, ~/.local/bin or npm's global folder. */
const [HF, HF_PRE] = commandFor("higgsfield");
const rel = footageRel;

/** Every http(s) URL with an image/video extension anywhere in the CLI's JSON output. */
const urlsIn = (x: unknown): string[] => {
  const s = JSON.stringify(x);
  return [...new Set(s.match(/https?:\/\/[^"\\\s]+?\.(?:png|webp|jpe?g|gif|mp4|webm)(?:\?[^"\\\s]*)?/gi) ?? [])];
};

/**
 * Image models in order of preference. The first one makes true transparent PNGs (and GIFs for --animate)
 * but needs a paid Higgsfield plan; the others render on white and go through Higgsfield's background remover.
 * Force one with LAB_ELEMENT_MODEL.
 */
const MODELS = [
  { id: ELEMENT_MODEL, transparent: true, batch: true, animate: true },
  { id: "nano_banana_2_1", transparent: false, batch: false, animate: false },
  { id: "nano_banana", transparent: false, batch: false, animate: false },
] as const;

const hf = async (args: string[]) => {
  try {
    const { stdout } = await exec(HF, [...HF_PRE, ...args, "--wait", "--json"], { maxBuffer: 32 * 1024 * 1024, timeout: 15 * 60 * 1000 });
    try {
      return urlsIn(JSON.parse(stdout));
    } catch {
      return urlsIn(stdout);
    }
  } catch (e) {
    const msg = `${(e as { stderr?: string }).stderr ?? ""} ${(e as Error).message}`;
    throw new Error(msg.includes("plan_required") ? "PLAN" : msg.includes("insufficient") || msg.includes("credits") ? `Not enough Higgsfield credits: ${msg.slice(-200)}` : msg.slice(-400));
  }
};

const download = async (url: string) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Download failed ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
};

export const generateElement = async (opts: {
  what: string;
  style?: ElementStyle;
  as?: string;
  variants?: number;
  ref?: string;
  animate?: boolean;
  quality?: "low" | "medium" | "high";
  log?: (s: string) => void;
}): Promise<Asset[]> => {
  const log = opts.log ?? console.log;
  const style = opts.style ?? "glass";
  const prompt = `${opts.what}. ${ELEMENT_STYLES[style]}`;
  const n = Math.max(1, Math.min(4, opts.variants ?? 1));
  const chain = MODELS.filter((m) => (!process.env.LAB_ELEMENT_MODEL || m.id === process.env.LAB_ELEMENT_MODEL) && (!opts.animate || m.animate));
  const refArgs = opts.ref ? ["--image-references", opts.ref] : [];

  let urls: string[] = [];
  let transparent = true;
  for (const m of chain) {
    try {
      log(`Higgsfield ${m.id}: ${n} ${style} element(s): ${opts.what}`);
      if (m.transparent) {
        urls = await hf([
          "generate", "create", m.id, "--prompt", prompt,
          "--background", opts.animate ? "auto" : "transparent", "--quality", opts.quality ?? "high", "--aspect_ratio", "1:1", "--batch_size", String(n),
          ...(opts.animate ? ["--output_format", "gif", "--frame_count", "16", "--frame_duration_ms", "80"] : ["--output_format", "png"]),
          ...refArgs,
        ]);
      } else {
        const onWhite = prompt.replace("isolated on a transparent background", "isolated on a plain pure white seamless background");
        for (let i = 0; i < n; i++) urls.push(...(await hf(["generate", "create", m.id, "--prompt", onWhite, "--aspect_ratio", "1:1", ...refArgs])).slice(0, 1));
      }
      transparent = m.transparent;
      break;
    } catch (e) {
      if ((e as Error).message !== "PLAN") throw e;
      log(`  ${m.id} needs a paid Higgsfield plan; trying the next model`);
    }
  }
  urls = urls.slice(0, n);
  if (!urls.length) throw new Error(opts.animate ? "Animated elements need the gpt_image model (paid Higgsfield plan)." : "Higgsfield returned no media.");

  const base = opts.as ?? `el-${slugify(opts.what).slice(0, 28)}-${style}`;
  const out: Asset[] = [];
  for (const [i, url] of urls.entries()) {
    const id = urls.length > 1 ? `${base}-${i + 1}` : base;
    const buf = await download(url);
    const animated = opts.animate || /\.gif(\?|$)/i.test(url);
    const dir = path.join(LIB_ROOT, animated ? "overlay" : "sticker");
    await fs.mkdir(dir, { recursive: true });
    let file: string;
    let thumb: string;
    if (animated) {
      // GIF → VP9 WebM with alpha (Remotion plays it with <OffthreadVideo transparent>), looping-friendly.
      const gif = path.join(dir, `${id}.gif`);
      file = path.join(dir, `${id}.webm`);
      await fs.writeFile(gif, buf);
      await exec("ffmpeg", ["-v", "error", "-y", "-i", gif, "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", "0", "-crf", "24", "-auto-alt-ref", "0", file]);
      thumb = path.join(dir, `${id}.thumb.png`);
      await exec("ffmpeg", ["-v", "error", "-y", "-i", gif, "-frames:v", "1", thumb]);
      await fs.rm(gif, { force: true });
    } else {
      file = path.join(dir, `${id}.png`);
      await fs.writeFile(file, buf);
      if (!transparent) {
        // Rendered on white: cut the object out locally (Apple Vision subject lift; free and instant).
        await cutout(file, file);
        log(`  cut out`);
      }
      thumb = file;
    }
    const info = await probe(file).catch(() => undefined);
    out.push(
      await upsertAsset({
        id,
        type: animated ? "overlay" : "sticker",
        file: rel(file),
        title: `${opts.what} (${style})`,
        tags: ["element", style, ...slugify(opts.what).split("-").filter((w) => w.length > 2)],
        width: info?.width,
        height: info?.height,
        durationMs: animated ? info?.durationMs : undefined,
        source: "higgsfield",
        sourceUrl: url.split("?")[0],
        license: LICENSES.higgsfield,
        thumb: rel(thumb),
        prompt,
        added: new Date().toISOString(),
      }),
    );
    log(`  → ${id} (${rel(file)})`);
  }
  return out;
};

/** Turn your own photo (product, logo, a real object) into an element: subject cut out locally, no credits. */
export const elementFromImage = async (file: string, opts: { as?: string; title?: string } = {}): Promise<Asset> => {
  const title = opts.title ?? path.basename(file, path.extname(file));
  const id = opts.as ?? `el-${slugify(title).slice(0, 36)}-own`;
  const dir = path.join(LIB_ROOT, "sticker");
  await fs.mkdir(dir, { recursive: true });
  const out = await cutout(file, path.join(dir, `${id}.png`));
  const info = await probe(out).catch(() => undefined);
  return upsertAsset({
    id,
    type: "sticker",
    file: rel(out),
    title,
    tags: ["element", "own"],
    width: info?.width,
    height: info?.height,
    source: "local",
    license: LICENSES.own,
    thumb: rel(out),
    added: new Date().toISOString(),
  });
};
