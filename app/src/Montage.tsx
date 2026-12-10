/**
 * The Videos tab: the editor (editor/, its own server) inside Labs. Labs starts it on demand. The frame
 * stays mounted once opened, so switching tabs doesn't reload the player.
 *
 * Addresses: Labs #/video, #/video/new, #/video/results, #/video/<id>, #/video/<id>/edit are the editor's #/,
 * #/new, #/results, #/v/<id>, #/v/<id>/edit. Labs moves the editor by message (a new src would reload it); the editor
 * reports where it is and how many questions wait, so Labs' address and badge follow. The theme goes in the
 * first src and then by message (also on every load of the frame, so an editor reload keeps it).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";
import type { Theme } from "./theme";

type VL = { url: string; ok: boolean; installed: boolean };

/** Labs address → the editor's. Old addresses (#/edit, #/timeline, #/preview) still land somewhere sensible. */
export const editorHash = (labs: string) => {
  const [, r0, id, view] = labs.split("/");
  if (r0 === "edit" || r0 === "timeline") return "#/timeline"; // the editor opens the last video's timeline
  if (r0 !== "video" || !id) return "#/";
  if (id === "new") return "#/new";
  if (id === "results") return "#/results";
  return `#/v/${id}${view === "edit" ? "/edit" : ""}`;
};

export const Montage = ({ visible, route, theme, onRoute, onWaiting }: { visible: boolean; route: string; theme: Theme; onRoute: (labsHash: string) => void; onWaiting: (n: number) => void }) => {
  const [vl, setVl] = useState<VL | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState("");
  const frame = useRef<HTMLIFrameElement>(null);
  const want = editorHash(route);
  const at = useRef(want); // where the editor is (as it last reported, or where we sent it)

  const check = () => api.videoLab().then(setVl).catch(() => {});
  useEffect(() => {
    if (!visible || vl?.ok) return;
    void check();
    const timer = setInterval(check, 5000);
    return () => clearInterval(timer);
  }, [visible, vl?.ok]);

  // The first address goes in the src; later ones by message.
  const src = useMemo(() => (vl?.ok ? `${vl.url}/?embed=1&theme=${theme}${at.current}` : ""), [vl?.ok, vl?.url]); // eslint-disable-line react-hooks/exhaustive-deps
  const sendTheme = () => vl?.ok && frame.current?.contentWindow?.postMessage({ type: "labs:theme", theme }, vl.url);
  useEffect(() => void sendTheme(), [theme]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!vl?.ok || want === at.current) return;
    at.current = want;
    frame.current?.contentWindow?.postMessage({ type: "labs:go", hash: want }, vl.url);
  }, [want, vl?.ok, vl?.url]);
  useEffect(() => {
    if (!vl?.ok) return;
    const origin = new URL(vl.url).origin;
    const on = (e: MessageEvent) => {
      if (e.origin !== origin) return;
      if (e.data?.type === "labs:route" && typeof e.data.hash === "string") {
        at.current = editorHash(e.data.hash);
        onRoute(e.data.hash);
      }
      if (e.data?.type === "labs:waiting" && typeof e.data.n === "number") onWaiting(e.data.n);
    };
    addEventListener("message", on);
    return () => removeEventListener("message", on);
  }, [vl?.ok, vl?.url, onRoute, onWaiting]);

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

  if (vl?.ok) return <iframe ref={frame} className="montage" title={t("Videos|tab")} src={src} onLoad={sendTheme} hidden={!visible} allow="autoplay; fullscreen; clipboard-write" />;
  if (!visible) return null;
  return (
    <main className="page">
      <section className="card montage-off">
        <h1>{t("Videos|tab")}</h1>
        {vl === null ? (
          <p className="muted">{t("Checking…")}</p>
        ) : !vl.installed ? (
          <p className="muted">{t("Can’t find the editor (the {dir} folder of this repo).", { dir: "editor/" })}</p>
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
