/** Inspiration feed: paste links or drop screen recordings; each gets broken down into a reusable format. */
import { useEffect, useRef, useState } from "react";
import { ago, api, inspoUrl, type Inspo } from "./api";
import { useLab } from "./lab";
import { platformBg } from "./bg";
import { t } from "./i18n";
import { Busy, Chip } from "./ui";

const statusLabels = (): Record<Inspo["status"], string> => ({ new: t("Waiting…"), fetching: t("Downloading…"), analyzing: t("Watching it…"), done: "", error: t("Failed") });

export const InspoPage = () => {
  const { rev, status, go } = useLab();
  const [items, setItems] = useState<Inspo[] | null>(null);
  const [urls, setUrls] = useState("");
  const [note, setNote] = useState("");
  const [over, setOver] = useState(false);
  const [filter, setFilter] = useState<"all" | "liked">("all");
  const file = useRef<HTMLInputElement>(null);
  // React refuses javascript: hrefs, so the bookmarklet's href is set on the DOM node directly.
  const bm = useRef<HTMLAnchorElement>(null);
  useEffect(() => bm.current?.setAttribute("href", `javascript:location.href='${location.origin}/add?url='+encodeURIComponent(location.href)`), []);

  useEffect(() => void api.inspo().then(setItems), [rev]);
  const upload = async (files: FileList | null) => {
    for (const f of Array.from(files ?? [])) await api.uploadInspo(f, note);
    setNote("");
  };
  const STATUS = statusLabels();
  const shown = (items ?? []).filter((x) => filter === "all" || x.liked);

  return (
    <main className="page">
      <section
        className={`composer-card ${over ? "over" : ""}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void upload(e.dataTransfer.files); }}
      >
        <h1>{t("Feed it what you find")}</h1>
        <p className="muted">{t("Paste links from TikTok / Instagram / YouTube (one or many) or drop a screen recording or screenshot. It downloads, transcribes and watches each one, then explains the format and how we can use it for the brand.")}</p>
        <textarea rows={3} value={urls} placeholder="https://www.tiktok.com/@someone/video/…" onChange={(e) => setUrls(e.target.value)} />
        <input value={note} placeholder={t("Why are you saving it? (optional, the engine reads it)")} onChange={(e) => setNote(e.target.value)} />
        <div className="row wrap">
          <button className="ghost" onClick={() => file.current?.click()}>{t("＋ Screen recording / screenshot")}</button>
          <input ref={file} type="file" hidden multiple accept="video/*,image/*" onChange={(e) => void upload(e.target.files)} />
          <a ref={bm} className="bookmarklet" title={t("Drag it to your bookmarks bar. Click it on any TikTok/Instagram page to save that page here.")} onClick={(e) => e.preventDefault()}>{t("⭐ Save to labs")}</a>
          <div className="grow" />
          <Busy className="primary big" disabled={!/https?:\/\//.test(urls)} busyText={t("Adding…")} onClick={async () => { await api.addInspo(urls, note); setUrls(""); setNote(""); }}>{t("Add")}</Busy>
        </div>
        {status && !status.tools.ytdlp ? <p className="muted small">{t("Video download isn’t installed yet: run {cmd}. Until then you only get the caption and the picture.", { cmd: "npm run setup" })}</p> : null}
      </section>

      <div className="row filter">
        <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>{t("All")} {items?.length ?? ""}</button>
        <button className={filter === "liked" ? "on" : ""} onClick={() => setFilter("liked")}>{t("★ Favorites")}</button>
      </div>

      {items === null ? <p className="muted center">{t("Loading…")}</p> : !shown.length ? <p className="muted center">{t("Nothing saved yet.")}</p> : null}
      <section className="inspo-grid">
        {shown.map((x) => (
          <article key={x.id} className="inspo">
            <div className="media">
              {x.video ? (
                <video src={inspoUrl(x.id, x.video)} poster={inspoUrl(x.id, x.thumb)} muted loop playsInline preload="none" onMouseEnter={(e) => void e.currentTarget.play().catch(() => {})} onMouseLeave={(e) => e.currentTarget.pause()} controls={false} />
              ) : x.thumb ? (
                <img src={inspoUrl(x.id, x.thumb)} alt="" loading="lazy" />
              ) : null}
              {STATUS[x.status] ? <span className="overlay">{x.status !== "error" ? <span className="spin" /> : null} {STATUS[x.status]}</span> : null}
            </div>
            <div className="body">
              <div className="row">
                <Chip>{platformBg(x.platform)}</Chip>
                {x.author ? <span className="muted small">@{x.author}</span> : null}
                <div className="grow" />
                <button className={`star ${x.liked ? "on" : ""}`} title={t("Favorite: the idea engine weighs these more")} onClick={() => api.patchInspo(x.id, { liked: !x.liked })}>★</button>
              </div>
              {x.breakdown ? (
                <>
                  <p className="fmt">{x.breakdown.format}</p>
                  <p><b>{t("Hook:")}</b> {x.breakdown.hook}</p>
                  <p className="muted">{x.breakdown.whyItWorks}</p>
                  <p className="steal"><b>{t("How to use it:")}</b> {x.breakdown.stealThis}</p>
                  <details>
                    <summary className="muted small">{t("Structure, tricks, transcript")}</summary>
                    <ol>{x.breakdown.structure.map((s, i) => <li key={i}>{s}</li>)}</ol>
                    {x.breakdown.grabbers.length ? <p><b>{t("Attention tricks:")}</b> {x.breakdown.grabbers.join(" · ")}</p> : null}
                    {x.transcript ? <p className="muted small">“{x.transcript.slice(0, 600)}”</p> : null}
                  </details>
                  <div className="chips">{x.breakdown.tags.map((t) => <Chip key={t}>{t}</Chip>)}</div>
                </>
              ) : x.caption ? (
                <p className="muted">{x.caption.slice(0, 200)}</p>
              ) : null}
              {x.note ? <p className="note">📝 {x.note}</p> : null}
              {x.error ? <p className="error small">{x.error}</p> : null}
              <div className="frame-actions">
                {x.breakdown ? <Busy className="link" busyText={t("Thinking…")} onClick={async () => { await api.ideasFromInspo(x.id); go("#/ideas"); }}>{t("💡 Ideas from this")}</Busy> : null}
                {x.url ? <a className="link" href={x.url} target="_blank" rel="noreferrer">{t("Open ↗")}</a> : null}
                {x.status === "error" || x.status === "done" ? <button className="link muted" onClick={() => api.retryInspo(x.id)}>{t("Analyze again")}</button> : null}
                <div className="grow" />
                <span className="muted small">{ago(x.added)}</span>
                <button className="link muted" title={t("Move to trash")} onClick={() => api.deleteInspo(x.id)}>✕</button>
              </div>
            </div>
          </article>
        ))}
      </section>
    </main>
  );
};
