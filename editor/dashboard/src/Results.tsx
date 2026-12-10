/**
 * Results: Instagram numbers for every post (shared/instagram.ts syncs them through the editor server).
 *   #/results         the overview: account, last 30 days, views per post, every post ranked + which video it is
 *   <VideoStats>      the card on a video's page: its post's numbers and how they grew
 * Read-only: Labs never posts or changes anything on Instagram.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type Instagram } from "./api";
import { locale, t } from "./i18n";
import type { IgPost } from "../../../shared/instagram.ts";

const compact = (n?: number | null) => (n == null ? "–" : new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 }).format(n));
const date = (iso: string) => new Date(iso).toLocaleDateString(locale(), { day: "numeric", month: "short" });
const ago = (iso?: string) => {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - Date.parse(iso)) / 1000);
  if (s < 60) return t("just now");
  if (s < 3600) return t("{n} min ago", { n: Math.floor(s / 60) });
  if (s < 86400) return t("{n} h ago", { n: Math.floor(s / 3600) });
  return new Date(iso).toLocaleDateString(locale());
};
const secs = (ms?: number) => (ms == null ? "–" : `${new Intl.NumberFormat(locale(), { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(ms / 1000)} s`);
const pct = (p: IgPost) => (p.numbers.avgWatchMs && p.video?.durationMs ? Math.min(100, Math.round((p.numbers.avgWatchMs / p.video.durationMs) * 100)) : null);
const firstLine = (p: IgPost) => p.caption.split("\n")[0].trim() || t("(no caption)");
const DAY = 86_400_000;

const useInstagram = () => {
  const [d, setD] = useState<Instagram | null>(null);
  const load = useCallback(() => api.instagram().then(setD), []);
  useEffect(() => void load(), [load]);
  return { d, load };
};

/** Steps to get a token, and the field to paste it. */
const Connect = ({ onDone }: { onDone: () => void }) => {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const go = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.igConnect(token);
      setToken("");
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="card igconnect">
      <h2>{t("Connect Instagram")}</h2>
      <p>
        {t(
          "Labs reads your posts' numbers (views, watch time, likes, comments, shares, saves) every 6 hours, links each post to the video it came from and feeds what worked into the idea engine. It only reads: it never posts or changes anything.",
        )}
      </p>
      <ol>
        <li>{t("Your Instagram must be a Business or Creator account (Instagram app → Settings → Account type and tools).")}</li>
        <li>{t("In your app on developers.facebook.com: Use cases → Instagram API → Customize.")}</li>
        <li>
          {t("If the menu has “API setup with Instagram login” (look under “Add more to this use case” too): Generate token next to your Instagram account, log in and copy it. It lasts 60 days and Labs renews it.")}
        </li>
        <li>
          {t("Only “Facebook login” or “Unified login”? Link the Instagram account to a Facebook page, add instagram_manage_insights under Permissions and features, then Tools → Graph API Explorer: your app, Get User Access Token with instagram_basic, instagram_manage_insights, pages_show_list, pages_read_engagement and business_management, Generate, and in Meta's popup pick your business, page and Instagram. Press ⓘ next to the token → Open in Access Token Tool → Extend Access Token, and copy the long one.")}
        </li>
        <li>{t("Paste it here. Labs checks it with Instagram first, and keeps it only in your workspace's .env.")}</li>
      </ol>
      <p className="muted small">
        {t("If Meta says the account isn't allowed: App roles → Roles → add it as an Instagram tester, then accept the invite in Instagram (Settings → Website permissions → Apps and websites).")}
      </p>
      <div className="igtoken">
        <input type="password" autoComplete="off" spellCheck={false} placeholder={t("Access token")} value={token} onChange={(e) => setToken(e.target.value)} onKeyDown={(e) => e.key === "Enter" && token && void go()} />
        <button className="primary" disabled={busy || token.trim().length < 20} onClick={() => void go()}>
          {busy ? t("Connecting…") : t("Connect")}
        </button>
      </div>
      {err ? <p className="igerr">{err}</p> : null}
    </section>
  );
};

