/**
 * “Editing”: the Video Lab (editing engine, ../video-studio) shown inside Labs. It runs as its own server;
 * Labs embeds its monitor and starts it on demand. The frame stays mounted once opened, so switching tabs
 * doesn't reload the player.
 */
import { useEffect, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";

type VL = { url: string; ok: boolean; installed: boolean };

/** `view`: "monitor" = the “Editing” tab; "timeline" = the “Timeline” tab (the hand-editable timeline). */
export const Montage = ({ visible, view = "monitor" }: { visible: boolean; view?: "monitor" | "timeline" }) => {
  const [vl, setVl] = useState<VL | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");

  const check = () => api.videoLab().then(setVl).catch(() => {});
  useEffect(() => {
    if (!visible || vl?.ok) return;
    void check();
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, [visible, vl?.ok]);

  const start = async () => {
    setStarting(true);
    setError("");
    try {
      setVl(await api.startVideoLab());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  if (vl?.ok) {
    return (
      <iframe
        className="montage"
        title={view === "timeline" ? t("Timeline") : t("Editing")}
        src={`${vl.url}/?embed=1${view === "timeline" ? "#/timeline" : ""}`}
        hidden={!visible}
        allow="autoplay; fullscreen; clipboard-write"
      />
    );
  }
  if (!visible) return null;
  return (
    <main className="page">
      <section className="card montage-off">
        <h1>{t("Editing")}</h1>
        {vl === null ? (
          <p className="muted">{t("Checking…")}</p>
        ) : !vl.installed ? (
          <p className="muted">{t("Can’t find the Video Lab (folder {a} next to {b}).", { a: "video-studio", b: "content-lab" })}</p>
        ) : (
          <>
            <p className="muted">{t("This is where we edit the footage: cuts, captions, music, B-roll and render. The editing engine isn’t running yet.")}</p>
            <div className="row">
              <button className="primary big" disabled={starting} onClick={start}>
                {starting ? t("Starting… (~10 s)") : t("Start editing")}
              </button>
            </div>
            {error ? <p className="error">{error}</p> : null}
            <p className="muted small">
              {t("Next time start everything at once with {cmd}.", { cmd: "npm run labs" })}
            </p>
          </>
        )}
      </section>
    </main>
  );
};
