/**
 * Instagram results: Labs reads the stats of every post on the connected Instagram account (Meta's official
 * Instagram API, "Instagram API with Instagram Login") and links each post to the video it came from.
 *
 *   token   INSTAGRAM_TOKEN in the workspace's .env (gitignored). Either kind Meta's App Dashboard hands out:
 *           - Instagram login (starts with IG…, graph.instagram.com): instagram_business_basic +
 *             instagram_business_manage_insights. Lasts 60 days; sync() renews it every ~3 weeks and writes it back.
 *           - Facebook / Unified login (starts with EAA…, graph.facebook.com): instagram_basic +
 *             instagram_manage_insights + pages_show_list + pages_read_engagement (+ business_management when the page
 *             belongs to a business portfolio); the Instagram account is found through its Facebook page or portfolio.
 *             These can't be renewed from here: use one that doesn't expire (a system user's) or paste a new one.
 *   data    <workspace>/memory/instagram.json: the account, every post with its latest numbers, a history of
 *           snapshots (for growth curves) and which video it belongs to. Plain JSON; edit freely.
 *
 * Read-only: Labs never posts, comments or changes anything on Instagram.
 * The editor server syncs on start, every 6 hours and on "Sync now"; the idea engine reads the numbers
 * (src/evidence.ts), so what actually performed shapes the profile and the next ideas.
 */
import fs from "node:fs";
import path from "node:path";
import { t } from "./i18n.ts";
import { MEMORY, WS } from "./workspace.ts";

