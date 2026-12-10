/**
 * The editor's side of Instagram results (shared/instagram.ts does the API): which videos a post can belong to,
 * syncing + auto-linking, and marking a linked video as published.
 */
import fs from "node:fs";
import path from "node:path";
import { autoLink, igConnected, linkIg, loadIg, saveIg, shortcode, syncIg, type IgCandidate, type IgData } from "../../../shared/instagram.ts";
import { t } from "../../../shared/i18n.ts";
import { FORMATS, type Project } from "../../src/lab/schema";
import { totalDurationMs } from "../../src/lab/timeline";
import { log } from "./review";
import { exportsDir, listProjects, loadProject, saveProject } from "./store";

const FINAL = new RegExp(`-(${FORMATS.join("|")})\\.mp4$`);

/** Every video with footage, with the times its final renders were made. */
export const candidates = async (): Promise<IgCandidate[]> =>
  (await listProjects())
    .filter((p) => p.footage.length)
    .map((p) => {
      const dir = exportsDir(p.id);
      const exportedAt = fs.existsSync(dir)
        ? fs.readdirSync(dir).filter((f) => FINAL.test(f)).map((f) => fs.statSync(path.join(dir, f)).mtime.toISOString())
        : [];
      return {
        id: p.id,
        title: p.title,
        durationMs: Math.round(totalDurationMs(p)),
        exportedAt,
        publishedAt: p.publish.publishedAt,
        link: p.publish.links.instagram,
      };
    });

/** A linked video is published: status, date and the post's link go into its project.json (once). */
const markPublished = async (d: IgData) => {
  for (const post of d.posts) {
    if (!post.video) continue;
    const p = await loadProject(post.video.id).catch(() => null);
    if (!p) continue;
    if (p.status === "published" && p.publish.links.instagram === post.permalink) continue;
    await saveProject({
      ...p,
      status: "published",
      publish: {
        ...p.publish,
        publishedAt: p.publish.publishedAt ?? post.timestamp,
        platforms: [...new Set([...p.publish.platforms, "instagram" as const])],
        links: { ...p.publish.links, instagram: post.permalink },
      },
    });
  }
};

let running: Promise<IgData> | null = null;
/** Pull the latest numbers, link new posts to their videos, mark those videos published. One at a time. */
export const syncAndLink = () =>
  (running ??= (async () => {
    try {
      const d = await syncIg();
      const linked = autoLink(d, await candidates());
      saveIg(d);
      await markPublished(d);
      for (const p of linked)
          await log(p.video!.id, t("Linked to the Instagram post {url}", { url: p.permalink }), "done").catch(() => {});
      return d;
    } finally {
      running = null;
    }
  })());

/** You pick the video for a post (or none). */
export const setLink = async (postId: string, videoId: string | null | undefined) => {
  let video: { id: string; title: string; durationMs: number } | null | undefined = videoId === undefined ? undefined : null;
  if (videoId) {
    const v = (await candidates()).find((c) => c.id === videoId);
    if (!v) throw new Error("Unknown video");
    video = { id: v.id, title: v.title, durationMs: v.durationMs };
  }
  const d = linkIg(postId, video);
  await markPublished(d);
  return d;
};

/** Sync now and then every 6 hours while the editor runs (only when a token is set). */
export const startIgSchedule = () => {
  const tick = () => {
    if (!igConnected()) return;
    const last = loadIg().syncedAt;
    if (last && Date.now() - Date.parse(last) < 5.5 * 3_600_000) return;
    syncAndLink().catch((e) => console.warn(`Instagram sync: ${(e as Error).message}`));
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 30 * 60_000);
};

const PLATFORMS = [
  ["instagram", /(^|\.)instagram\.com$/],
  ["tiktok", /(^|\.)tiktok\.com$/],
  ["youtube", /(^|\.)(youtube\.com|youtu\.be)$/],
  ["facebook", /(^|\.)(facebook\.com|fb\.watch)$/],
] as const;

/**
 * You paste the link to the post: the video is published (done). An Instagram link also connects the video to that
 * post's numbers when Instagram is connected (now, or at the next sync if the post isn't synced yet).
 */
export const addPostLink = async (id: string, raw: string) => {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error(t("That isn't a link."));
  }
  const platform: Project["publish"]["platforms"][number] = PLATFORMS.find(([, re]) => re.test(url.hostname))?.[0] ?? "site";
  const p = await loadProject(id);
  const clean = platform === "instagram" ? `${url.origin}${url.pathname}` : url.toString();
  await saveProject({
    ...p,
    status: "published",
    publish: {
      ...p.publish,
      publishedAt: p.publish.publishedAt ?? new Date().toISOString(),
      platforms: [...new Set([...p.publish.platforms, platform])],
      links: { ...p.publish.links, [platform]: clean },
    },
  });
  await log(id, t("Marked as posted: {url}", { url: clean }), "done");
  if (platform === "instagram") {
    const code = shortcode(clean);
    const post = loadIg().posts.find((x) => code && shortcode(x.permalink) === code);
    if (post) await setLink(post.id, id);
    else if (igConnected()) void syncAndLink().catch(() => {});
  }
};

/** Take a link away; with no links left the video is no longer marked as posted. */
export const removePostLink = async (id: string, platform: string) => {
  const p = await loadProject(id);
  const links = { ...p.publish.links };
  delete links[platform];
  const left = Object.keys(links).length;
  await saveProject({
    ...p,
    status: left ? p.status : p.status === "published" ? "ready" : p.status,
    publish: { ...p.publish, links, platforms: p.publish.platforms.filter((x) => x !== platform), publishedAt: left ? p.publish.publishedAt : undefined },
  });
  if (platform === "instagram") {
    const d = loadIg();
    const post = d.posts.find((x) => x.video?.id === id);
    if (post) linkIg(post.id, null); // you said it's not this one: don't match it again
  }
};
