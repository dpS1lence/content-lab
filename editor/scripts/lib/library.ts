/**
 * Node-side asset library: index I/O, provider search (Pixabay, Freesound, Fluent emoji,
 * Noto animated emoji), download + normalize, and local import (e.g. Pexels downloads).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { Asset, LIBRARY_DIR, LICENSES, type License } from "../../src/lab/library";
import { FOOTAGE_ROOT, exec, probe, slugify } from "./store";

export const LIB_ROOT = path.join(FOOTAGE_ROOT, LIBRARY_DIR);
const INDEX = path.join(LIB_ROOT, "library.json");

/* ── env ─────────────────────────────────────────────────────────────── */
/** Keys come from the repo's .env and the workspace's .env (loaded by shared/workspace.ts). */
export const env = async (key: string) => {
  const v = process.env[key];
  if (!v) throw new Error(`${key} is not set (add it to your workspace's .env)`);
  return v;
};

/* ── index ───────────────────────────────────────────────────────────── */
export const loadLibrary = async (): Promise<Asset[]> => {
  let raw: unknown[];
  try {
    raw = JSON.parse(await fs.readFile(INDEX, "utf8")) as unknown[];
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; // no library yet
    throw e; // a broken index must never read as "empty" (the next save would wipe it)
  }
  // One bad entry is skipped with a warning instead of hiding the whole library.
  return raw.flatMap((a) => {
    const r = Asset.safeParse(a);
    if (r.success) return [r.data];
    console.warn(`library: skipping invalid asset ${(a as { id?: string })?.id ?? "?"}: ${r.error.issues[0]?.path.join(".")} ${r.error.issues[0]?.message}`);
    return [];
  });
};

const saveLibrary = async (assets: Asset[]) => {
  await fs.mkdir(LIB_ROOT, { recursive: true });
  await fs.writeFile(INDEX + ".tmp", JSON.stringify(assets, null, 1) + "\n");
  await fs.rename(INDEX + ".tmp", INDEX);
};

export const upsertAsset = async (a: Asset) => {
  const all = await loadLibrary();
  const next = [...all.filter((x) => x.id !== a.id), Asset.parse(a)].sort((x, y) => x.id.localeCompare(y.id));
  await saveLibrary(next);
  return a;
};

export const removeAsset = async (id: string) => {
  const all = await loadLibrary();
  const a = all.find((x) => x.id === id);
  if (a) await fs.rm(path.join(FOOTAGE_ROOT, a.file), { force: true });
  await saveLibrary(all.filter((x) => x.id !== id));
};

/** Assets a project references (by id), for passing into the renderer. */
export const assetsFor = async (ids: string[]) => {
  const all = await loadLibrary();
  return Object.fromEntries(all.filter((a) => ids.includes(a.id)).map((a) => [a.id, a]));
};

/* ── helpers ─────────────────────────────────────────────────────────── */
const dl = async (url: string, dest: string) => {
  const r = await fetch(url, { headers: { "user-agent": "LabsVideoLab/1.0" } });
  if (!r.ok) throw new Error(`Download failed ${r.status}: ${url}`);
  await fs.mkdir(path.dirname(dest), { recursive: true });
  await fs.writeFile(dest, Buffer.from(await r.arrayBuffer()));
};
const rel = (abs: string) => path.relative(FOOTAGE_ROOT, abs);
const thumbOf = async (abs: string, at = 0.5) => {
  const out = abs.replace(/\.[^.]+$/, ".thumb.jpg");
  await exec("ffmpeg", ["-v", "error", "-y", "-ss", String(at), "-i", abs, "-frames:v", "1", "-vf", "scale=360:-2", "-q:v", "4", out]);
  return rel(out);
};

