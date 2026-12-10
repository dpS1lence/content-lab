/**
 * Labs: one app for short-form videos. Plan (idea → storyboard → shoot day), Ideas (engine with memory),
 * Inspiration (saved TikToks/Reels), Editing (the Video Lab editing engine, embedded) and Timeline (its
 * hand-editable timeline, embedded).
 * Everything updates live: the UI, the CLI and Claude all write the same JSON files.
 */
import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, subscribe, type LogLine, type Status } from "./api";
import { setLang, t, type Lang } from "./i18n";
import { Lab } from "./lab";
import { IdeasPage } from "./Ideas";
import { InspoPage } from "./Inspiration";
import { Montage } from "./Montage";
import { PlanList } from "./PlanList";
import { PlanView } from "./PlanView";


const App = () => {
  const [route, setRoute] = useState(location.hash || "#/");
  const [rev, setRev] = useState(0);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [last, setLast] = useState<LogLine | null>(null);
  const [offline, setOffline] = useState(false); // only after 3 s without a connection, so page loads don't flash a warning
  useEffect(() => {
    if (live) return setOffline(false);
    const t = setTimeout(() => setOffline(true), 3000);
    return () => clearTimeout(t);
  }, [live]);

  useEffect(() => {
    const on = () => setRoute(location.hash || "#/");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  useEffect(() => subscribe(() => setRev((n) => n + 1), setLive), []);
  useEffect(() => {
    void api.activity().then((xs) => setLast(xs[0] ?? null));
  }, [rev]);
  const loadStatus = useCallback(() => void api.status().then(setStatus).catch(() => {}), []);
  useEffect(() => {
    loadStatus();
    const t = setInterval(loadStatus, 30000);
    return () => clearInterval(t);
  }, [loadStatus]);

  const go = (hash: string) => (location.hash = hash);
  const [, page, id] = route.split("/");
  const tab = page === "ideas" ? "ideas" : page === "inspiration" ? "inspiration" : page === "edit" ? "edit" : page === "timeline" ? "timeline" : "plan";
  // The editor stays mounted once opened, so its player doesn't reload when you switch tabs.
  const [editOpened, setEditOpened] = useState(tab === "edit");
  useEffect(() => void (tab === "edit" && setEditOpened(true)), [tab]);
  const [timelineOpened, setTimelineOpened] = useState(tab === "timeline");
  useEffect(() => void (tab === "timeline" && setTimelineOpened(true)), [tab]);

  return (
    <Lab.Provider value={{ rev, status, go }}>
      <header>
        <a className="brand" href="#/">
          <img className="full" src="/brand/logo-full.png" alt="labs" />
          <img className="mark" src="/brand/logo-mark.png" alt="labs" />
        </a>
        <nav>
          <a className={tab === "plan" ? "on" : ""} href="#/">{t("Plan")}</a>
          <a className={tab === "ideas" ? "on" : ""} href="#/ideas">{t("Ideas")}</a>
          <a className={tab === "inspiration" ? "on" : ""} href="#/inspiration">{t("Inspiration")}</a>
          <a className={tab === "edit" ? "on" : ""} href="#/edit">{t("Editing")}</a>
          <a className={tab === "timeline" ? "on" : ""} href="#/timeline">{t("Timeline")}</a>
        </nav>
        <div className="grow" />
        {last && Date.now() - new Date(last.at).getTime() < 120_000 ? <span className={`ticker ${last.kind ?? ""}`}>{last.text}</span> : null}
        {/* Status only speaks up when something is wrong. */}
        {status && !status.llm.ok ? <span className="engine bad" title={status.llm.hint}>{t("no model")}</span> : null}
        {offline ? <span className="engine bad" title={t("Lost connection to the server; reconnecting…")}>{t("offline")}</span> : null}
      </header>
      {tab === "edit" || tab === "timeline" ? null : tab === "ideas" ? <IdeasPage /> : tab === "inspiration" ? <InspoPage /> : page === "plan" && id ? <PlanView id={decodeURIComponent(id)} /> : <PlanList />}
      {editOpened ? <Montage visible={tab === "edit"} /> : null}
      {timelineOpened ? <Montage visible={tab === "timeline"} view="timeline" /> : null}
    </Lab.Provider>
  );
};

// The workspace decides the UI language; render once it's known (falls back to English).
void fetch("/api/workspace")
  .then((r) => r.json() as Promise<{ language: Lang }>)
  .then((w) => setLang(w.language))
  .catch(() => {})
  .finally(() =>
    createRoot(document.getElementById("root")!).render(
      <StrictMode>
        <App />
      </StrictMode>,
    ),
  );
