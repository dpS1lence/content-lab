/**
 * Inspiration feed: paste a TikTok/Instagram/YouTube link (or drop a screen recording / screenshot).
 * Pipeline, all local and free: metadata (oEmbed / yt-dlp) → video → key frames (ffmpeg) → transcript (mlx-whisper)
 * → what the vision model sees → a breakdown: hook, format, structure, why it works, how to steal it for the brand.
 */
import { execFile } from "node:child_process";
import { t } from "../shared/i18n.ts";
import { LANG_NAME, config } from "../shared/workspace.ts";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { brandContext } from "./knowledge.ts";
import { ask } from "./llm.ts";
import { inspoDir, listInspo, loadInspo, log, newInspoId, now, saveInspo } from "./store.ts";
import type { Inspo } from "./types.ts";

const run = promisify(execFile);
const BIN = (name: string) => [path.join(os.homedir(), ".local/bin", name), `/opt/homebrew/bin/${name}`, `/usr/local/bin/${name}`].find((p) => fs.existsSync(p)) ?? name;
const exists = (p: string) => fs.existsSync(p);

export const platformOf = (url: string): Inspo["platform"] =>
  /tiktok\.com/.test(url) ? "tiktok" : /instagram\.com/.test(url) ? "instagram" : /youtu\.?be/.test(url) ? "youtube" : "other";

export const toolStatus = () => ({
  ytdlp: exists(BIN("yt-dlp")),
  ffmpeg: exists(BIN("ffmpeg")),
  whisper: exists(BIN("mlx_whisper")),
});

const download = async (url: string, file: string) => {
  const r = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!r.ok) throw new Error(`${r.status}`);
  await fsp.writeFile(file, Buffer.from(await r.arrayBuffer()));
};

