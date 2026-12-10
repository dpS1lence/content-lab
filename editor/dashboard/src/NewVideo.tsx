/** "+ New video": title, prompt for Claude, funnel, and any files. Creates the project folder and uploads. */
import { useRef, useState } from "react";
import { api } from "./api";
import { t } from "./i18n";

const kindOf = (f: File) =>
  f.type.startsWith("video/") ? "video" : f.type.startsWith("audio/") ? "audio" : f.type.startsWith("image/") ? "image" : /\.(pdf|docx?|txt|md|pptx?|xlsx|csv|key|pages)$/i.test(f.name) ? "document" : "file";
const mb = (n: number) => `${(n / 1e6).toFixed(n > 1e8 ? 0 : 1)} MB`;

/** Drop zone + file list, reused for adding files to an existing project. */
export const FilePicker: React.FC<{ files: File[]; setFiles: (f: File[]) => void; progress?: Record<string, number> }> = ({ files, setFiles, progress }) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const add = (list: FileList | null) => setFiles([...files, ...Array.from(list ?? []).filter((f) => !files.some((x) => x.name === f.name && x.size === f.size))]);
  return (
    <div className="picker">
      <div
        className={`drop ${over ? "over" : ""}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
      >
        <strong>{t("Drop files here")}</strong> {t("or click to choose")}
        <span className="muted">{t("Footage, voice-over, logos, photos, screenshots, documents, music: anything Claude should use")}</span>
        <input ref={input} type="file" multiple hidden onChange={(e) => add(e.target.files)} />
      </div>
      {files.length ? (
        <ul className="files">
          {files.map((f) => {
            const p = progress?.[f.name];
            return (
              <li key={f.name + f.size}>
                <span className={`kind ${kindOf(f)}`}>{kindOf(f)}</span>
                <span className="fname">{f.name}</span>
                <span className="muted">{mb(f.size)}</span>
                {p == null ? (
                  <button className="link" onClick={() => setFiles(files.filter((x) => x !== f))}>{t("remove")}</button>
                ) : (
                  <span className="bar"><span style={{ width: `${Math.round(p * 100)}%` }} /></span>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
};

export const NewVideo: React.FC<{ onClose: () => void; onCreated: (id: string) => void }> = ({ onClose, onCreated }) => {
  const [title, setTitle] = useState("");
  const [prompt, setPrompt] = useState("");
  const [funnel, setFunnel] = useState("");
  const [language, setLanguage] = useState("bg");
  const [format, setFormat] = useState<"vertical" | "horizontal">("vertical");
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<Record<string, number> | undefined>();
  const [created, setCreated] = useState<string | null>(null);
  const [error, setError] = useState("");
  const busy = progress != null && !created;

  const create = async () => {
    setError("");
    try {
      const p = await api.create({ title, prompt, funnel: funnel || undefined, language, format });
      const prog: Record<string, number> = Object.fromEntries(files.map((f) => [f.name, 0]));
      setProgress({ ...prog });
      for (const f of files) {
        await api.upload(p.id, f, (x) => setProgress((cur) => ({ ...cur, [f.name]: x })));
      }
      setCreated(p.id);
    } catch (e) {
      setError((e as Error).message);
      setProgress(undefined);
    }
  };

  const message = created ? t("Work on video project {id}", { id: created }) : "";
  return (
    <>
    <div className="pagebar">
      <a className="back" href="#/" title={t("All videos")} aria-label={t("All videos")}>←</a>
      <h1>{t("New video")}</h1>
    </div>
    <main className="newpage">
      <div className="newform">
        {created ? (
          <>
            <h2>{t("Project created ✓")}</h2>
            <p>{t("Everything is saved in the project folder. Open a new chat with Claude and send:")}</p>
            <div className="copy">
              <code>{message}</code>
              <button onClick={() => navigator.clipboard?.writeText(message)}>{t("Copy")}</button>
            </div>
            <p className="muted">{t("Claude will read the brief, import the footage and start; progress shows up here.")}</p>
            <div className="actions">
              <button className="primary" onClick={() => onCreated(created)}>{t("Open project")}</button>
            </div>
          </>
        ) : (
          <>
            <div>
              <p className="muted">{t("Give Claude everything it needs. Once created, open a new chat and send the line from the next screen.")}</p>
            </div>
            <label>
              {t("Title")}
              <input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("e.g. How we collect payments")} disabled={busy} />
            </label>
            <div className="fmtpick" role="radiogroup" aria-label={t("Format")}>
              <span className="fmtlabel">{t("Format")}</span>
              {(
                [
                  ["vertical", t("Vertical · 9:16"), t("TikTok, Reels, Shorts, Stories")],
                  ["horizontal", t("Horizontal · 16:9"), t("YouTube, website, presentations")],
                ] as const
              ).map(([k, label, use]) => (
                <button key={k} type="button" role="radio" aria-checked={format === k} className={format === k ? "on" : ""} onClick={() => setFormat(k)} disabled={busy}>
                  <span className={`frame ${k}`} />
                  <span className="fmttext">
                    <b>{label}</b>
                    <span className="muted">{use}</span>
                  </span>
                </button>
              ))}
            </div>
            <label>
              {t("What should Claude do?")}
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                rows={9}
                disabled={busy}
                placeholder={t("Who is on camera, the goal of the video, the main message, what to include or leave out, where it will be published…")}
              />
            </label>
            <label>
              {t("Language in the footage")}
              <select value={language} onChange={(e) => setLanguage(e.target.value)} disabled={busy}>
                <option value="bg">{t("Bulgarian")}</option>
                <option value="en">{t("English")}</option>
              </select>
            </label>
            <label>
              {t("Goal (funnel)")}
              <select value={funnel} onChange={(e) => setFunnel(e.target.value)} disabled={busy}>
                <option value="">{t("Let Claude decide")}</option>
                <option value="tofu">{t("Reach (TOFU) · new customers")}</option>
                <option value="mofu">{t("Trust (MOFU) · how it works, demo")}</option>
                <option value="bofu">{t("Sale (BOFU) · reviews, offers")}</option>
              </select>
            </label>
            <FilePicker files={files} setFiles={busy ? () => {} : setFiles} progress={progress} />
            {error ? <p className="error">{error}</p> : null}
            <div className="actions">
              <button onClick={onClose} disabled={busy}>{t("Cancel")}</button>
              <button className="primary" disabled={!title.trim() || busy} onClick={create}>
                {busy ? t("Uploading…") : files.length ? t(files.length === 1 ? "Create and upload {n} file" : "Create and upload {n} files", { n: files.length }) : t("Create")}
              </button>
            </div>
          </>
        )}
      </div>
    </main>
    </>
  );
};

/** The project's brief + uploaded files (shown before and during editing). */
export const BriefCard: React.FC<{ id: string; brief: string; inbox: { name: string; size: number; kind: string; url: string }[]; onDone: () => Promise<void> }> = ({ id, brief, inbox, onDone }) => {
  const [files, setFiles] = useState<File[]>([]);
  const [progress, setProgress] = useState<Record<string, number> | undefined>();
  const upload = async () => {
    setProgress(Object.fromEntries(files.map((f) => [f.name, 0])));
    for (const f of files) await api.upload(id, f, (x) => setProgress((cur) => ({ ...cur, [f.name]: x })));
    setFiles([]);
    setProgress(undefined);
    await onDone();
  };
  if (!brief && !inbox.length) return null;
  const body = brief.replace(/^# .*\n+/, "");
  return (
    <details className="card" open={!inbox.some((f) => f.kind === "video") || undefined}>
      <summary>
        <h2>{t("Brief and files")} ({inbox.length})</h2>
      </summary>
      {body ? <p className="brief">{body}</p> : null}
      {inbox.length ? (
        <ul className="files">
          {inbox.map((f) => (
            <li key={f.name}>
              {f.kind === "image" ? <img className="thumb" src={f.url} alt="" /> : <span className={`kind ${f.kind}`}>{f.kind}</span>}
              <a className="fname" href={f.url} target="_blank" rel="noreferrer">{f.name}</a>
              <span className="muted">{mb(f.size)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <FilePicker files={files} setFiles={progress ? () => {} : setFiles} progress={progress} />
      {files.length && !progress ? (
        <div className="actions">
          <button className="primary" onClick={upload}>{t(files.length === 1 ? "Upload {n} file" : "Upload {n} files", { n: files.length })}</button>
        </div>
      ) : null}
    </details>
  );
};