const IG_API = "https://graph.instagram.com";
const FB_API = "https://graph.facebook.com";
/** Facebook-login tokens start with EAA; Instagram-login tokens with IG. Each works only on its own host. */
const hostFor = (token: string) => (token.startsWith("EAA") ? FB_API : IG_API);
const cleanToken = (token: string) => token.trim().replace(/^["']|["']$/g, "");
export const IG_FILE = path.join(MEMORY, "instagram.json");
const ENV_FILE = path.join(WS, ".env");

export type IgNumbers = {
  views?: number;
  reach?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  follows?: number;
  interactions?: number;
  /** Reels: average watch time per view, in ms. */
  avgWatchMs?: number;
  /** Reels: total time watched, in ms. */
  totalWatchMs?: number;
};
export type IgPost = {
  id: string;
  permalink: string;
  caption: string;
  timestamp: string;
  /** IMAGE | VIDEO | CAROUSEL_ALBUM */
  mediaType: string;
  /** REELS | FEED | STORY | AD */
  productType: string;
  thumb?: string;
  numbers: IgNumbers;
  /** Snapshots of the numbers over time (one per sync when something changed, at most 60). */
  history: ({ at: string } & IgNumbers)[];
  fetchedAt?: string;
  /** The editor video this post is (null: you said it's none of them). */
  video?: { id: string; title: string; durationMs: number; by: "auto" | "you" } | null;
};
export type IgData = {
  account?: { id: string; username: string; name?: string; picture?: string; followers?: number; posts?: number };
  followers: { at: string; n: number }[];
  posts: IgPost[];
  syncedAt?: string;
  tokenRefreshedAt?: string;
  error?: string;
};

const empty = (): IgData => ({ followers: [], posts: [] });
export const loadIg = (): IgData => {
  try {
    return { ...empty(), ...JSON.parse(fs.readFileSync(IG_FILE, "utf8")) };
  } catch {
    return empty();
  }
};
export const saveIg = (d: IgData) => {
  fs.mkdirSync(path.dirname(IG_FILE), { recursive: true });
  fs.writeFileSync(IG_FILE, `${JSON.stringify(d, null, 2)}\n`);
};

export const igToken = () => process.env.INSTAGRAM_TOKEN?.trim() || "";
export const igConnected = () => !!igToken();

/** Write INSTAGRAM_TOKEN into the workspace's .env (replacing an old one) and use it right away. */
export const setIgToken = (token: string) => {
  const clean = token.trim().replace(/^["']|["']$/g, "");
  const lines = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8").split("\n") : [];
  const at = lines.findIndex((l) => /^\s*INSTAGRAM_TOKEN\s*=/.test(l));
  const line = `INSTAGRAM_TOKEN=${clean}`;
  if (at >= 0) lines[at] = line;
  else lines.splice(lines.length && lines.at(-1) === "" ? lines.length - 1 : lines.length, 0, line);
  fs.writeFileSync(ENV_FILE, `${lines.join("\n").replace(/\n*$/, "")}\n`, { mode: 0o600 });
  process.env.INSTAGRAM_TOKEN = clean;
};

/** Remove the token (Disconnect). The synced numbers stay. */
export const clearIgToken = () => {
  if (fs.existsSync(ENV_FILE)) {
    const kept = fs.readFileSync(ENV_FILE, "utf8").split("\n").filter((l) => !/^\s*INSTAGRAM_TOKEN\s*=/.test(l));
    fs.writeFileSync(ENV_FILE, kept.join("\n"));
  }
  delete process.env.INSTAGRAM_TOKEN;
};

class IgError extends Error {
  constructor(
    message: string,
    readonly code?: number,
  ) {
    super(message);
  }
}

const get = async <T>(p: string, params: Record<string, string> = {}): Promise<T> => {
  const token = params.access_token ?? igToken();
  const u = new URL(p.startsWith("http") ? p : `${hostFor(token)}/${p}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  if (!u.searchParams.has("access_token")) u.searchParams.set("access_token", token);
  const r = await fetch(u, { signal: AbortSignal.timeout(20_000) });
  const body = (await r.json().catch(() => ({}))) as { error?: { message?: string; code?: number } } & T;
  if (!r.ok || body.error) {
    const code = body.error?.code;
    // 190: the token is invalid or expired.
    if (code === 190) throw new IgError(t("Instagram doesn't accept the token any more (expired or revoked). Connect again with a new one."), code);
    throw new IgError(body.error?.message ?? `Instagram ${r.status}`, code);
  }
  return body;
};

/**
 * The Instagram account a token reaches: "me" with an Instagram-login token; with a Facebook-login token, the Instagram
 * business account linked to one of the token's Facebook pages (or to the page itself, for a page token).
 */
const igUserId = async (token = igToken()): Promise<string> => {
  if (hostFor(token) === IG_API) return "me";
  type Ig = { id: string; username?: string };
  type Page = { name?: string; instagram_business_account?: Ig };
  const soft = async <T>(p: string, params: Record<string, string>, empty: T): Promise<T> => {
    try {
      return await get<T>(p, { ...params, access_token: token });
    } catch (e) {
      if ((e as IgError).code === 190) throw e;
      return empty;
    }
  };
  // 1. The pages the token can manage, each with its linked Instagram account.
  const pages = await soft<{ data: Page[] }>("me/accounts", { fields: "name,instagram_business_account{id,username}", limit: "100" }, { data: [] });
  const fromPage = pages.data.find((x) => x.instagram_business_account)?.instagram_business_account?.id;
  if (fromPage) return fromPage;
  // 2. Pages and Instagram accounts owned by a business portfolio (Meta hides these from 1 without business_management).
  const biz = await soft<{ data: { name?: string; instagram_business_accounts?: { data: Ig[] }; owned_pages?: { data: Page[] }; client_pages?: { data: Page[] } }[] }>(
    "me/businesses",
    { fields: "name,instagram_business_accounts{id,username},owned_pages{name,instagram_business_account{id,username}},client_pages{name,instagram_business_account{id,username}}", limit: "50" },
    { data: [] },
  );
  for (const b of biz.data) {
    const hit =
      b.instagram_business_accounts?.data[0]?.id ??
      [...(b.owned_pages?.data ?? []), ...(b.client_pages?.data ?? [])].find((x) => x.instagram_business_account)?.instagram_business_account?.id;
    if (hit) return hit;
  }
  // 3. A page token: the page itself.
  const self = await soft<Page>("me", { fields: "name,instagram_business_account{id,username}" }, {});
  if (self.instagram_business_account) return self.instagram_business_account.id;
  // Nothing: say what the token does see, so the fix is obvious.
  const perms = await soft<{ data: { permission: string; status: string }[] }>("me/permissions", {}, { data: [] });
  const granted = perms.data.filter((x) => x.status === "granted").map((x) => x.permission);
  const need = ["instagram_basic", "instagram_manage_insights", "pages_show_list", "pages_read_engagement", "business_management"].filter((x) => !granted.includes(x));
  const seen = [...pages.data, ...biz.data.flatMap((b) => [...(b.owned_pages?.data ?? []), ...(b.client_pages?.data ?? [])])].map((x) => x.name).filter(Boolean);
  throw new IgError(
    t("This token can't reach your Instagram account. Pages it sees: {pages}. Missing permissions: {need}. In Graph API Explorer, Get User Access Token again with these permissions, and in Meta's popup choose your business, your Facebook page and your Instagram account (“Opt in to all current and future…” is fine).", {
      pages: seen.length ? [...new Set(seen)].join(", ") : t("none"),
      need: need.length ? need.join(", ") : t("none"),
    }),
  );
};

/** Ask Instagram whose token this is, without saving it: the username, or an error that says what's wrong. */
export const checkIgToken = async (token: string) => {
  const tk = cleanToken(token);
  return (await get<{ username: string }>(await igUserId(tk), { fields: "username", access_token: tk })).username;
};

/** Long-lived tokens last 60 days; refreshing (allowed once a token is a day old) gives 60 more. */
const refreshToken = async (d: IgData) => {
  if (hostFor(igToken()) !== IG_API) return; // Facebook-login tokens are renewed in Meta's dashboard, not here
  const last = d.tokenRefreshedAt ? Date.parse(d.tokenRefreshedAt) : 0;
  if (Date.now() - last < 20 * 86_400_000) return;
  try {
    const r = await get<{ access_token: string }>("refresh_access_token", { grant_type: "ig_refresh_token" });
    if (r.access_token && r.access_token !== igToken()) setIgToken(r.access_token);
    d.tokenRefreshedAt = new Date().toISOString();
  } catch {
    // A brand-new or short-lived token can't be refreshed yet: try again next sync.
  }
};

const METRICS: Record<string, string[]> = {
  REELS: ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions", "ig_reels_avg_watch_time", "ig_reels_video_view_total_time"],
  FEED: ["views", "reach", "likes", "comments", "shares", "saved", "total_interactions", "follows"],
};
const KEY: Record<string, keyof IgNumbers> = {
  views: "views",
  reach: "reach",
  likes: "likes",
  comments: "comments",
  shares: "shares",
  saved: "saves",
  total_interactions: "interactions",
  follows: "follows",
  ig_reels_avg_watch_time: "avgWatchMs",
  ig_reels_video_view_total_time: "totalWatchMs",
};
type Insights = { data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] };

/** One post's numbers. A metric Meta refuses for this kind of post is dropped and remembered for the rest of the sync. */
const insights = async (post: IgPost, refused: Set<string>): Promise<IgNumbers> => {
  const kind = post.productType === "REELS" ? "REELS" : "FEED";
  const want = METRICS[kind].filter((m) => !refused.has(`${kind}:${m}`));
  const read = (r: Insights) => {
    const out: IgNumbers = {};
    for (const m of r.data) {
      const v = m.total_value?.value ?? m.values?.[0]?.value;
      if (typeof v === "number" && KEY[m.name]) out[KEY[m.name]] = v;
    }
    return out;
  };
  try {
    return read(await get<Insights>(`${post.id}/insights`, { metric: want.join(",") }));
  } catch (e) {
    if ((e as IgError).code === 190) throw e;
    // One metric the API doesn't offer for this post fails the whole call: ask one by one, keep what works.
    const out: IgNumbers = {};
    for (const m of want) {
      try {
        Object.assign(out, read(await get<Insights>(`${post.id}/insights`, { metric: m })));
      } catch (e2) {
        if ((e2 as IgError).code === 190) throw e2;
        refused.add(`${kind}:${m}`);
      }
    }
    return out;
  }
};

type Media = { id: string; caption?: string; media_type: string; media_product_type?: string; permalink: string; timestamp: string; thumbnail_url?: string; media_url?: string };

/** Pull the account, its posts and their numbers. Posts from the last 90 days are refreshed every time; older ones once. */
export const syncIg = async (opts: { maxPosts?: number } = {}): Promise<IgData> => {
  const d = loadIg();
  if (!igConnected()) throw new IgError(t("Instagram isn't connected yet."));
  try {
    await refreshToken(d);
    const who = await igUserId();
    const me = await get<{ user_id?: string; id: string; username: string; name?: string; profile_picture_url?: string; followers_count?: number; media_count?: number }>(who, {
      fields: `${who === "me" ? "user_id," : ""}username,name,profile_picture_url,followers_count,media_count`,
    });
    d.account = { id: me.user_id ?? me.id, username: me.username, name: me.name, picture: me.profile_picture_url, followers: me.followers_count, posts: me.media_count };
    const now = new Date().toISOString();
    if (me.followers_count != null && d.followers.at(-1)?.n !== me.followers_count) d.followers = [...d.followers, { at: now, n: me.followers_count }].slice(-365);

    const media: Media[] = [];
    let next: string | undefined = `${hostFor(igToken())}/${who}/media`;
    const params = { fields: "id,caption,media_type,media_product_type,permalink,timestamp,thumbnail_url,media_url", limit: "50" };
    while (next && media.length < (opts.maxPosts ?? 150)) {
      const page: { data: Media[]; paging?: { next?: string } } = await get(next, next.includes("?") ? {} : params);
      media.push(...page.data);
      next = page.paging?.next;
    }

    const byId = new Map(d.posts.map((p) => [p.id, p]));
    const refused = new Set<string>();
    const posts: IgPost[] = [];
    for (const m of media) {
      const old = byId.get(m.id);
      const post: IgPost = {
        ...(old ?? { history: [], numbers: {} }),
        id: m.id,
        permalink: m.permalink,
        caption: m.caption ?? "",
        timestamp: m.timestamp,
        mediaType: m.media_type,
        productType: m.media_product_type ?? (m.media_type === "VIDEO" ? "REELS" : "FEED"),
        thumb: m.thumbnail_url ?? (m.media_type === "IMAGE" ? m.media_url : old?.thumb),
      };
      const recent = Date.now() - Date.parse(m.timestamp) < 90 * 86_400_000;
      if (recent || !old?.fetchedAt) {
        const n = await insights(post, refused);
        if (Object.keys(n).length) {
          post.numbers = n;
          post.fetchedAt = now;
          const last = post.history.at(-1);
          if (!last || (Object.keys(n) as (keyof IgNumbers)[]).some((k) => last[k] !== n[k])) post.history = [...post.history, { at: now, ...n }].slice(-60);
        }
      }
      posts.push(post);
    }
    // Posts that disappeared from the account (deleted, archived) stay, so the history isn't lost.
    for (const p of d.posts) if (!posts.some((x) => x.id === p.id)) posts.push(p);
    d.posts = posts.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    d.syncedAt = now;
    delete d.error;
    saveIg(d);
    return d;
  } catch (e) {
    d.error = (e as Error).message;
    saveIg(d);
    throw e;
  }
};

/** A finished video that could be the source of a post. */
export type IgCandidate = { id: string; title: string; durationMs: number; exportedAt: string[]; publishedAt?: string; link?: string };

/** The post's code in an Instagram link (…/reel/CODE/, …/p/CODE/?igsh=…), to compare links that differ in form. */
export const shortcode = (url?: string) => url?.match(/instagram\.com\/(?:[^/]+\/)?(?:p|reels?|tv)\/([A-Za-z0-9_-]+)/)?.[1];

const words = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3));

/**
 * Link new video posts to the video they came from, when one candidate clearly fits: the post's own link saved on
 * the video, or a render made in the 3 weeks before the post (closest first), with matching words in title and
 * caption as a tie-breaker. Unclear posts stay unlinked for you to pick on the Results page. Never touches a link you set.
 */
export const autoLink = (d: IgData, videos: IgCandidate[]): IgPost[] => {
  const linked: IgPost[] = [];
  const taken = new Set(d.posts.filter((p) => p.video).map((p) => p.video!.id));
  for (const post of [...d.posts].reverse()) {
    if (post.video !== undefined) continue;
    const at = Date.parse(post.timestamp);
    const isVideo = post.mediaType === "VIDEO";
    const code = shortcode(post.permalink);
    const byLink = videos.find((v) => v.link && (v.link === post.permalink || (!!code && shortcode(v.link) === code)));
    const scored = videos
      .filter((v) => isVideo && !taken.has(v.id))
      .map((v) => {
        const before = v.exportedAt.map(Date.parse).filter((e) => e <= at + 3_600_000 && at - e < 21 * 86_400_000);
        if (!before.length) return null;
        const days = (at - Math.max(...before)) / 86_400_000;
        const cap = words(post.caption);
        const shared = [...words(v.title)].filter((w) => cap.has(w)).length;
        return { v, score: shared * 3 - days };
      })
      .filter((x): x is { v: IgCandidate; score: number } => !!x)
      .sort((a, b) => b.score - a.score);
    const pick = byLink ?? (scored.length === 1 || (scored.length > 1 && scored[0].score - scored[1].score >= 2) ? scored[0]?.v : undefined);
    if (!pick || taken.has(pick.id)) continue;
    post.video = { id: pick.id, title: pick.title, durationMs: pick.durationMs, by: "auto" };
    taken.add(pick.id);
    linked.push(post);
  }
  return linked;
};

/** You link a post to a video (or to none: null; undefined lets auto-linking try again). One post per video. */
export const linkIg = (postId: string, video: { id: string; title: string; durationMs: number } | null | undefined) => {
  const d = loadIg();
  const post = d.posts.find((p) => p.id === postId);
  if (!post) throw new IgError(t("Not found"));
  if (video) for (const p of d.posts) if (p.id !== postId && p.video?.id === video.id) delete p.video;
  if (video === undefined) delete post.video;
  else post.video = video ? { ...video, by: "you" } : null;
  saveIg(d);
  return d;
};

/** The post linked to a video, if any. */
export const postFor = (d: IgData, videoId: string) => d.posts.find((p) => p.video?.id === videoId);

/** Average % watched (Reels): average watch time over the video's length. */
export const watchPct = (p: IgPost) =>
  p.numbers.avgWatchMs && p.video?.durationMs ? Math.min(100, Math.round((p.numbers.avgWatchMs / p.video.durationMs) * 100)) : undefined;
