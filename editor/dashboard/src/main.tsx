/**
 * The editor's UI (Labs' Videos tab): the list of videos, + New video, and per video two views:
 * Preview (the monitor: watch Claude work, the live preview and renders, pick options when Claude asks,
 * leave timestamped notes) and Edit (Timeline.tsx: rearrange the edit by hand and hand it to Claude).
 */
import { Player, type PlayerRef } from "@remotion/player";
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Decision, Option } from "../../src/lab/review";
import { totalDurationMs } from "../../src/lab/timeline";
import { FPS, Short } from "../../src/templates/Short";
import { formats } from "../../brand/tokens";
import labsMark from "../labs-mark.svg";
import { api, subscribe, type Detail, type ProjectSummary } from "./api";
import { locale, t, lang } from "./i18n";
import { BriefCard, NewVideo } from "./NewVideo";
import { Results, VideoStats } from "./Results";
import { TimelineView } from "./Timeline";

const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
};

/** Inside Labs (its Videos tab, ?embed=1) the Labs header already shows the logo: no header of our own. */
const EMBED = new URLSearchParams(location.search).has("embed");

/**
 * Routes: #/ = all videos, #/new = a new video, #/results = Instagram results, #/v/<id> = the video's preview (the monitor),
 * #/v/<id>/edit = its timeline. Labs shows the same places as #/video, #/video/new, #/video/<id>(/edit).
 */
type Route =
  | { page: "list" }
  | { page: "new" }
  | { page: "results" }
  | { page: "video"; id: string; view: "preview" | "edit" };
