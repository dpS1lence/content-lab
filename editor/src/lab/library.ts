/**
 * Asset library schema: B-roll, images, stickers, Lottie, sound effects, music.
 * Files live in _library/ under the footage root, the index in _library/library.json.
 * Every asset carries its license, so renders can be checked and credits generated.
 */
import { z } from "zod";

/** overlay = animated element with transparency (VP9 alpha WebM). */
export const ASSET_TYPES = ["video", "image", "sticker", "lottie", "sfx", "music", "overlay"] as const;
export const SOURCES = ["pixabay", "freesound", "pexels", "fluent", "noto", "lottiefiles", "local", "generated", "higgsfield"] as const;

export const License = z.object({
  name: z.string(),
  /** Allowed in commercial/brand content. */
  commercial: z.boolean(),
  /** Credit required (CC BY etc.). */
  attribution: z.boolean(),
  url: z.string().optional(),
});
export type License = z.infer<typeof License>;

export const Asset = z.object({
  id: z.string(),
  type: z.enum(ASSET_TYPES),
  /** Path relative to the footage root, e.g. "_library/sfx/whoosh-829641.wav". */
  file: z.string(),
  title: z.string(),
  tags: z.array(z.string()).default([]),
  durationMs: z.number().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  source: z.enum(SOURCES),
  sourceUrl: z.string().optional(),
  author: z.string().optional(),
  license: License,
  /** Integrated loudness after normalization (audio). */
  lufs: z.number().optional(),
  /** Thumbnail path relative to the footage root (video/image). */
  thumb: z.string().optional(),
  added: z.string(),
  /** Music analysis (scripts/beats.py): beat grid and drops, ms into the track. */
  music: z
    .object({ bpm: z.number(), beats: z.array(z.number()), downbeats: z.array(z.number()), drops: z.array(z.number()) })
    .optional(),
  /** What's in the clip, from Gemini (`lab index`): lets Claude place your own B-roll by meaning. */
  ai: z
    .object({
      summary: z.string(),
      tags: z.array(z.string()).default([]),
      quality: z.number().optional(),
      moments: z.array(z.object({ startMs: z.number(), endMs: z.number(), text: z.string(), quality: z.number().optional() })).default([]),
    })
    .optional(),
  /** Generation prompt (Higgsfield elements), so a look can be regenerated or varied. */
  prompt: z.string().optional(),
});
export type Asset = z.infer<typeof Asset>;

export const LIBRARY_DIR = "_library";

export const LICENSES = {
  pixabay: { name: "Pixabay Content License", commercial: true, attribution: false, url: "https://pixabay.com/service/license-summary/" },
  pexels: { name: "Pexels License", commercial: true, attribution: false, url: "https://www.pexels.com/license/" },
  cc0: { name: "CC0 1.0", commercial: true, attribution: false, url: "https://creativecommons.org/publicdomain/zero/1.0/" },
  ccby: { name: "CC BY 4.0", commercial: true, attribution: true, url: "https://creativecommons.org/licenses/by/4.0/" },
  ccbync: { name: "CC BY-NC", commercial: false, attribution: true, url: "https://creativecommons.org/licenses/by-nc/4.0/" },
  mit: { name: "MIT", commercial: true, attribution: false, url: "https://github.com/microsoft/fluentui-emoji/blob/main/LICENSE" },
  notoAnim: { name: "CC BY 4.0 (Google Noto animated emoji)", commercial: true, attribution: true, url: "https://googlefonts.github.io/noto-emoji-animation/" },
  own: { name: "Own content", commercial: true, attribution: false },
  /** A commercial song the user chose to use anyway: not cleared for business accounts (`lab check` warns, the platform may mute it). */
  commercialSong: { name: "Commercial song (not licensed for business use; the user's choice)", commercial: false, attribution: false },
  /** Commercial use follows your Higgsfield plan's terms. */
  higgsfield: { name: "Higgsfield generation (per your plan's terms)", commercial: true, attribution: false, url: "https://higgsfield.ai" },
} satisfies Record<string, License>;

/** Credit line for an asset that requires attribution. */
export const credit = (a: Asset) =>
  `${a.title}${a.author ? ` by ${a.author}` : ""} (${a.source}, ${a.license.name})`;
