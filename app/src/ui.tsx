/** Small shared pieces: the image-provider + style pickers, and a busy button. */
import { useState, type ReactNode } from "react";
import { store } from "./api";
import { useLab } from "./lab";
import { t } from "./i18n";

/** Remembered per browser: which image engine and which sketch style you like. */
export const useDrawPrefs = () => {
  const [provider, setP] = useState(store.get("lab.provider") ?? "auto");
  const [style, setS] = useState(store.get("lab.style") ?? "pencil");
  return {
    provider,
    style,
    setProvider: (v: string) => (store.set("lab.provider", v), setP(v)),
    setStyle: (v: string) => (store.set("lab.style", v), setS(v)),
  };
};

export const DrawPicker = ({ prefs, compact }: { prefs: ReturnType<typeof useDrawPrefs>; compact?: boolean }) => {
  const { status } = useLab();
  const imgs = status?.images ?? {};
  return (
    <div className={`pickers ${compact ? "compact" : ""}`}>
      <label>
        {compact ? null : <span>{t("Images")}</span>}
        <select value={prefs.provider} onChange={(e) => prefs.setProvider(e.target.value)} title={t("Which model draws the shots")}>
          <option value="auto">{t("Automatic ({label})", { label: imgs[status?.auto ?? ""]?.label ?? t("best available") })}</option>
          {Object.entries(imgs).map(([k, v]) => (
            <option key={k} value={k} disabled={!v.ok}>
              {v.label} · {v.ok ? v.cost : t("not set up")}
            </option>
          ))}
        </select>
      </label>
      <label>
        {compact ? null : <span>{t("Style")}</span>}
        <select value={prefs.style} onChange={(e) => prefs.setStyle(e.target.value)}>
          {Object.entries(status?.styles ?? { pencil: t("Pencil (storyboard)") }).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
      </label>
    </div>
  );
};

/** A button that shows a spinner while its async action runs and reports errors inline. */
export const Busy = ({ onClick, children, className, disabled, title, busyText }: { onClick: () => Promise<unknown>; children: ReactNode; className?: string; disabled?: boolean; title?: string; busyText?: string }) => {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <>
      <button
        className={className}
        disabled={disabled || busy}
        title={title}
        onClick={async () => {
          setBusy(true);
          setErr("");
          try {
            await onClick();
          } catch (e) {
            setErr((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? <><span className="spin" /> {busyText ?? t("Working…")}</> : children}
      </button>
      {err ? <span className="error">{err}</span> : null}
    </>
  );
};

export const Chip = ({ children, tone }: { children: ReactNode; tone?: string }) => <span className={`chip ${tone ?? ""}`}>{children}</span>;