const parse = (hash: string): Route => {
  const m = hash.match(/^#\/v\/([^/]+)(\/edit)?$/);
  if (m)
    return {
      page: "video",
      id: decodeURIComponent(m[1]),
      view: m[2] ? "edit" : "preview",
    };
  if (hash === "#/new") return { page: "new" };
  if (hash === "#/results") return { page: "results" };
  const last = store.get("lab.project"); // #/timeline was the old address of the last video's timeline
  if (hash === "#/timeline" && last)
    return { page: "video", id: last, view: "edit" };
  return { page: "list" };
};
const videoHash = (id: string, view: "preview" | "edit" = "preview") =>
  `#/v/${encodeURIComponent(id)}${view === "edit" ? "/edit" : ""}`;
const go = (hash: string) => (location.hash = hash);
/** This page's address as Labs writes it (#/v/x/edit → #/video/x/edit). */
const labsHash = (hash: string) => {
  const r = parse(hash);
  return r.page === "new"
    ? "#/video/new"
    : r.page === "results"
      ? "#/video/results"
    : r.page === "video"
      ? `#/video/${encodeURIComponent(r.id)}${r.view === "edit" ? "/edit" : ""}`
      : "#/video";
};

/**
 * The monitor lives inside Labs. Opened on its own, it hands over to Labs when Labs is running;
 * if Labs is down it still works standalone.
 */
const LABS_URL = "http://localhost:4500";
if (!EMBED)
  void fetch(LABS_URL, { mode: "no-cors" })
    .then(() => location.replace(`${LABS_URL}/${labsHash(location.hash)}`))
    .catch(() => {});
/** Inside Labs: tell it where we are (so its address and reloads follow) and how many questions wait. */
const toLabs = (
  msg:
    | { type: "labs:route"; hash: string }
    | { type: "labs:waiting"; n: number },
) => {
  if (EMBED && window.parent !== window) window.parent.postMessage(msg, "*");
};
document.documentElement.classList.toggle("embed", EMBED);
// Light or dark comes from Labs (the switch in its header): ?theme= on the first load (index.html), then
// labs:theme messages. Kept here too, so a reload of this frame keeps the last one.
addEventListener("message", (e) => {
  const theme = e.data?.type === "labs:theme" && e.source === window.parent ? e.data.theme : null;
  if (theme !== "light" && theme !== "dark") return;
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("labs.theme", theme);
});
document.documentElement.lang = lang;
const STATUS_LABEL: Record<string, string> = {
  idea: t("idea"),
  script: t("script"),
  filmed: t("filmed"),
  editing: t("editing"),
  review: t("review"),
  ready: t("ready to post"),
  published: t("published"),
};
const statusLabel = (s: string) => STATUS_LABEL[s] ?? s;

const fmt = (ms: number) => {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
};
const ago = (iso: string) => {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return t("just now");
  if (s < 3600) return t("{n} min ago", { n: Math.floor(s / 60) });
  if (s < 86400) return t("{n} h ago", { n: Math.floor(s / 3600) });
  return new Date(iso).toLocaleDateString(locale());
};

const App = () => {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [missing, setMissing] = useState(false);
  const [live, setLive] = useState(false);
  const [, tick] = useState(0);
  const [route, setRoute] = useState(location.hash);
  const loadedAt = useRef(Date.now());
  useEffect(() => {
    const on = () => setRoute(location.hash);
    addEventListener("hashchange", on);
    // Labs moves us (its Videos tab, "Send to editing") by message: changing our src would reload the player.
    const onMsg = (e: MessageEvent) => {
      if (
        e.source === window.parent &&
        e.data?.type === "labs:go" &&
        typeof e.data.hash === "string"
      )
        go(e.data.hash);
    };
    addEventListener("message", onMsg);
    return () => {
      removeEventListener("hashchange", on);
      removeEventListener("message", onMsg);
    };
  }, []);
  const r = parse(route);
  const id = r.page === "video" ? r.id : null;
  useEffect(
    () => toLabs({ type: "labs:route", hash: labsHash(route) }),
    [route],
  );
  useEffect(
    () => void document.documentElement.classList.toggle("has-bar", !!id),
    [id],
  );

  const loadProjects = useCallback(async () => {
    const ps = await api.projects();
    setProjects(ps);
    toLabs({ type: "labs:waiting", n: ps.reduce((n, p) => n + p.waiting, 0) });
  }, []);
  const loadProject = useCallback(async () => {
    if (!id) return;
    const got = await api.project(id).catch(() => null);
    setMissing(!got);
    if (got) setD(got);
  }, [id]);

  useEffect(() => void loadProjects(), [loadProjects]);
  useEffect(() => subscribe(null, loadProjects, setLive), [loadProjects]);
  useEffect(() => {
    if (!id) return;
    store.set("lab.project", id);
    setMissing(false);
    void loadProject();
    return subscribe(id, loadProject, setLive);
  }, [id, loadProject]);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000); // refresh "x min ago"
    return () => clearInterval(t);
  }, []);

  // Switching Preview ↔ Edit keeps the loaded video; another video waits for its own data.
  const video = d && d.project.id === id ? d : null;
  // A horizontal video: the player, option previews and the timeline screen take its 16:9 shape.
  const landscape = video?.project.format === "horizontal";
  useEffect(() => void document.documentElement.classList.toggle("landscape", landscape), [landscape]);
  // Only speaks up when the live connection drops (after a grace period, so page loads don't flash it).
  const offline =
    !live && projects !== null && Date.now() - loadedAt.current > 3000;

  return (
    <>
      {EMBED ? (
        offline ? (
          <div className="offline-bar">
            {t("No connection to the editor · reconnecting…")}
          </div>
        ) : null
      ) : (
        <header>
          <a className="logo" href="#/" aria-label="labs">
            <img src={labsMark} alt="" />
            <span>labs</span>
          </a>
          <div className="grow" />
          {offline ? <span className="live">{t("No connection")}</span> : null}
        </header>
      )}
      {r.page === "new" ? (
        <NewVideo
          onClose={() => go("#/")}
          onCreated={async (newId) => {
            await loadProjects();
            go(videoHash(newId));
          }}
        />
      ) : r.page === "results" ? (
        <Results />
      ) : r.page === "list" ? (
        <VideoList projects={projects} onChanged={loadProjects} />
      ) : (
        <>
          <VideoBar
            id={r.id}
            title={
              video?.project.title ??
              projects?.find((p) => p.id === r.id)?.title ??
              ""
            }
            view={r.view}
          />
          {video ? (
            r.view === "edit" ? (
              <TimelineView key={video.project.id} d={video} title={<></>} />
            ) : (
              <Monitor d={video} reload={loadProject} title={<></>} />
            )
          ) : (
            <div className="empty">
              {missing
                ? t("This video doesn’t exist (any more).")
                : t("Loading…")}
            </div>
          )}
        </>
      )}
    </>
  );
};