/** TikTok and YouTube have keyless oEmbed: caption, author and thumbnail even when the video download fails. */
const oembed = async (x: Inspo) => {
  const ep = x.platform === "tiktok" ? "https://www.tiktok.com/oembed?url=" : x.platform === "youtube" ? "https://www.youtube.com/oembed?format=json&url=" : null;
  if (!x.url) return;
  x.author ||= x.url.match(/@([\w.\-]+)/)?.[1];
  if (!ep) return;
  try {
    const r = await fetch(ep + encodeURIComponent(x.url), { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) return;
    const j = (await r.json()) as { title?: string; author_name?: string; author_unique_id?: string; thumbnail_url?: string };
    x.caption ||= j.title;
    x.author ||= j.author_unique_id ?? j.author_name;
    if (j.thumbnail_url && !x.thumb) {
      await download(j.thumbnail_url, path.join(inspoDir(x.id), "thumb.jpg"));
      x.thumb = "thumb.jpg";
    }
  } catch {
    /* metadata is a nice-to-have */
  }
};

const ytdlp = async (x: Inspo) => {
  if (!x.url || !toolStatus().ytdlp) return;
  const dir = inspoDir(x.id);
  const args = ["--no-playlist", "--max-filesize", "250M", "-f", "b[ext=mp4][height<=1280]/bv*[height<=1280]+ba/b", "--merge-output-format", "mp4", "--write-info-json", "--write-thumbnail", "--convert-thumbnails", "jpg", "-o", path.join(dir, "video.%(ext)s"), x.url];
  // Instagram often needs a logged-in session: opt in with INSTA_COOKIES_BROWSER=chrome (reads your browser's cookies locally).
  if (x.platform === "instagram" && process.env.INSTA_COOKIES_BROWSER) args.unshift("--cookies-from-browser", process.env.INSTA_COOKIES_BROWSER);
  try {
    await run(BIN("yt-dlp"), args, { timeout: 180_000 });
  } catch (e) {
    const msg = String((e as { stderr?: string }).stderr ?? e).split("\n").filter((l) => /ERROR/.test(l)).pop() ?? "download failed";
    await log(t("The video didn't download ({error}). Using only the caption/thumbnail; drop a screen recording for a full breakdown.", { error: msg.slice(0, 140) }), "warn", x.id);
    return;
  }
  if (exists(path.join(dir, "video.mp4"))) x.video = "video.mp4";
  if (exists(path.join(dir, "video.jpg"))) x.thumb ||= "video.jpg";
  const info = await fsp.readFile(path.join(dir, "video.info.json"), "utf8").then(JSON.parse).catch(() => null);
  if (info) {
    x.caption = info.description || info.title || x.caption;
    x.author ||= info.uploader || info.uploader_id;
    await fsp.rm(path.join(dir, "video.info.json"), { force: true }); // big and noisy; we kept what we need
  }
};

/** 6 frames: the hook (0.3 s, 1.5 s) and 4 spread across the rest. */
const frames = async (x: Inspo) => {
  if (!x.video) return;
  const dir = inspoDir(x.id);
  const f = path.join(dir, x.video);
  const { stdout } = await run(BIN("ffprobe"), ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]);
  const dur = Number(stdout.trim()) || 10;
  const times = [0.3, Math.min(1.5, dur * 0.1), ...[0.3, 0.5, 0.7, 0.9].map((p) => dur * p)];
  x.frames = [];
  for (const [i, t] of times.entries()) {
    const out = `frame-${i + 1}.jpg`;
    await run(BIN("ffmpeg"), ["-y", "-v", "error", "-ss", t.toFixed(2), "-i", f, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", path.join(dir, out)]);
    if (exists(path.join(dir, out))) x.frames.push(out);
  }
  x.thumb ||= x.frames[0];
};

const transcribe = async (x: Inspo) => {
  if (!x.video || !toolStatus().whisper) return;
  const dir = inspoDir(x.id);
  try {
    await run(BIN("mlx_whisper"), [path.join(dir, x.video), "--model", "mlx-community/whisper-large-v3-turbo", "--output-format", "txt", "--output-dir", dir, "--output-name", "transcript"], { timeout: 300_000 });
    x.transcript = (await fsp.readFile(path.join(dir, "transcript.txt"), "utf8")).trim();
  } catch {
    /* no speech or no model: fine */
  }
};

const look = async (x: Inspo) => {
  const imgs = (x.frames?.length ? x.frames : x.thumb ? [x.thumb] : []).slice(0, 6);
  if (!imgs.length) return;
  const buffers = await Promise.all(imgs.map((f) => fsp.readFile(path.join(inspoDir(x.id), f))));
  const { data } = await ask<{ frames: string[] }>({
    system: "You describe frames from a short vertical video for a video director. Be literal and specific: people, wardrobe, location, camera framing, text on screen, props, anything unusual.",
    prompt: `These are ${buffers.length} frames in order (the first ones are the first 2 seconds). Describe each in one sentence.`,
    images: buffers,
    schema: { type: "object", properties: { frames: { type: "array", items: { type: "string" } } }, required: ["frames"] },
    temperature: 0.2,
  });
  x.seen = data.frames.map((d, i) => `${i + 1}. ${d}`).join("\n");
};

const breakdown = async (x: Inspo) => {
  const { data } = await ask<NonNullable<Inspo["breakdown"]>>({
    system: `You reverse-engineer viral short-form videos so the brand ${config.brand.name} (${config.brand.url}) can reuse the FORMAT (never copy the content). Write every field in ${LANG_NAME}.\n\n${await brandContext()}`,
    prompt: `Platform: ${x.platform}${x.author ? ` · @${x.author}` : ""}
Caption: ${x.caption ?? "(none)"}
Why I saved it: ${x.note ?? "(no note)"}
What's on screen, frame by frame:
${x.seen ?? "(no frames)"}
What's said:
${x.transcript?.slice(0, 3000) ?? "(no transcript)"}

Break it down, in ${LANG_NAME}. "stealThis": one concrete idea for how we'd use this format for ${config.brand.name} (for its audience, see the brand file), with a real feature from the brand file. Tags: 3-6 short lowercase tags in ${LANG_NAME} (format, tone, topic).`,
    schema: {
      type: "object",
      properties: {
        hook: { type: "string" },
        format: { type: "string" },
        structure: { type: "array", items: { type: "string" } },
        grabbers: { type: "array", items: { type: "string" } },
        whyItWorks: { type: "string" },
        stealThis: { type: "string" },
        tags: { type: "array", items: { type: "string" } },
      },
      required: ["hook", "format", "structure", "grabbers", "whyItWorks", "stealThis", "tags"],
    },
    temperature: 0.4,
  });
  x.breakdown = data;
};

// ── Queue ────────────────────────────────────────────────────────────────
const queue: string[] = [];
let busy = false;
const pump = async () => {
  if (busy || !queue.length) return;
  busy = true;
  const id = queue.shift()!;
  try {
    await process1(id);
  } finally {
    busy = false;
    void pump();
  }
};

const step = async (x: Inspo, status: Inspo["status"], fn: (x: Inspo) => Promise<void>) => {
  x.status = status;
  await saveInspo(x);
  await fn(x);
  await saveInspo(x);
};

const process1 = async (id: string) => {
  const x = await loadInspo(id);
  try {
    await step(x, "fetching", async (x) => {
      await oembed(x);
      await ytdlp(x);
      if (!x.video && x.thumb === undefined) {
        // A file drop: video or image already in the folder.
        const files = await fsp.readdir(inspoDir(x.id));
        const vid = files.find((f) => /\.(mp4|mov|m4v|webm)$/i.test(f));
        const img = files.find((f) => /\.(jpe?g|png|webp|heic)$/i.test(f));
        if (vid) x.video = vid;
        else if (img) x.thumb = img;
      }
      await frames(x);
      if (!x.video && !x.thumb && !x.caption)
        throw new Error(toolStatus().ytdlp ? t("Couldn't download it (private, deleted or needs a login). Drop a screen recording instead.") : t("Video downloads aren't set up: run npm run setup, then “Analyze again”. Or drop a screen recording."));
    });
    await step(x, "analyzing", async (x) => {
      await transcribe(x);
      await look(x).catch((e) => log(t("Skipped the visual analysis: {error}", { error: (e as Error).message }), "warn", x.id));
      await breakdown(x);
    });
    x.status = "done";
    delete x.error;
    await saveInspo(x);
    await log(t("Analyzed {who}: {format}", { who: x.author ? `@${x.author}` : x.id, format: x.breakdown?.format ?? "" }), "done", x.id);
  } catch (e) {
    x.status = "error";
    x.error = (e as Error).message;
    await saveInspo(x);
    await log(t("The reference failed: {error}", { error: x.error ?? "" }), "warn", x.id);
  }
};

export const addInspo = async (o: { url?: string; note?: string; fileName?: string }) => {
  const url = o.url?.trim().match(/https?:\/\/\S+/)?.[0];
  const platform = url ? platformOf(url) : "file";
  const existing = url ? (await listInspo()).find((x) => x.url === url) : undefined;
  if (existing) return existing;
  const id = newInspoId(url ? `${platform}-${url.split("/").filter(Boolean).pop()}` : o.fileName ?? "file");
  await fsp.mkdir(inspoDir(id), { recursive: true });
  const x: Inspo = { id, url, platform, added: now(), status: "new", note: o.note?.trim() || undefined };
  await saveInspo(x);
  return x;
};

export const analyze = (id: string) => {
  if (!queue.includes(id)) queue.push(id);
  void pump();
};

export const analyzed = async (id: string) => {
  while (queue.includes(id) || busy) {
    await new Promise((r) => setTimeout(r, 500));
    if (!queue.includes(id) && ["done", "error"].includes((await loadInspo(id)).status)) return;
  }
};
