/**
 * Labs: one app for short-form videos, two tabs.
 *   Ideas:  Inspiration (saved TikToks/Reels), Ideas (engine with memory), Plans (storyboard → shoot day).
 *          All optional: a video doesn't have to start here.
 *   Videos: the editor (editor/, embedded): every video, + New video, and per video Preview and Edit.
 * Everything updates live: the UI, the CLI and Claude all write the same JSON files.
 */
import { StrictMode, useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, subscribe, type Status } from "./api";
import { lang, setLang, t, type Lang } from "./i18n";
import { Lab } from "./lab";
import { IdeasPage } from "./Ideas";
import { InspoPage } from "./Inspiration";
import { Montage } from "./Montage";
import { PlanList } from "./PlanList";
import { PlanView } from "./PlanView";
import { applyTheme, savedTheme, type Theme } from "./theme";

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
    <div className="seg lang" role="group" aria-label={t("Language")} title={t("Language of the app and of everything the AI writes")}>
      {(["bg", "en"] as const).map((l) => (
        <button key={l} className={l === lang ? "on" : ""} disabled={!!busy} onClick={() => pick(l)}>
          {busy === l ? "…" : l === "bg" ? "БГ" : "EN"}
        </button>
      ))}
    </div>
  );
};

const Sun = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </svg>
);
const Moon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
    <path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11Z" />
  </svg>
);

/** Light / dark, next to БГ / EN: the whole app, the editor included. */
/** One button: shows the theme it switches to. */
const ThemeSwitch = ({ theme, onTheme }: { theme: Theme; onTheme: (t: Theme) => void }) => {
  const next = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? t("Dark theme") : t("Light theme");
  return (
    <button className="iconbtn" onClick={() => onTheme(next)} title={label} aria-label={label}>
      {next === "dark" ? <Moon /> : <Sun />}
    </button>
  );
};

const App = () => {
  const [route, setRoute] = useState(location.hash || "#/");
  const [theme, setTheme] = useState<Theme>(savedTheme);
  const onTheme = useCallback((th: Theme) => {
    applyTheme(th);
    setTheme(th);
  }, []);
  const [rev, setRev] = useState(0);
  const [live, setLive] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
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
          <img className="full only-light" src="/brand/logo-full.png" alt="labs" />
          <img className="full only-dark" src="/brand/logo-full-dark.png" alt="labs" />
        </a>
        <nav className="seg">
          <a className={isVideo ? "" : "on"} href={isVideo ? lastIdea : "#/ideas"}>{t("Ideas|tab")}</a>
          <a className={isVideo ? "on" : ""} href={isVideo ? "#/video" : lastVideo}>
            {t("Videos|tab")}
            {waiting ? <span className="badge" title={t("Claude is waiting for your answer")}>{waiting}</span> : null}
          </a>
        </nav>
        <div className="grow" />
        {offline ? <span className="engine bad" title={t("Lost connection to the server; reconnecting…")}>{t("offline")}</span> : null}
        <ThemeSwitch theme={theme} onTheme={onTheme} />
        <LangSwitch />
      </header>
      {isVideo ? null : page === "plan" && id ? (
        <PlanView id={decodeURIComponent(id)} />
      ) : (
        <>
          <div className="pagebar">
            <nav className="seg" aria-label={t("Ideas|tab")}>
              <a className={sub === "inspiration" ? "on" : ""} href="#/inspiration">{t("Inspiration")}</a>
              <a className={sub === "ideas" ? "on" : ""} href="#/ideas">{t("Ideas")}</a>
              <a className={sub === "plans" ? "on" : ""} href="#/">{t("Plans")}</a>
            </nav>
          </div>
          {sub === "ideas" ? <IdeasPage /> : sub === "inspiration" ? <InspoPage /> : <PlanList />}
        </>
      )}
      {videoOpened ? <Montage visible={isVideo} route={isVideo ? route : lastVideo} theme={theme} onRoute={onVideoRoute} onWaiting={setWaiting} /> : null}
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
