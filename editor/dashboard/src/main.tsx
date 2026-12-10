/**
 * Video Lab monitor. One screen per video: watch Claude work, see the live preview and renders,
 * pick options when Claude asks, and leave timestamped notes. The Timeline tab (Timeline.tsx) lets the
 * user rearrange the edit by hand and hand it to Claude.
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

/** Inside Labs (the Edit tab, ?embed=1) the Labs header already shows the logo: keep only the project bar. */
const EMBED = new URLSearchParams(location.search).has("embed");
/**
 * The monitor lives inside Labs (Edit and Timeline in its header). Opened on its own, it hands over to
 * Labs when Labs is running; if Labs is down it still works standalone.
 */
const LABS_URL = "http://localhost:4500";
if (!EMBED)
  void fetch(LABS_URL, { mode: "no-cors" })
    .then(() => location.replace(`${LABS_URL}/${location.hash === "#/timeline" ? "#/timeline" : "#/edit"}`))
    .catch(() => {});
document.documentElement.classList.toggle("embed", EMBED);
document.documentElement.lang = lang;
const STATUS_LABEL: Record<string, string> = { idea: t("idea"), script: t("script"), filmed: t("filmed"), editing: t("editing"), review: t("review"), ready: t("ready"), published: t("published") };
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
  const [id, setId] = useState<string | null>(null);
  const [d, setD] = useState<Detail | null>(null);
  const [live, setLive] = useState(false);
  const [, tick] = useState(0);
  const [route, setRoute] = useState(location.hash);
  const loadedAt = useRef(Date.now());
  useEffect(() => {
    const on = () => setRoute(location.hash);
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  const creating = route === "#/new";
  // Labs shows the timeline as its own header tab (an iframe on ?embed=1#/timeline), next to Edit.
  const onTimeline = route === "#/timeline";
  const setCreating = (on: boolean) => (location.hash = on ? "#/new" : "");

  const loadProjects = useCallback(async () => {
    const ps = await api.projects();
    setProjects(ps);
    setId((cur) => cur ?? (ps.find((p) => p.id === store.get("lab.project")) ?? ps[0])?.id ?? null);
  }, []);
  const loadProject = useCallback(async () => {
    if (id) setD(await api.project(id).catch(() => null));
  }, [id]);

  useEffect(() => void loadProjects(), [loadProjects]);
  useEffect(() => subscribe(null, loadProjects, () => {}), [loadProjects]);
  useEffect(() => {
    if (!id) return;
    store.set("lab.project", id);
    void loadProject();
    return subscribe(id, loadProject, setLive);
  }, [id, loadProject]);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000); // refresh "x min ago"
    return () => clearInterval(t);
  }, []);

  const current = projects?.find((p) => p.id === id);
  // Inside Labs the picker is the video's title: the name as text (arrow right after it) with an invisible <select> over it.
  const titlePicker = () =>
    projects?.length ? (
      <label className="title-pick">
        <h1>{current?.title ?? t("Pick a video")}</h1>
        {picker()}
      </label>
    ) : null;
  const picker = () =>
    projects?.length ? (
      <select
        aria-label={t("Video")}
        value={creating ? "__new__" : id ?? ""}
        onChange={(e) => {
          if (e.target.value === "__new__") return setCreating(true);
          setCreating(false);
          setId(e.target.value);
        }}
      >
        <option value="__new__">{t("＋ New video…")}</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.title}
          </option>
        ))}
      </select>
    ) : null;
  // Only speaks up when the live connection drops (after a grace period, so page loads don't flash it).
  const offline = !live && !!d && Date.now() - loadedAt.current > 3000;

  return (
    <>
      {EMBED ? (
        offline ? <div className="offline-bar">{t("No connection to the editor · reconnecting…")}</div> : null
      ) : (
        <header>
          <a className="logo" href="/" aria-label="labs">
            <img src={labsMark} alt="" />
            <span>labs</span>
          </a>
          <div className="grow" />
          {picker()}
          {offline ? <span className="live">{t("No connection")}</span> : null}
        </header>
      )}
      {creating ? (
        <NewVideo
          onClose={() => setCreating(false)}
          onCreated={async (newId) => {
            await loadProjects();
            setId(newId);
            setCreating(false);
          }}
        />
      ) : projects && !projects.length ? (
        <div className="empty">
          <h2>{t("No videos yet")}</h2>
          <p>{t("Create one, upload the footage and files, then tell Claude in a new chat.")}</p>
          <button className="new big" onClick={() => setCreating(true)}>{t("＋ New video")}</button>
        </div>
      ) : d ? (
        onTimeline ? (
          <TimelineView key={d.project.id} d={d} title={EMBED ? titlePicker() : null} />
        ) : (
          <Monitor d={d} reload={loadProject} title={EMBED ? titlePicker() : null} />
        )
      ) : (
        <div className="empty">{t("Loading…")}</div>
      )}
    </>
  );
};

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