/** Home of the Videos tab: every video with what it's waiting on; videos waiting for the user come first. */
const VideoList: React.FC<{
  projects: ProjectSummary[] | null;
  onChanged: () => Promise<void>;
}> = ({ projects: all, onChanged }) => {
  const remove = async (p: ProjectSummary) => {
    if (
      !confirm(
        t(
          "Delete “{title}”? It moves to the trash (projects/.trash in your workspace); the footage stays in its folder.",
          { title: p.title },
        ),
      )
    )
      return;
    try {
      await api.trashProject(p.id);
    } catch (e) {
      alert((e as Error).message);
    }
    await onChanged();
  };
  // Three piles: everything, not posted yet (what waits for you comes first, with its own count), posted.
  type Filter = "all" | "working" | "done";
  const [filter, setFilterState] = useState<Filter>(() => {
    const saved = localStorage.getItem("labs.videoFilter");
    return saved === "waiting" ? "working" : ((saved as Filter) ?? "all");
  });
  const setFilter = (f: Filter) => (localStorage.setItem("labs.videoFilter", f), setFilterState(f));
  const isWorking = (p: ProjectSummary) => !p.waiting && !!p.lastActivity && Date.now() - new Date(p.lastActivity).getTime() < 3 * 60_000;
  // Done = posted: you pasted the post's link on the video's page, or Labs matched it to an Instagram post.
  const isDone = (p: ProjectSummary) => p.status === "published";
  const sorted = all && [...all.filter((p) => p.waiting), ...all.filter((p) => !p.waiting)];
  const groups: Record<Filter, ProjectSummary[]> = {
    all: sorted ?? [],
    working: (sorted ?? []).filter((p) => !isDone(p)),
    done: (sorted ?? []).filter((p) => isDone(p)),
  };
  const waiting = groups.working.filter((p) => p.waiting).length;
  const shown = groups[filter];
  const tabs: [Filter, string][] = [
    ["all", t("All")],
    ["working", t("In progress")],
    ["done", t("Posted|filter")],
  ];
  return (
    <>
      <div className="pagebar vbar">
        <nav className="seg" aria-label={t("All videos")}>
          {tabs.map(([k, label]) => (
            <button key={k} className={filter === k ? "on" : ""} onClick={() => setFilter(k)}>
              {label}
              {k === "working" && waiting ? (
                <span className="n warn" title={t("Waiting for you · {n}", { n: waiting })}>
                  {waiting}
                </span>
              ) : null}
              <span className="n">{groups[k].length}</span>
            </button>
          ))}
        </nav>
        <span className="grow" />
        <a className="gbtn" href="#/results" title={t("Results")} aria-label={t("Results")}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
          </svg>
          <span className="lbl">{t("Results")}</span>
        </a>
        <a className="pbtn" href="#/new" title={t("New video")} aria-label={t("New video")}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          <span className="lbl">{t("New video")}</span>
        </a>
      </div>
      <div className="videos">
        {sorted === null ? (
          <p className="muted">{t("Loading…")}</p>
        ) : !sorted.length ? (
          <div className="empty small">
            <h2>{t("No videos yet")}</h2>
            <p>{t("Create one, upload the footage and files, then tell Claude in a new chat.")}</p>
          </div>
        ) : !shown.length ? (
          <p className="muted vnone">{t("Nothing here.")}</p>
        ) : (
          <ul className="vgrid">
            {shown.map((p) => (
              <li key={p.id} className="vcard">
                <a href={videoHash(p.id)}>
                  <span className="vposter">
                    {p.poster ? (
                      <img src={p.poster} alt="" loading="lazy" />
                    ) : (
                      <span className="noposter">
                        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="5" width="13" height="14" rx="2" />
                          <path d="m16 10 5-3v10l-5-3" />
                        </svg>
                        {t("No footage yet")}
                      </span>
                    )}
                    <span className="vbadges">
                      {p.waiting ? (
                        <span className="wait">{t("Waiting for you · {n}", { n: p.waiting })}</span>
                      ) : isWorking(p) ? (
                        <span className="work">{t("Claude is working")}</span>
                      ) : (
                        <span className={isDone(p) ? "done" : ""}>{statusLabel(p.status)}</span>
                      )}
                      {p.format === "horizontal" ? <span>16:9</span> : null}
                    </span>
                    {p.ig?.views != null ? (
                      <span className="vviews" title={p.ig.watchPct != null ? t("{n} watched on average", { n: `${p.ig.watchPct}%` }) : undefined}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                          <path d="M7 4v16l13-8z" />
                        </svg>
                        {new Intl.NumberFormat(locale(), { notation: "compact", maximumFractionDigits: 1 }).format(p.ig.views)}
                      </span>
                    ) : null}
                    {p.durationMs ? <span className="vdur">{fmt(p.durationMs).replace(/\.\d$/, "")}</span> : null}
                  </span>
                  <span className="vtitle">{p.title}</span>
                  <span className="vsub">{ago(p.updated)}</span>
                </a>
                <button className="vdel" onClick={() => void remove(p)} title={t("Delete video")} aria-label={t("Delete video")}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="muted hint">{t("Planning first is optional. Have a plan? Open it under Ideas and press “Send to editing”.")}</p>
      </div>
    </>
  );
};

/** Top of a video: back to all videos, its title, and the Preview / Edit switch. */
const VideoBar: React.FC<{
  id: string;
  title: string;
  view: "preview" | "edit";
}> = ({ id, title, view }) => (
  <div className="pagebar one-line">
    <a
      className="back"
      href="#/"
      aria-label={t("All videos")}
      title={t("All videos")}
    >
      ←
    </a>
    <h1>{title}</h1>
    <nav className="seg">
      <a className={view === "preview" ? "on" : ""} href={videoHash(id)}>
        {t("Preview|tab")}
      </a>
      <a className={view === "edit" ? "on" : ""} href={videoHash(id, "edit")}>
        {t("Edit|tab")}
      </a>
    </nav>
  </div>
);

const Monitor: React.FC<{ d: Detail; reload: () => Promise<void>; title?: React.ReactNode }> = ({ d, reload, title }) => {
  const { project, review } = d;
  const player = useRef<PlayerRef>(null);
  const [frame, setFrame] = useState(0);
  const hasFootage = project.footage.some((f) => f.kind !== "audio");
  const duration = Math.max(1, Math.round((totalDurationMs(project) / 1000) * FPS));
  const open = review.decisions.filter((x) => !x.answer);
  const decided = review.decisions.filter((x) => x.answer).reverse();
  const inputProps = useMemo(
    () => ({ project, transcripts: d.transcripts, assets: d.assets, analysis: d.analysis ?? {}, format: project.format }),
    [project, d.transcripts, d.assets, d.analysis],
  );

  useEffect(() => {
    const p = player.current;
    if (!p) return;
    const on = (e: { detail: { frame: number } }) => setFrame(e.detail.frame);
    p.addEventListener("frameupdate", on);
    return () => p.removeEventListener("frameupdate", on);
  }, [hasFootage]);
  const seek = (ms: number) => player.current?.seekTo(Math.round((ms / 1000) * FPS));

  return (
    <main>
      <section className="left">
        <div className="title">
          {title ?? <h1>{project.title}</h1>}
          <div className="chips">
            <span className="chip">{statusLabel(project.status)}</span>
            <span className="chip">{project.strategy.funnel.toUpperCase()}</span>
            {d.score != null ? <span className={`chip score ${d.score >= 85 ? "good" : d.score >= 65 ? "mid" : "bad"}`}>{d.score}/100</span> : null}
          </div>
        </div>
        <div className="player">
          {hasFootage ? (
            <Player
              ref={player}
              component={Short}
              inputProps={inputProps}
              durationInFrames={duration}
              fps={FPS}
              compositionWidth={formats[project.format].width}
              compositionHeight={formats[project.format].height}
              style={{ width: "100%" }}
              controls
              clickToPlay
              acknowledgeRemotionLicense
            />
          ) : (
            <div className="placeholder">{t("The preview appears once you add footage")}</div>
          )}
        </div>
        {hasFootage ? <NoteComposer id={project.id} atMs={(frame / FPS) * 1000} onDone={reload} /> : null}
      </section>

      {open.length ? (
        <section className="card turn">
          <h2>{t("Your turn")} · {open.length}</h2>
          {open.map((x) => <DecisionCard key={x.id} projectId={project.id} d={x} onDone={reload} />)}
        </section>
      ) : null}

      <section className="right">
        {hasFootage ? <VideoStats id={project.id} links={project.publish.links} onChange={() => void reload()} /> : null}
        <BriefCard id={project.id} brief={d.brief} inbox={d.inbox} onDone={reload} />

        <Renders exports={d.exports} />

        {review.notes.length ? (
          <div className="card">
            <h2>{t("Notes")}</h2>
            {review.notes.map((n) => (
              <div key={n.id} className={`note ${n.resolved ? "done" : ""}`}>
                <button className="time" onClick={() => seek(n.atMs)}>{fmt(n.atMs)}</button>
                <span>{n.author === "gemini" ? <b className="by-gemini">Gemini · </b> : null}{n.text}</span>
                <span className="state">{n.resolved ? t("fixed ✓") : t("open")}</span>
              </div>
            ))}
          </div>
        ) : null}

        <div className="card">
          <h2>{t("What Claude is doing")}</h2>
          {review.activity.length ? (
            <ol className="activity">
              {[...review.activity].reverse().slice(0, 40).map((a, i) => (
                <li key={i} className={a.kind}>
                  <span className="dot" />
                  <span className="text">{a.text}</span>
                  <span className="when">{ago(a.at)}</span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">{t("Nothing yet.")}</p>
          )}
        </div>

        {decided.length ? (
          <details className="card">
            <summary>
              <h2>{t("Decided")} ({decided.length})</h2>
            </summary>
            {decided.map((x) => <DecisionCard key={x.id} projectId={project.id} d={x} onDone={reload} compact />)}
          </details>
        ) : null}

        {d.todo.length ? (
          <details className="card">
            <summary>
              <h2>{t("More to improve")} ({d.todo.length})</h2>
            </summary>
            <ul className="todo">{d.todo.map((x) => <li key={x.title} className={x.level}>{x.title}</li>)}</ul>
          </details>
        ) : null}
      </section>
    </main>
  );
};

const OptionPreview: React.FC<{ o: Option }> = ({ o }) => {
  const p = o.preview;
  if (!p || p.type === "text") return null;
  if (p.type === "audio") return <audio src={p.url} controls preload="none" />;
  if (p.type === "image") return <img src={p.url} alt="" />;
  // Real controls with sound: clips of the video are judged by ear as much as by eye.
  return <video src={p.url} poster={p.poster} controls playsInline preload="metadata" />;
};

const DecisionCard: React.FC<{ projectId: string; d: Decision; onDone: () => Promise<void>; compact?: boolean }> = ({ projectId, d, onDone, compact }) => {
  const [note, setNote] = useState(d.note ?? "");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(!compact);
  const pick = async (o: Option) => {
    setBusy(true);
    await api.answer(projectId, d.id, o.id, note || undefined);
    await onDone();
    setBusy(false);
  };
  const remove = async () => {
    if (!confirm(t("Remove this question? Claude can ask it again later."))) return;
    setBusy(true);
    await api.removeDecision(projectId, d.id);
    await onDone();
    setBusy(false);
  };
  const chosen = d.options.find((o) => o.id === d.answer);
  if (compact && !editing)
    return (
      <div className="decided">
        <div>
          <div className="q">{d.question}</div>
          <div className="a">→ {chosen?.label}{d.note ? ` · “${d.note}”` : ""}</div>
        </div>
        <span className="decided-actions">
          <button className="link" onClick={() => setEditing(true)}>{t("change")}</button>
          <button className="link danger" disabled={busy} onClick={remove}>{t("remove")}</button>
        </span>
      </div>
    );
  const visual = d.options.some((o) => o.preview && o.preview.type !== "text");
  return (
    <div className="decision">
      <div className="q-row">
        <div className="q">{d.question}</div>
        <button className="link danger" disabled={busy} onClick={remove} title={t("Remove this question")}>{t("Remove")}</button>
      </div>
      {d.context ? <p className="muted">{d.context}</p> : null}
      <div className={`options ${visual ? "visual" : ""}`}>
        {d.options.map((o) => (
          <div key={o.id} className={`option ${d.answer === o.id ? "chosen" : ""}`}>
            {d.recommended === o.id ? <span className="rec">{t("Claude’s pick")}</span> : null}
            <OptionPreview o={o} />
            <span className="label">{o.label}</span>
            {o.detail ? <span className="detail">{o.detail}</span> : null}
            <button className="choose" disabled={busy} onClick={() => pick(o)}>
              {d.answer === o.id ? t("Chosen ✓") : t("Choose this")}
            </button>
          </div>
        ))}
      </div>
      <input className="note-in" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("Optional note for Claude (sent with your choice)")} />
    </div>
  );
};

const NoteComposer: React.FC<{ id: string; atMs: number; onDone: () => Promise<void> }> = ({ id, atMs, onDone }) => {
  const [text, setText] = useState("");
  const send = async () => {
    if (!text.trim()) return;
    await api.addNote(id, atMs, text.trim());
    setText("");
    await onDone();
  };
  return (
    <div className="composer">
      <span className="time">{fmt(atMs)}</span>
      <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void send()} placeholder={t("Pause anywhere and leave a note for Claude…")} />
      <button onClick={send} disabled={!text.trim()}>{t("Add note")}</button>
    </div>
  );
};

const Renders: React.FC<{ exports: Detail["exports"] }> = ({ exports }) => {
  if (!exports.length) return null;
  const sorted = [...exports].sort((a, b) => (a.name === "_preview.mp4" ? -1 : b.name === "_preview.mp4" ? 1 : 0));
  return (
    <div className="card">
      <h2>{t("Renders")}</h2>
      <div className="renders">
        {sorted.slice(0, 6).map((e) => (
          <figure key={e.name + e.mtime}>
            <video src={`${e.url}?v=${encodeURIComponent(e.mtime)}`} controls preload="metadata" playsInline />
            <figcaption>
              <span>{e.name === "_preview.mp4" ? t("Latest preview") : e.name.replace(/\.mp4$/, "")}</span>
              <a href={e.url} download>{t("Download")}</a>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
};

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