/** Views per post over time: one bar per post in date order, hover for the post. */
const ViewsChart = ({ posts }: { posts: IgPost[] }) => {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...posts.map((p) => p.numbers.views ?? 0));
  // Three gridlines at round numbers.
  const step = (() => {
    const raw = max / 3;
    const mag = 10 ** Math.floor(Math.log10(raw));
    return [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  })();
  const top = Math.max(step * Math.ceil(max / step), 1);
  const lines = [1, 2, 3].map((i) => i * step).filter((v) => v <= top);
  const h = hover != null ? posts[hover] : null;
  return (
    <div className="igchart" onMouseLeave={() => setHover(null)}>
      <div className="igplot">
        {lines.map((v) => (
          <span key={v} className="grid" style={{ bottom: `${(v / top) * 100}%` }}>
            <i>{compact(v)}</i>
          </span>
        ))}
        <div className="bars">
          {posts.map((p, i) => (
            <span key={p.id} className={`slot ${hover === i ? "on" : ""}`} onMouseEnter={() => setHover(i)} onClick={() => window.open(p.permalink, "_blank")}>
              <span className="bar" style={{ height: `${Math.max(0.6, ((p.numbers.views ?? 0) / top) * 100)}%` }} />
            </span>
          ))}
        </div>
        {h ? (
          <div
            className="igtip"
            style={(() => {
              // Just above the bar; at the edges it opens inwards so it never leaves the chart.
              const x = (hover! + 0.5) / posts.length;
              return { left: `${x * 100}%`, bottom: `calc(${Math.min(78, ((h.numbers.views ?? 0) / top) * 100)}% + 10px)`, transform: `translateX(${x < 0.2 ? -10 : x > 0.8 ? -90 : -50}%)` };
            })()}
          >
            <b>{compact(h.numbers.views)} {t("views")}</b>
            <span>{date(h.timestamp)} · {h.video ? h.video.title : firstLine(h).slice(0, 48)}</span>
          </div>
        ) : null}
      </div>
      <div className="igaxis">
        <span>{date(posts[0].timestamp)}</span>
        <span>{date(posts.at(-1)!.timestamp)}</span>
      </div>
    </div>
  );
};

