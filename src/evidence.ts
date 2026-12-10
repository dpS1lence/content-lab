/**
 * Evidence: everything this creator has actually made and posted, with numbers judged against their OWN account.
 * Nothing here is brand-specific: it works from whatever exists in the workspace.
 *
 *   posts     the connected Instagram account's posts (memory/instagram.json, synced by the editor)
 *   videos    the Labs videos (projects/<id>/): title, brief, the words actually said in the edit, length, format
 *   merged    a Labs video and its post are one item: what was made + how it did
 *
 * "How it did" is relative: views ÷ this account's usual views (the median of its recent posts), so a 500-follower
 * account and a 50k one both get a fair read. Counting happens here, in code; models only interpret it.
 */
import fs from "node:fs";
import path from "node:path";
import { PROJECTS, readJson, readText } from "./store.ts";
import { loadIg, watchPct, type IgPost } from "../shared/instagram.ts";

export type Verdict = "winner" | "solid" | "flop" | "early";
export type Item = {
  /** "post:<instagram id>" or "video:<project id>" (a video that is also a post keeps the video id). */
  ref: string;
  title: string;
  date: string;
  /** What was said in the first ~3 s of the finished edit (Labs videos), else the caption's first line. */
  hook: string;
  /** The words of the finished edit, else the video's brief (Labs), else the caption. */
  text: string;
  /** Where `hook` and `text` came from, so prompts don't call a brief or a caption "said". */
  textFrom: "said" | "brief" | "caption";
  durationS?: number;
  format?: "vertical" | "horizontal";
  made: "labs" | "elsewhere";
  posted: boolean;
  url?: string;
  views?: number;
  watchPct?: number;
  shares?: number;
  saves?: number;
  comments?: number;
  follows?: number;
  /** views ÷ the account's usual views. */
  x?: number;
  verdict?: Verdict;
};

export type Baseline = { views: number; watchPct?: number; posts: number; since: string } | null;

const DAY = 86_400_000;
/** A post this young hasn't had its run yet: no verdict. */
const EARLY_MS = 3 * DAY;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0;
};
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

type Word = { text: string; startMs: number; endMs: number };

/** The words of the finished edit in order, with their time on the output timeline. */
const editWords = (dir: string, p: Record<string, any>): { at: number; text: string }[] => {
  const clips: { footageId: string; inMs: number; outMs: number }[] = Array.isArray(p.clips) ? p.clips : [];
  const cache = new Map<string, Word[]>();
  const words = (id: string) => {
    if (!cache.has(id)) {
      try {
        cache.set(id, JSON.parse(fs.readFileSync(path.join(dir, "transcripts", `${id}.json`), "utf8")));
      } catch {
        cache.set(id, []);
      }
    }
    return cache.get(id)!;
  };
  const out: { at: number; text: string }[] = [];
  let at = 0;
  for (const c of clips) {
    for (const w of words(c.footageId)) if (w.startMs >= c.inMs && w.endMs <= c.outMs) out.push({ at: at + (w.startMs - c.inMs), text: w.text.trim() });
    at += Math.max(0, c.outMs - c.inMs);
  }
  return out;
};

const clipsMs = (p: Record<string, any>) => (Array.isArray(p.clips) ? p.clips.reduce((n: number, c: { inMs: number; outMs: number }) => n + Math.max(0, c.outMs - c.inMs), 0) : 0);

const fromPost = (post: IgPost) => ({
  posted: true,
  url: post.permalink,
  date: post.timestamp,
  views: post.numbers.views,
  watchPct: watchPct(post),
  shares: post.numbers.shares,
  saves: post.numbers.saves,
  comments: post.numbers.comments,
  follows: post.numbers.follows,
});

/** The account's usual views: the median of its videos from the last 6 months (at least 3, none too young). */
export const baselineOf = (items: Item[]): Baseline => {
  const now = Date.now();
  const grown = items.filter((i) => i.posted && i.views != null && now - Date.parse(i.date) > EARLY_MS);
  const recent = grown.filter((i) => now - Date.parse(i.date) < 183 * DAY);
  const pool = recent.length >= 3 ? recent : grown;
  if (pool.length < 3) return null;
  const watch = pool.map((i) => i.watchPct).filter((x): x is number => x != null);
  return {
    views: Math.round(median(pool.map((i) => i.views!))),
    watchPct: watch.length >= 3 ? Math.round(median(watch)) : undefined,
    posts: pool.length,
    since: pool.map((i) => i.date).sort()[0],
  };
};