/** Remove baked-in letterbox/pillarbox bars (common in stock footage). Returns true if cropped. */
const autocrop = async (abs: string) => {
  const info = await probe(abs);
  if (!info.width || !info.height) return false;
  const { stderr } = await exec("ffmpeg", ["-hide_banner", "-ss", String(Math.min(1, info.durationMs / 3000)), "-t", "3", "-i", abs, "-vf", "cropdetect=24:2:0", "-f", "null", "-"]);
  const counts = new Map<string, number>();
  for (const m of stderr.matchAll(/crop=(\d+:\d+:\d+:\d+)/g)) counts.set(m[1], (counts.get(m[1]) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!best) return false;
  const [w, h, x, y] = best.split(":").map(Number);
  if (w >= info.width * 0.97 && h >= info.height * 0.97) return false;
  // Real letterbox/pillarbox bars are symmetric; dark footage produces lopsided false positives.
  const symmetric = Math.abs(y - (info.height - h - y)) <= 6 && Math.abs(x - (info.width - w - x)) <= 6;
  if (!symmetric) return false;
  const tmp = abs.replace(/\.mp4$/, ".crop.mp4");
  await exec("ffmpeg", ["-v", "error", "-y", "-i", abs, "-vf", `crop=${best}`, "-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-an", tmp]);
  await fs.rename(tmp, abs);
  return true;
};

/** Trim leading silence and loudness-normalize audio; returns measured LUFS. */
const normalizeAudio = async (src: string, dest: string, kind: "sfx" | "music") => {
  const target = kind === "sfx" ? -18 : -16;
  const filters = [
    "silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.02",
    `loudnorm=I=${target}:TP=-1.5:LRA=11`,
  ];
  if (kind === "music") filters.shift(); // keep musical intros intact
  // -vn: mp3s often carry cover art as a picture stream, which an audio file can't hold.
  await exec("ffmpeg", ["-v", "error", "-y", "-i", src, "-vn", "-af", filters.join(","), "-ar", "48000", ...(kind === "sfx" ? ["-c:a", "pcm_s16le"] : ["-c:a", "aac", "-b:a", "192k"]), dest]);
  return target;
};

/* ── Pixabay (video + images) ────────────────────────────────────────── */
export type Candidate = {
  provider: "pixabay" | "freesound" | "fluent" | "noto";
  kind: Asset["type"];
  id: string;
  title: string;
  tags: string[];
  preview: string; // image or audio URL for the dashboard
  durationMs?: number;
  width?: number;
  height?: number;
  author?: string;
  pageUrl?: string;
  license: License;
  meta?: Record<string, unknown>;
};

type PixabayVideo = { id: number; tags: string; duration: number; pageURL: string; user: string; videos: Record<string, { url: string; width: number; height: number; thumbnail: string }> };
type PixabayImage = { id: number; tags: string; pageURL: string; user: string; webformatURL: string; largeImageURL: string; imageWidth: number; imageHeight: number };

export const pixabayById = async (id: string, kind: "video" | "image") => (await searchPixabay("", kind, { id }))[0];

export const searchPixabay = async (q: string, kind: "video" | "image", opts: { vertical?: boolean; page?: number; id?: string } = {}): Promise<Candidate[]> => {
  const key = await env("PIXABAY_API_KEY");
  const base = kind === "video" ? "https://pixabay.com/api/videos/" : "https://pixabay.com/api/";
  const params = new URLSearchParams({ key, per_page: "30", page: String(opts.page ?? 1), safesearch: "true" });
  if (opts.id) params.set("id", opts.id);
  else params.set("q", q);
  if (kind === "image" && opts.vertical) params.set("orientation", "vertical");
  const r = await fetch(`${base}?${params}`);
  if (!r.ok) throw new Error(`Pixabay ${r.status}`);
  const d = (await r.json()) as { hits: (PixabayVideo | PixabayImage)[] };
  return d.hits
    .map((h): Candidate => {
      if (kind === "video") {
        const v = h as PixabayVideo;
        const best = v.videos.large?.url ? v.videos.large : v.videos.medium;
        return {
          provider: "pixabay",
          kind: "video",
          id: String(v.id),
          title: v.tags.split(",")[0].trim(),
          tags: v.tags.split(",").map((t) => t.trim()),
          preview: best.thumbnail || v.videos.medium?.thumbnail || "",
          durationMs: v.duration * 1000,
          width: best.width,
          height: best.height,
          author: v.user,
          pageUrl: v.pageURL,
          license: LICENSES.pixabay,
          meta: { url: best.url, previewVideo: v.videos.tiny?.url ?? v.videos.small?.url },
        };
      }
      const im = h as PixabayImage;
      return {
        provider: "pixabay",
        kind: "image",
        id: String(im.id),
        title: im.tags.split(",")[0].trim(),
        tags: im.tags.split(",").map((t) => t.trim()),
        preview: im.webformatURL,
        width: im.imageWidth,
        height: im.imageHeight,
        author: im.user,
        pageUrl: im.pageURL,
        license: LICENSES.pixabay,
        meta: { url: im.largeImageURL },
      };
    })
    .filter((c) => !opts.vertical || kind === "image" || (c.height ?? 0) >= (c.width ?? 0) * 0.5);
};

/* ── Freesound (sfx + music) ─────────────────────────────────────────── */
type FsResult = { id: number; name: string; tags: string[]; duration: number; license: string; username: string; url: string; avg_rating: number; num_downloads: number; previews: Record<string, string> };

const fsLicense = (url: string): License =>
  /zero|publicdomain/.test(url) ? LICENSES.cc0 : /-nc/.test(url) ? LICENSES.ccbync : /by/.test(url) ? LICENSES.ccby : { name: url, commercial: false, attribution: true, url };

export const searchFreesound = async (
  q: string,
  kind: "sfx" | "music",
  opts: { cc0Only?: boolean; maxSeconds?: number; minSeconds?: number; sort?: "score" | "rating_desc" | "downloads_desc"; page?: number } = {},
): Promise<Candidate[]> => {
  const token = await env("FREESOUND_API_KEY");
  const filters = [];
  if (opts.cc0Only !== false) filters.push('license:"Creative Commons 0"');
  const min = opts.minSeconds ?? (kind === "music" ? 15 : 0);
  const max = opts.maxSeconds ?? (kind === "music" ? 300 : 6);
  filters.push(`duration:[${min} TO ${max}]`);
  const params = new URLSearchParams({
    query: q,
    filter: filters.join(" "),
    fields: "id,name,tags,duration,license,username,url,avg_rating,num_downloads,previews",
    page_size: "30",
    page: String(opts.page ?? 1),
    sort: opts.sort ?? "score",
    token,
  });
  const r = await fetch(`https://freesound.org/apiv2/search/text/?${params}`);
  if (!r.ok) throw new Error(`Freesound ${r.status}: ${await r.text()}`);
  const d = (await r.json()) as { results: FsResult[] };
  return d.results.map((s) => fsCandidate(s, kind));
};

export const freesoundById = async (id: string, kind: "sfx" | "music") => {
  const token = await env("FREESOUND_API_KEY");
  const r = await fetch(`https://freesound.org/apiv2/sounds/${id}/?fields=id,name,tags,duration,license,username,url,avg_rating,num_downloads,previews&token=${token}`);
  if (!r.ok) throw new Error(`Freesound ${r.status}`);
  return fsCandidate((await r.json()) as FsResult, kind);
};

const fsCandidate = (s: FsResult, kind: "sfx" | "music"): Candidate => ({
    provider: "freesound",
    kind,
    id: String(s.id),
    title: s.name.replace(/\.(wav|mp3|aiff?|flac|ogg)$/i, ""),
    tags: s.tags.slice(0, 12),
    preview: s.previews["preview-hq-mp3"],
    durationMs: Math.round(s.duration * 1000),
    author: s.username,
    pageUrl: s.url,
    license: fsLicense(s.license),
    meta: { rating: s.avg_rating, downloads: s.num_downloads },
});

/* ── Emoji (Fluent 3D stills, Noto animated Lottie) ──────────────────── */
const toCodepoints = (emoji: string) => [...emoji].map((c) => c.codePointAt(0)!.toString(16)).filter((c) => c !== "fe0f").join("_");

/** Fluent folder names are the emoji's English name, e.g. "Trophy", "Party popper". */
export const fluentCandidate = (name: string): Candidate => {
  const folder = name.trim().replace(/^\w/, (c) => c.toUpperCase());
  const file = folder.toLowerCase().replace(/ /g, "_");
  const url = `https://raw.githubusercontent.com/microsoft/fluentui-emoji/main/assets/${encodeURIComponent(folder)}/3D/${file}_3d.png`;
  return { provider: "fluent", kind: "sticker", id: slugify(folder), title: `${folder} (3D)`, tags: [folder.toLowerCase(), "emoji", "3d"], preview: url, license: LICENSES.mit, author: "Microsoft", pageUrl: "https://github.com/microsoft/fluentui-emoji", meta: { url } };
};

export const notoCandidate = (emoji: string, name?: string): Candidate => {
  const cp = toCodepoints(emoji);
  return {
    provider: "noto",
    kind: "lottie",
    id: cp,
    title: name ?? `${emoji} animated`,
    tags: [emoji, "emoji", "animated"],
    preview: `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.webp`,
    license: LICENSES.notoAnim,
    author: "Google",
    pageUrl: "https://googlefonts.github.io/noto-emoji-animation/",
    meta: { url: `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/lottie.json` },
  };
};

/* ── add a candidate to the library ──────────────────────────────────── */
export const addCandidate = async (c: Candidate, opts: { id?: string; tags?: string[] } = {}): Promise<Asset> => {
  const id = opts.id ?? `${c.kind}-${slugify(c.title).slice(0, 28)}-${c.provider}-${c.id}`;
  const url = String(c.meta?.url ?? c.preview);
  const dir = path.join(LIB_ROOT, c.kind);
  const now = new Date().toISOString();
  const base = { id, type: c.kind, title: c.title, tags: [...c.tags, ...(opts.tags ?? [])], source: c.provider, sourceUrl: c.pageUrl, author: c.author, license: c.license, added: now };

  if (c.kind === "sfx" || c.kind === "music") {
    const raw = path.join(dir, `${id}.src.mp3`);
    const out = path.join(dir, `${id}.${c.kind === "sfx" ? "wav" : "m4a"}`);
    await dl(url, raw);
    const lufs = await normalizeAudio(raw, out, c.kind);
    await fs.rm(raw, { force: true });
    const info = await probe(out);
    return upsertAsset({ ...base, file: rel(out), durationMs: info.durationMs, lufs });
  }
  if (c.kind === "video") {
    const out = path.join(dir, `${id}.mp4`);
    await dl(url, out);
    await autocrop(out);
    const info = await probe(out);
    return upsertAsset({ ...base, file: rel(out), durationMs: info.durationMs, width: info.width, height: info.height, thumb: await thumbOf(out, Math.min(1, info.durationMs / 2000)) });
  }
  if (c.kind === "lottie") {
    const out = path.join(dir, `${id}.json`);
    await dl(url, out);
    return upsertAsset({ ...base, file: rel(out), thumb: undefined });
  }
  const ext = path.extname(new URL(url).pathname) || ".png";
  const out = path.join(dir, `${id}${ext}`);
  await dl(url, out);
  return upsertAsset({ ...base, file: rel(out), width: c.width, height: c.height, thumb: rel(out) });
};

/** Import a local file (e.g. a Pexels download from the browser, or your own recording). */
export const importLocal = async (
  file: string,
  meta: { type: Asset["type"]; title?: string; tags?: string[]; source?: Asset["source"]; sourceUrl?: string; author?: string; license?: License; id?: string },
): Promise<Asset> => {
  const title = meta.title ?? path.basename(file, path.extname(file));
  const source = meta.source ?? "local";
  const id = meta.id ?? `${meta.type}-${slugify(title).slice(0, 36)}-${source}`;
  const dir = path.join(LIB_ROOT, meta.type);
  await fs.mkdir(dir, { recursive: true });
  const license = meta.license ?? (source === "pexels" ? LICENSES.pexels : source === "pixabay" ? LICENSES.pixabay : LICENSES.own);
  const base = { id, type: meta.type, title, tags: meta.tags ?? [], source, sourceUrl: meta.sourceUrl, author: meta.author, license, added: new Date().toISOString() };
  if (meta.type === "sfx" || meta.type === "music") {
    const out = path.join(dir, `${id}.${meta.type === "sfx" ? "wav" : "m4a"}`);
    const lufs = await normalizeAudio(file, out, meta.type);
    return upsertAsset({ ...base, file: rel(out), durationMs: (await probe(out)).durationMs, lufs });
  }
  const out = path.join(dir, `${id}${path.extname(file).toLowerCase()}`);
  await fs.copyFile(file, out);
  if (meta.type === "video") {
    if (out.endsWith(".mp4")) await autocrop(out);
    const info = await probe(out);
    return upsertAsset({ ...base, file: rel(out), durationMs: info.durationMs, width: info.width, height: info.height, thumb: await thumbOf(out, Math.min(1, info.durationMs / 2000)) });
  }
  return upsertAsset({ ...base, file: rel(out), thumb: meta.type === "lottie" ? undefined : rel(out) });
};