export const Results = () => {
  const { d, load } = useInstagram();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sort, setSort] = useState<"views" | "new">("views");
  const sync = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.igSync();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
      void load();
    }
  };
  // Opening the page with numbers older than an hour pulls fresh ones.
  useEffect(() => {
    if (d?.connected && (!d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 3_600_000) && !busy) void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d?.connected]);

  const posts = d?.posts ?? [];
  const month = posts.filter((p) => Date.now() - Date.parse(p.timestamp) < 30 * DAY);
  const sum = (ps: IgPost[], k: "views" | "interactions" | "shares" | "saves") => ps.reduce((n, p) => n + (p.numbers[k] ?? 0), 0);
  const watched = month.map(pct).filter((x): x is number => x != null);
  const followers = d?.followers ?? [];
  const before = [...followers].reverse().find((f) => Date.now() - Date.parse(f.at) >= 30 * DAY) ?? followers[0];
  const gained = d?.account?.followers != null && before ? d.account.followers - before.n : null;
  const chart = useMemo(() => posts.filter((p) => Date.now() - Date.parse(p.timestamp) < 90 * DAY && p.numbers.views != null).reverse(), [posts]);
  const ranked = useMemo(
    () => [...posts].sort((a, b) => (sort === "views" ? (b.numbers.views ?? -1) - (a.numbers.views ?? -1) : b.timestamp.localeCompare(a.timestamp))),
    [posts, sort],
  );
  const unsure = posts.filter((p) => p.mediaType === "VIDEO" && p.video === undefined && Date.now() - Date.parse(p.timestamp) < 60 * DAY).length;

  return (
    <>
      <div className="pagebar">
        <a className="back" href="#/" title={t("All videos")} aria-label={t("All videos")}>
          ←
        </a>
        <h1>{t("Results")}</h1>
        {d?.connected ? (
          <>
            <span className="muted small">{busy ? t("Syncing…") : d.syncedAt ? t("Updated {when}", { when: ago(d.syncedAt) }) : ""}</span>
            <button className="pbtn" disabled={busy} onClick={() => void sync()}>
              {t("Sync now")}
            </button>
          </>
        ) : null}
      </div>
      <div className="results">
        {d === null ? (
          <p className="muted">{t("Loading…")}</p>
        ) : !d.connected ? (
          <Connect onDone={() => void load()} />
        ) : (
          <>
            {err || d.error ? <p className="igerr">{err || d.error}</p> : null}
            {d.account ? (
              <div className="igaccount">
                {d.account.picture ? <img src={d.account.picture} alt="" /> : <span className="noavatar" />}
                <span>
                  <b>@{d.account.username}</b>
                  <span className="muted small">
                    {t("{n} followers", { n: compact(d.account.followers) })} · {t("{n} posts", { n: d.account.posts ?? posts.length })}
                  </span>
                </span>
                <span className="grow" />
                <a className="link small" href={`https://www.instagram.com/${d.account.username}/`} target="_blank" rel="noreferrer">
                  {t("Open profile ↗")}
                </a>
                <button className="link small" onClick={() => confirm(t("Disconnect Instagram? The numbers Labs already has stay.")) && void api.igDisconnect().then(load)}>
                  {t("Disconnect")}
                </button>
              </div>
            ) : null}

            <div className="tiles">
              <div className="tile">
                <span>{t("Views · 30 days")}</span>
                <b>{compact(sum(month, "views"))}</b>
                <small>{t("{n} posts", { n: month.length })}</small>
              </div>
              <div className="tile">
                <span>{t("Watched on average")}</span>
                <b>{watched.length ? `${Math.round(watched.reduce((a, b) => a + b, 0) / watched.length)}%` : "–"}</b>
                <small>{watched.length ? t("of the video · Reels from Labs") : t("shows once a Labs video is posted")}</small>
              </div>
              <div className="tile">
                <span>{t("Shares + saves · 30 days")}</span>
                <b>{compact(sum(month, "shares") + sum(month, "saves"))}</b>
                <small>{t("{n} interactions in all", { n: compact(sum(month, "interactions")) })}</small>
              </div>
              <div className="tile">
                <span>{t("Followers")}</span>
                <b>{compact(d.account?.followers)}</b>
                <small>{gained != null && followers.length > 1 ? t("{n} since {when}", { n: `${gained >= 0 ? "+" : ""}${gained}`, when: date(before!.at) }) : t("growth shows after a few syncs")}</small>
              </div>
            </div>

            {chart.length > 1 ? (
              <section className="card">
                <h2>{t("Views per post · last 90 days")}</h2>
                <ViewsChart posts={chart} />
              </section>
            ) : null}

            <section className="card">
              <div className="ighead">
                <h2>{t("Every post")}</h2>
                {unsure ? <span className="igunsure">{t("{n} not linked to a video yet", { n: unsure })}</span> : null}
                <span className="grow" />
                <nav className="seg small">
                  <button className={sort === "views" ? "on" : ""} onClick={() => setSort("views")}>
                    {t("Most views")}
                  </button>
                  <button className={sort === "new" ? "on" : ""} onClick={() => setSort("new")}>
                    {t("Newest")}
                  </button>
                </nav>
              </div>
              {!ranked.length ? (
                <p className="muted">{busy ? t("Syncing…") : t("No posts yet.")}</p>
              ) : (
                <div className="igtable" role="table">
                  <div className="row head" role="row">
                    <span>{t("Post")}</span>
                    <span>{t("Views")}</span>
                    <span>{t("Watched")}</span>
                    <span>{t("Likes")}</span>
                    <span>{t("Comments")}</span>
                    <span>{t("Shares")}</span>
                    <span>{t("Saves")}</span>
                    <span>{t("Video")}</span>
                  </div>
                  {ranked.map((p) => (
                    <div key={p.id} className="row" role="row">
                      <a className="post" href={p.permalink} target="_blank" rel="noreferrer">
                        {p.thumb ? <img src={p.thumb} alt="" loading="lazy" /> : <span className="nothumb" />}
                        <span>
                          <b>{firstLine(p)}</b>
                          <small>
                            {date(p.timestamp)} · {p.productType === "REELS" ? "Reel" : p.mediaType === "CAROUSEL_ALBUM" ? t("Carousel") : t("Photo")}
                          </small>
                        </span>
                      </a>
                      <span data-l={t("Views")}>{compact(p.numbers.views)}</span>
                      <span data-l={t("Watched")} title={p.numbers.avgWatchMs ? t("{s} on average", { s: secs(p.numbers.avgWatchMs) }) : undefined}>
                        {pct(p) != null ? `${pct(p)}%` : p.numbers.avgWatchMs ? secs(p.numbers.avgWatchMs) : "–"}
                      </span>
                      <span data-l={t("Likes")}>{compact(p.numbers.likes)}</span>
                      <span data-l={t("Comments")}>{compact(p.numbers.comments)}</span>
                      <span data-l={t("Shares")}>{compact(p.numbers.shares)}</span>
                      <span data-l={t("Saves")}>{compact(p.numbers.saves)}</span>
                      <span className="vid">
                        <select
                          value={p.video ? p.video.id : p.video === null ? "-" : ""}
                          className={p.video === undefined && p.mediaType === "VIDEO" ? "ask" : ""}
                          onChange={(e) => void api.igLink(p.id, e.target.value === "" ? undefined : e.target.value === "-" ? null : e.target.value).then(load)}
                        >
                          <option value="">{p.mediaType === "VIDEO" ? t("Which video is this?") : "–"}</option>
                          <option value="-">{t("Not made in Labs")}</option>
                          {d.videos.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.title}
                            </option>
                          ))}
                        </select>
                        {p.video?.by === "auto" ? <small className="muted">{t("matched by Labs")}</small> : null}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
};

const PLATFORM: Record<string, string> = { instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube", facebook: "Facebook" };

/** Paste the post's link: that's what marks a video as posted (done). */
const AddLink = ({ id, onDone }: { id: string; onDone: () => void }) => {
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.addPostLink(id, url);
      setUrl("");
      onDone();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="igtoken">
        <input type="url" placeholder={t("Paste the link to the post")} value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && url && void save()} />
        <button className="primary" disabled={busy || !url.trim()} onClick={() => void save()}>
          {t("Save")}
        </button>
      </div>
      {err ? <p className="igerr">{err}</p> : null}
    </>
  );
};

/**
 * On a video's page: where it's posted. Pasting the post's link marks the video as posted (done); with Instagram
 * connected, the post's numbers and how its views grew show here too.
 */
export const VideoStats = ({ id, links, onChange }: { id: string; links: Record<string, string>; onChange: () => void }) => {
  const { d, load } = useInstagram();
  const changed = () => {
    onChange();
    void load();
  };
  const post = d?.posts.find((p) => p.video?.id === id);
  const open = d?.connected && !post ? d.posts.filter((p) => p.mediaType === "VIDEO" && !p.video).slice(0, 20) : [];
  // A post Labs matched counts as the Instagram link even before project.json has it.
  const entries = Object.entries(post && !links.instagram ? { ...links, instagram: post.permalink } : links);
  const h = post ? post.history.filter((x) => x.views != null).sort((a, b) => a.at.localeCompare(b.at)) : [];
  const vmax = Math.max(1, ...h.map((x) => x.views!));
  const t0 = h.length ? Date.parse(h[0].at) : 0;
  const span = Math.max(1, (h.length ? Date.parse(h.at(-1)!.at) : 0) - t0);
  const pts = h.map((x) => `${((Date.parse(x.at) - t0) / span) * 100},${38 - (x.views! / vmax) * 34}`).join(" ");
  const n = post?.numbers;
  const p = post ? pct(post) : null;
  return (
    <div className={`card igstats ${entries.length ? "posted" : ""}`}>
      <h2>{entries.length ? t("Posted") : t("Posted it?")}</h2>
      {entries.length ? (
        <ul className="iglinks">
          {entries.map(([k, url]) => (
            <li key={k}>
              <b>{PLATFORM[k] ?? t("Link")}</b>
              <a href={url} target="_blank" rel="noreferrer">
                {url.replace(/^https?:\/\/(www\.)?/, "")}
              </a>
              <button className="link danger" title={t("Remove the link")} aria-label={t("Remove the link")} onClick={() => void api.removePostLink(id, k).then(changed)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted small">{t("Paste the link once it's live: the video then counts as posted, and Labs tracks how it does.")}</p>
      )}
      <AddLink id={id} onDone={changed} />
      {open.length ? (
        <label className="muted small iglabel">
          {t("…or pick it from your Instagram:")}
          <select value="" onChange={(e) => e.target.value && void api.igLink(e.target.value, id).then(changed)}>
            <option value="">{t("Choose a post…")}</option>
            {open.map((x) => (
              <option key={x.id} value={x.id}>
                {date(x.timestamp)} · {firstLine(x).slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {post && n ? (
        <>
          <div className="ignums">
            <span>
              <b>{compact(n.views)}</b>
              {t("views")}
            </span>
            <span title={n.avgWatchMs ? t("{s} on average", { s: secs(n.avgWatchMs) }) : undefined}>
              <b>{p != null ? `${p}%` : secs(n.avgWatchMs)}</b>
              {t("watched")}
            </span>
            <span>
              <b>{compact(n.likes)}</b>
              {t("likes")}
            </span>
            <span>
              <b>{compact(n.comments)}</b>
              {t("comments")}
            </span>
            <span>
              <b>{compact(n.shares)}</b>
              {t("shares")}
            </span>
            <span>
              <b>{compact(n.saves)}</b>
              {t("saves")}
            </span>
          </div>
          {h.length > 1 ? (
            <figure className="igspark">
              <svg viewBox="0 0 100 40" preserveAspectRatio="none" aria-label={t("Views over time")}>
                <polyline points={pts} fill="none" stroke="var(--primary)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
              </svg>
              <figcaption className="muted small">
                <span>{date(h[0].at)}</span>
                <span>{t("views over time")}</span>
                <span>{date(h.at(-1)!.at)}</span>
              </figcaption>
            </figure>
          ) : null}
          <small className="muted">
            {t("Posted {when}", { when: date(post.timestamp) })} · {t("updated {when}", { when: ago(post.fetchedAt ?? d?.syncedAt) })}
          </small>
        </>
      ) : entries.some(([k]) => k === "instagram") && !d?.connected ? (
        <small className="muted">
          {t("Numbers show here once Instagram is connected:")} <a href="#/results">{t("Results")}</a>
        </small>
      ) : null}
    </div>
  );
};