const judge = (i: Item, b: Baseline): Item => {
  if (!i.posted || i.views == null || !b) return i;
  if (Date.now() - Date.parse(i.date) < EARLY_MS) return { ...i, verdict: "early" };
  const x = Math.round((i.views / Math.max(1, b.views)) * 10) / 10;
  return { ...i, x, verdict: x >= 1.5 ? "winner" : x < 0.67 ? "flop" : "solid" };
};

/** Every video this creator made or posted, newest first, each judged against the account's usual numbers. */
export const gatherEvidence = async () => {
  const ig = loadIg();
  const items: Item[] = [];
  const linked = new Set<string>();

  if (fs.existsSync(PROJECTS)) {
    for (const id of fs.readdirSync(PROJECTS)) {
      if (id.startsWith(".")) continue;
      const dir = path.join(PROJECTS, id);
      const p = await readJson<Record<string, any> | null>(path.join(dir, "project.json"), null);
      if (!p) continue;
      const post = ig.posts.find((x) => x.video?.id === id);
      if (post) linked.add(post.id);
      const words = editWords(dir, p);
      const hook = oneLine(words.filter((w) => w.at < 3500).map((w) => w.text).join(" "));
      const brief = (await readText(path.join(dir, "brief.md"))).replace(/^# .*\n/, "").replace(/\n(Funnel|Language|Format):.*$/gm, "").trim();
      const said = oneLine(words.map((w) => w.text).join(" "));
      const ms = clipsMs(p);
      items.push({
        ref: `video:${id}`,
        title: p.title,
        date: p.publish?.publishedAt ?? p.created ?? p.updated,
        hook: hook || clip(oneLine(post?.caption ?? ""), 120),
        text: clip(said || oneLine(brief), 700),
        textFrom: said ? "said" : "brief",
        durationS: ms ? Math.round(ms / 1000) : undefined,
        format: p.format === "horizontal" ? "horizontal" : "vertical",
        made: "labs",
        posted: !!post || p.status === "published",
        url: Object.values(p.publish?.links ?? {})[0] as string | undefined,
        ...(post ? fromPost(post) : {}),
      });
    }
  }
  for (const post of ig.posts) {
    if (linked.has(post.id) || post.mediaType !== "VIDEO") continue;
    const caption = oneLine(post.caption);
    items.push({
      ref: `post:${post.id}`,
      title: clip(caption.split(/(?<=[.!?])\s/)[0] || post.permalink, 80),
      hook: clip(caption, 120),
      text: clip(caption, 700),
      textFrom: "caption",
      made: "elsewhere",
      ...fromPost(post),
    });
  }
  const baseline = baselineOf(items);
  const judged = items.map((i) => judge(i, baseline)).sort((a, b) => b.date.localeCompare(a.date));
  const ranked = judged.filter((i) => i.x != null).sort((a, b) => b.x! - a.x!);
  return {
    items: judged,
    baseline,
    winners: ranked.filter((i) => i.verdict === "winner"),
    flops: ranked.filter((i) => i.verdict === "flop").reverse(),
    ranked,
    account: ig.account ? { username: ig.account.username, followers: ig.account.followers } : null,
  };
};
export type Evidence = Awaited<ReturnType<typeof gatherEvidence>>;

/** One line per item for a prompt: "[ref] 2.3× · 12.4k views · 48% watched · 34 s · hook “…” · said: …". */
export const itemLine = (i: Item, textChars = 220) =>
  `- [${i.ref}] ${i.title}${i.x != null ? ` · ${i.x}× usual` : i.verdict === "early" ? " · just posted" : i.posted ? "" : " · not posted"}${i.views != null ? ` · ${i.views} views` : ""}${i.watchPct != null ? ` · ${i.watchPct}% watched` : ""}${i.shares || i.saves ? ` · ${(i.shares ?? 0) + (i.saves ?? 0)} shares+saves` : ""}${i.durationS ? ` · ${i.durationS} s` : ""}${i.made === "elsewhere" ? " · not made in Labs" : ""}${i.hook ? `\n  ${i.textFrom === "said" ? "opens with" : "caption"}: “${clip(i.hook, 140)}”` : ""}${i.text && i.text !== i.hook ? `\n  ${i.textFrom === "said" ? "said" : i.textFrom === "brief" ? "brief (no speech found)" : "caption"}: ${clip(i.text, textChars)}` : ""}`;

/** A fingerprint of what the profile was built from: when it changes, there's something new to learn. */
export const fingerprint = (e: Evidence) => {
  const s = e.items.map((i) => `${i.ref}=${i.verdict ?? (i.posted ? "p" : "-")}`).join(",");
  let h = 5381;
  for (let k = 0; k < s.length; k++) h = ((h * 33) ^ s.charCodeAt(k)) >>> 0;
  return `${e.items.length}-${h.toString(36)}`;
};
