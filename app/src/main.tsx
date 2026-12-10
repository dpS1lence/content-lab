/**
 * Labs: one app for short-form videos, two tabs.
 *   Ideas:  Inspiration (saved TikToks/Reels), Ideas (engine with memory), Plans (storyboard → shoot day).
 *          All optional: a video doesn't have to start here.
 *   Videos: the editor (editor/, embedded): every video, + New video, and per video Preview and Edit.
 * Everything updates live: the UI, the CLI and Claude all write the same JSON files.
 */
import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, subscribe, type LogLine, type Status } from "./api";
import { lang, setLang, t, type Lang } from "./i18n";
import { Lab } from "./lab";
import { IdeasPage } from "./Ideas";
import { InspoPage } from "./Inspiration";
import { Montage } from "./Montage";
import { PlanList } from "./PlanList";
import { PlanView } from "./PlanView";

/** БГ / EN: the workspace's language, for the app and for everything the AI writes. Switching restarts the servers. */
const LangSwitch = () => {
  const [busy, setBusy] = useState<Lang | null>(null);
  const pick = async (l: Lang) => {
    if (l === lang || busy) return;
    setBusy(l);
    try {
      const r = await api.setLanguage(l);
      if (!r.restarting) return location.reload();
      // The servers restart in the new language: reload once Labs answers in it.
      for (let i = 0; i < 60; i++) {
        await new Promise((res) => setTimeout(res, 1000));
        const w = await fetch("/api/workspace").then((x) => x.json() as Promise<{ language: string }>).catch(() => null);
        if (w?.language === l) return location.reload();
      }
      throw new Error(t("Labs didn’t come back in the new language. Restart it with {cmd}.", { cmd: "npm run labs" }));
    } catch (e) {
      alert((e as Error).message);
      setBusy(null);
    }
  };
  return (
    <div className="lang" role="group" aria-label={t("Language")} title={t("Language of the app and of everything the AI writes")}>
      {(["bg", "en"] as const).map((l) => (
        <button key={l} className={l === lang ? "on" : ""} disabled={!!busy} onClick={() => pick(l)}>
          {busy === l ? "…" : l === "bg" ? "БГ" : "EN"}
        </button>
      ))}
    </div>
  );
};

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
  // #/edit, #/timeline and #/preview are old addresses of the editor's tabs.
  const isVideo = ["video", "edit", "timeline", "preview"].includes(page);
  const sub = page === "ideas" ? "ideas" : page === "inspiration" ? "inspiration" : "plans";
  // Each tab reopens where you left it; clicking the tab you're on goes to its start.
  const [lastIdea, setLastIdea] = useState(isVideo ? "#/ideas" : route);
  const [lastVideo, setLastVideo] = useState(isVideo ? route : "#/video");
  useEffect(() => void (isVideo ? setLastVideo(route) : setLastIdea(route)), [route, isVideo]);
  // The editor stays mounted once opened, so its player doesn't reload when you switch tabs.
  const [videoOpened, setVideoOpened] = useState(isVideo);
  useEffect(() => void (isVideo && setVideoOpened(true)), [isVideo]);
  // The editor reports its own moves: follow them in the address bar without moving it back.
  const onVideoRoute = useCallback((h: string) => {
    if (!location.hash.startsWith("#/video") && !["#/edit", "#/timeline", "#/preview"].includes(location.hash)) return;
    if (location.hash !== h) history.replaceState(null, "", h);
    setRoute(h);
  }, []);
  // Questions from Claude waiting in any video: a badge on the Videos tab.
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    const poll = () => void api.videoLab().then((v) => setWaiting(v.waiting ?? 0)).catch(() => {});
    poll();
    const timer = setInterval(poll, 20000);
    return () => clearInterval(timer);
  }, []);

  return (
    <Lab.Provider value={{ rev, status, go }}>
      <header>
        <a className="brand" href="#/">
          <img className="full" src="/brand/logo-full.png" alt="labs" />
        </a>
        <nav>
          <a className={isVideo ? "" : "on"} href={isVideo ? lastIdea : "#/ideas"}>{t("Ideas|tab")}</a>
          <a className={isVideo ? "on" : ""} href={isVideo ? "#/video" : lastVideo}>
            {t("Videos|tab")}
            {waiting ? <span className="badge" title={t("Claude is waiting for your answer")}>{waiting}</span> : null}
          </a>
        </nav>
        <div className="grow" />
        {last && Date.now() - new Date(last.at).getTime() < 120_000 ? <span className={`ticker ${last.kind ?? ""}`}>{last.text}</span> : null}
        {/* Status only speaks up when something is wrong. */}
        {status && !status.llm.ok ? <span className="engine bad" title={status.llm.hint}>{t("no model")}</span> : null}
        {offline ? <span className="engine bad" title={t("Lost connection to the server; reconnecting…")}>{t("offline")}</span> : null}
        <LangSwitch />
      </header>
      {isVideo ? null : (
        <>
          <nav className="subnav" aria-label={t("Ideas|tab")}>
            <a className={sub === "inspiration" ? "on" : ""} href="#/inspiration">{t("Inspiration")}</a>
            <a className={sub === "ideas" ? "on" : ""} href="#/ideas">{t("Ideas")}</a>
            <a className={sub === "plans" ? "on" : ""} href="#/">{t("Plans")}</a>
          </nav>
          {sub === "ideas" ? <IdeasPage /> : sub === "inspiration" ? <InspoPage /> : page === "plan" && id ? <PlanView id={decodeURIComponent(id)} /> : <PlanList />}
        </>
      )}
      {videoOpened ? <Montage visible={isVideo} route={isVideo ? route : lastVideo} onRoute={onVideoRoute} onWaiting={setWaiting} /> : null}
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
