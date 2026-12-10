/**
 * The engine's memory: everything it knows about past work, what performed, what you liked, and what you saved.
 * The idea generator and "learn" both read from here, so every vote, stat and saved TikTok changes the next batch.
 */
import fs from "node:fs";
import path from "node:path";
import { LEARNINGS_FILE, PROJECTS, listInspo, listPlans, loadIdeas, readJson, readText } from "./store.ts";
import type { Plan, Stats } from "./types.ts";
import { loadIg, postFor, watchPct } from "../shared/instagram.ts";

type PastWork = { ref: string; title: string; summary: string; status: string; funnel: string; stats?: Stats; rating?: number; source: "content-lab" | "video-lab" | "instagram" };

/** Projects from the Video Lab (what we actually produced). */
const videoLabProjects = async (): Promise<PastWork[]> => {
  const dir = PROJECTS;
  if (!fs.existsSync(dir)) return [];
  const out: PastWork[] = [];
  const ig = loadIg(); // Instagram numbers, synced by the editor (shared/instagram.ts)
  for (const id of fs.readdirSync(dir)) {
    if (id.startsWith(".")) continue;
    const p = await readJson<Record<string, any> | null>(path.join(dir, id, "project.json"), null);
    if (!p) continue;
    const brief = (await readText(path.join(dir, id, "brief.md"))).replace(/^# .*\n/, "").trim();
    const hook = p.overlays?.hook?.winner ?? p.overlays?.hook?.text ?? "";
    const script = (p.strategy?.script ?? []).map((b: { text: string }) => b.text).filter(Boolean).join(" / ");
    out.push({
      ref: `video-lab:${id}`,
      title: p.title,
      status: p.status,
      funnel: p.strategy?.funnel ?? "",
      summary: [hook && `Hook: ${hook}`, brief && `Brief: ${brief.slice(0, 300)}`, script && `Script: ${script.slice(0, 300)}`, p.publish?.notes && `Notes: ${p.publish.notes}`].filter(Boolean).join(" | "),
      source: "video-lab",
      stats: igStats(postFor(ig, id)),
    });
  }
  return out;
};

/** A linked Instagram post's numbers in the engine's Stats shape. */
const igStats = (post: ReturnType<typeof postFor>): Stats | undefined =>
  post?.numbers.views
    ? {
        platform: "instagram",
        postedAt: post.timestamp,
        url: post.permalink,
        views: post.numbers.views,
        likes: post.numbers.likes,
        comments: post.numbers.comments,
        shares: post.numbers.shares,
        saves: post.numbers.saves,
        follows: post.numbers.follows,
        avgWatchPct: watchPct(post),
      }
    : undefined;

/** Reels on the account that aren't linked to a Labs video (posted some other way): still evidence of what works. */
const otherReels = (): PastWork[] =>
  loadIg()
    .posts.filter((p) => !p.video && p.productType === "REELS" && p.numbers.views)
    .slice(0, 30)
    .map((p) => ({
      ref: `instagram:${p.id}`,
      title: (p.caption.split("\n")[0] || p.permalink).slice(0, 70),
      status: "posted",
      funnel: "",
      summary: `Instagram Reel (not made in Labs). Caption: ${p.caption.replace(/\s+/g, " ").slice(0, 280)}`,
      stats: igStats(p),
      source: "instagram",
    }));

const planWork = (p: Plan): PastWork => ({
  ref: p.id,
  title: p.title,
  status: p.status,
  funnel: p.funnel,
  summary: `Hook: ${p.hook} | ${p.logline}`,
  stats: p.stats,
  rating: p.rating,
  source: "content-lab",
});

/** One number per posted video so we can rank them: reach × engagement, with watch time as a multiplier. */
export const performance = (s?: Stats) => {
  if (!s?.views) return null;
  const v = s.views;
  const eng = ((s.likes ?? 0) + 2 * (s.comments ?? 0) + 3 * (s.shares ?? 0) + 3 * (s.saves ?? 0) + 5 * (s.follows ?? 0)) / v;
  const watch = s.avgWatchPct ? s.avgWatchPct / 50 : 1;
  return Math.round(Math.log10(v + 1) * 20 * (1 + eng * 10) * watch);
};

const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3));
const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((w) => b.has(w)).length;

/** Everything the idea engine should know, as compact text sections. */
export const gatherMemory = async (topic = "") => {
  const [plans, lab, inspo, ideas, learnings] = await Promise.all([listPlans(), videoLabProjects(), listInspo(), loadIdeas(), readText(LEARNINGS_FILE)]);
  const work = [...plans.map(planWork), ...lab, ...otherReels()];
  const ranked = work.map((w) => ({ ...w, score: performance(w.stats) })).filter((w) => w.score != null).sort((a, b) => b.score! - a.score!);
  const statLine = (w: PastWork & { score: number | null }) =>
    `- ${w.title} [${w.funnel}] score ${w.score} · ${w.stats?.views} views, ${w.stats?.shares ?? 0} shares, ${w.stats?.saves ?? 0} saves, ${w.stats?.avgWatchPct ?? "?"}% watched${w.stats?.note ? ` · "${w.stats.note}"` : ""} · ${w.summary.slice(0, 160)}`;

  const liked = ideas.filter((i) => i.vote === 1 || i.planId).slice(-15);
  const disliked = ideas.filter((i) => i.vote === -1).slice(-15);

  const t = words(topic);
  const inspoDone = inspo.filter((x) => x.breakdown);
  const inspoRanked = inspoDone
    .map((x) => ({ x, s: (x.liked ? 3 : 0) + overlap(t, words(`${x.caption} ${x.note} ${x.breakdown?.tags.join(" ")} ${x.breakdown?.format}`)) * 2 }))
    .sort((a, b) => b.s - a.s || b.x.added.localeCompare(a.x.added))
    .slice(0, 10)
    .map(({ x }) => x);

  const sections = {
    learnings: learnings.trim() || "(nothing learned yet)",
    performance: ranked.length
      ? `Best:\n${ranked.slice(0, 5).map(statLine).join("\n")}${ranked.length > 5 ? `\nWorst:\n${ranked.slice(-3).map(statLine).join("\n")}` : ""}`
      : "(no posted videos with numbers yet: treat everything as a hypothesis)",
    pastWork: work
      .slice(0, 25)
      .map((w) => `- [${w.ref}] ${w.title} (${w.status}${w.funnel ? `, ${w.funnel}` : ""}${w.rating ? `, rated ${w.rating}/5` : ""}): ${w.summary.slice(0, 200)}`)
      .join("\n") || "(none yet)",
    liked: liked.map((i) => `- ${i.title}: ${i.hook}${i.planId ? " (we planned this one)" : ""}`).join("\n") || "(none yet)",
    disliked: disliked.map((i) => `- ${i.title}: ${i.hook}`).join("\n") || "(none yet)",
    inspiration:
      inspoRanked
        .map((x) => `- [${x.id}] ${x.platform}${x.author ? ` @${x.author}` : ""}${x.liked ? " ★" : ""}: format "${x.breakdown!.format}", hook "${x.breakdown!.hook}", why "${x.breakdown!.whyItWorks}", steal "${x.breakdown!.stealThis}"${x.note ? `, my note: "${x.note}"` : ""}`)
        .join("\n") || "(nothing saved yet)",
    used: [...work.map((w) => w.title), ...ideas.slice(-60).map((i) => i.title)].join(" · "),
  };
  return { sections, counts: { plans: plans.length, videoLab: lab.length, inspo: inspoDone.length, ideas: ideas.length, votes: liked.length + disliked.length, posted: ranked.length } };
};
