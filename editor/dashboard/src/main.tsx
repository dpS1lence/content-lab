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
import labsMark from "../labs-mark.svg";
import { api, subscribe, type Detail, type ProjectSummary } from "./api";
import { locale, t, lang } from "./i18n";
import { BriefCard, NewVideo } from "./NewVideo";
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
 * Routes: #/ = all videos, #/new = a new video, #/v/<id> = the video's preview (the monitor),
 * #/v/<id>/edit = its timeline. Labs shows the same places as #/video, #/video/new, #/video/<id>(/edit).
 */
type Route =
  | { page: "list" }
  | { page: "new" }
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
document.documentElement.lang = lang;
const STATUS_LABEL: Record<string, string> = {
  idea: t("idea"),
  script: t("script"),
  filmed: t("filmed"),
  editing: t("editing"),
  review: t("review"),
  ready: t("ready"),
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
      ) : r.page === "list" ? (
        <VideoList projects={projects} />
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
const VideoList: React.FC<{ projects: ProjectSummary[] | null }> = ({
  projects: all,
}) => {
  const projects = all && [
    ...all.filter((p) => p.waiting),
    ...all.filter((p) => !p.waiting),
  ];
  return (
    <div className="videos">
      <a className="new big" href="#/new">
        {t("＋ New video")}
      </a>
      {projects === null ? (
        <p className="muted">{t("Loading…")}</p>
      ) : !projects.length ? (
        <div className="empty small">
          <h2>{t("No videos yet")}</h2>
          <p>
            {t(
              "Create one, upload the footage and files, then tell Claude in a new chat.",
            )}
          </p>
        </div>
      ) : (
        <ul className="vlist">
          {projects.map((p) => {
            const working =
              !p.waiting &&
              p.lastActivity &&
              Date.now() - new Date(p.lastActivity).getTime() < 3 * 60_000;
            return (
              <li key={p.id}>
                <a href={videoHash(p.id)}>
                  {p.poster ? (
                    <img src={p.poster} alt="" loading="lazy" />
                  ) : (
                    <span className="noposter" />
                  )}
                  <span className="vmeta">
                    <span className="vtitle">{p.title}</span>
                    <span className="vsub">
                      {p.waiting ? (
                        <span className="vstate wait">
                          {t("Waiting for you · {n}", { n: p.waiting })}
                        </span>
                      ) : working ? (
                        <span className="vstate work">
                          {t("Claude is working")}
                        </span>
                      ) : (
                        <span className="vstate">{statusLabel(p.status)}</span>
                      )}
                      <span className="muted">{ago(p.updated)}</span>
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <p className="muted hint">
        {t(
          "Planning first is optional. Have a plan? Open it under Ideas and press “Send to editing”.",
        )}
      </p>
    </div>
  );
};

/** Top of a video: back to all videos, its title, and the Preview / Edit switch. */
const VideoBar: React.FC<{
  id: string;
  title: string;
  view: "preview" | "edit";
}> = ({ id, title, view }) => (
  <div className="vbar">
    <a
      className="vback"
      href="#/"
      aria-label={t("All videos")}
      title={t("All videos")}
    >
      ←
    </a>
    <h1 className="vbar-title">{title}</h1>
    <nav className="vswitch">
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
    () => ({ project, transcripts: d.transcripts, assets: d.assets, analysis: d.analysis ?? {}, format: "vertical" as const }),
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
              compositionWidth={1080}
              compositionHeight={1920}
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
  const chosen = d.options.find((o) => o.id === d.answer);
  if (compact && !editing)
    return (
      <div className="decided">
        <div>
          <div className="q">{d.question}</div>
          <div className="a">→ {chosen?.label}{d.note ? ` · “${d.note}”` : ""}</div>
        </div>
        <button className="link" onClick={() => setEditing(true)}>{t("change")}</button>
      </div>
    );
  const visual = d.options.some((o) => o.preview && o.preview.type !== "text");
  return (
    <div className="decision">
      <div className="q">{d.question}</div>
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
